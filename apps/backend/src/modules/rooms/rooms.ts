import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import {
  createRoomBody,
  renameBody,
  roomSettingName,
  shareBody,
  updateSettingBody,
  type Room,
  type RoomDetails
} from '@twake-bbb/api-contract'
import {
  actorOf,
  requireUser,
  type Deps,
  type ResolveUser,
  type User
} from '../../context.ts'
import { inTenant, type Tx } from '../../infra/db.ts'
import { can, relationTo, type Action } from '../../domain/permissions.ts'
import {
  checkSetting,
  effectiveSettings,
  FRIENDLY_ID,
  initialSettings,
  newAccessCode,
  newFriendlyId,
  newMeetingId
} from '../../domain/rooms.ts'
import {
  emit,
  findMemberByEmail,
  findRoom,
  invitesOf,
  membersOf,
  organizationSettings,
  roomConfiguration,
  saveSettings,
  type LoadedRoom,
  type RoomRow
} from '../../store.ts'
import { deleteRoomEverywhere } from '../recordings/recordings.ts'

export function roomOf(
  row: RoomRow,
  access: Room['access'],
  presentation: string | null
): Room {
  return {
    id: row.id,
    friendlyId: row.friendly_id,
    name: row.name,
    owner: {
      userId: row.owner_id,
      email: row.owner_email,
      name: row.owner_name
    },
    access,
    online: row.online,
    participants: null,
    lastSession: row.last_session?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    recordingsProcessing: row.recordings_processing,
    presentation: presentation ? { filename: presentation } : null
  }
}

export const roomFacts = (room: LoadedRoom) => ({
  ownerId: room.row.owner_id,
  organizationId: room.row.org_id,
  memberIds: room.memberIds
})

const friendlyParams = z.object({ friendlyId: z.string().regex(FRIENDLY_ID) })

/**
 * Loads the room of the route for a signed-in user and checks one right.
 * Answers 404 when the room is unknown or not theirs to see, 403 when they
 * see it but may not do this.
 */
export async function withRoom<T>(
  deps: Deps,
  user: User,
  params: unknown,
  action: Action,
  reply: FastifyReply,
  work: (tx: Tx, room: LoadedRoom) => Promise<T>
): Promise<T | FastifyReply> {
  const parsed = friendlyParams.safeParse(params)
  if (!parsed.success) return reply.code(404).send({ error: 'not_found' })
  const result = await inTenant(deps.sql, user.tenant, async tx => {
    const room = await findRoom(tx, parsed.data.friendlyId)
    if (!room) return { status: 404 as const }
    const actor = actorOf(user)
    if (!can(actor, roomFacts(room), 'view')) return { status: 404 as const }
    if (!can(actor, roomFacts(room), action)) return { status: 403 as const }
    return { status: 200 as const, value: await work(tx, room) }
  })
  if (result.status === 404) return reply.code(404).send({ error: 'not_found' })
  if (result.status === 403) return reply.code(403).send({ error: 'forbidden' })
  return result.value
}

async function presentationName(tx: Tx, roomId: string) {
  const [row] = await tx<{ filename: string }[]>`
    select filename from room_presentations where room_id = ${roomId}`
  return row?.filename ?? null
}

export async function detailsOf(
  deps: Deps,
  tx: Tx,
  user: User,
  room: LoadedRoom
): Promise<RoomDetails> {
  const relation = relationTo(actorOf(user), roomFacts(room))
  const configuration = await roomConfiguration(tx, room.row.org_id)
  const base = roomOf(
    room.row,
    relation === 'none' ? 'shared' : relation,
    await presentationName(tx, room.row.id)
  )
  let participants: number | null = null
  if (room.row.online) {
    participants =
      (await deps.bbb.getMeetingInfo(room.row.meeting_id).catch(() => null))
        ?.participantCount ?? null
  }
  return {
    ...base,
    participants,
    settings: effectiveSettings(room.stored, configuration),
    members: await membersOf(tx, room.row.id),
    invites: await invitesOf(tx, room.row.id)
  }
}

export function registerRooms(
  app: FastifyInstance,
  deps: Deps,
  resolve: ResolveUser
) {
  // Their own rooms, then the rooms shared with them.
  app.get('/api/rooms', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    return inTenant(deps.sql, user.tenant, async tx => {
      const rows = await tx<
        (RoomRow & { shared: boolean; presentation: string | null })[]
      >`
        select r.*, r.owner_id <> ${user.identity.userId} as shared,
               p.filename as presentation
        from rooms r
        left join room_presentations p on p.room_id = r.id
        where r.owner_id = ${user.identity.userId}
           or exists (select 1 from room_members m
                      where m.room_id = r.id and m.user_id = ${user.identity.userId})
        order by r.online desc, r.last_session desc nulls last, r.created_at desc`
      return {
        rooms: rows.map(row =>
          roomOf(row, row.shared ? 'shared' : 'owner', row.presentation)
        )
      }
    })
  })

  app.post('/api/rooms', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const body = createRoomBody.safeParse(request.body)
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' })
    const result = await inTenant(deps.sql, user.tenant, async tx => {
      const organizationId = user.identity.organizationId
      const limit = organizationId
        ? (await organizationSettings(tx, organizationId)).roomLimit
        : deps.config.B2C_ROOM_LIMIT
      if (limit !== null) {
        const [count] = await tx<{ n: number }[]>`
          select count(*)::int as n from rooms
          where owner_id = ${user.identity.userId}`
        if ((count?.n ?? 0) >= limit) return null
      }
      const [row] = await tx<RoomRow[]>`
        insert into rooms (org_id, owner_id, owner_email, owner_name, name,
                           friendly_id, meeting_id)
        values (${organizationId}, ${user.identity.userId}, ${user.identity.email},
                ${user.identity.name}, ${body.data.name}, ${newFriendlyId()},
                ${newMeetingId()})
        returning *`
      if (!row) throw new Error('room not created')
      await saveSettings(
        tx,
        row,
        initialSettings(await roomConfiguration(tx, organizationId))
      )
      return roomOf(row, 'owner', null)
    })
    if (!result) return reply.code(409).send({ error: 'room_limit' })
    return reply.code(201).send(result)
  })

  app.get('/api/rooms/:friendlyId', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    return withRoom(deps, user, request.params, 'view', reply, (tx, room) =>
      detailsOf(deps, tx, user, room)
    )
  })

  app.patch('/api/rooms/:friendlyId', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const body = renameBody.safeParse(request.body)
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' })
    return withRoom(
      deps,
      user,
      request.params,
      'rename',
      reply,
      async (tx, room) => {
        await tx`update rooms set name = ${body.data.name} where id = ${room.row.id}`
        return { ok: true }
      }
    )
  })

  app.delete('/api/rooms/:friendlyId', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const done = await withRoom(
      deps,
      user,
      request.params,
      'delete',
      reply,
      async (tx, room) => {
        await deleteRoomEverywhere(deps, tx, room.row)
        return true
      }
    )
    return done ? reply.code(204).send() : reply
  })

  app.put('/api/rooms/:friendlyId/settings', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const body = updateSettingBody.safeParse(request.body)
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' })
    const result = await withRoom(
      deps,
      user,
      request.params,
      'configure',
      reply,
      async (tx, room) => {
        const configuration = await roomConfiguration(tx, room.row.org_id)
        const { name } = body.data
        const value = body.data.value
        const check = checkSetting(name, value, configuration)
        if (check !== 'ok') return check
        if (name === 'record' && value === 'true') {
          const canRecord = room.row.org_id
            ? (await organizationSettings(tx, room.row.org_id)).canRecord
            : deps.config.B2C_CAN_RECORD
          if (!canRecord) return 'forced' as const
        }
        await saveSettings(tx, room.row, { [name]: value })
        return effectiveSettings(
          { ...room.stored, [name]: value },
          configuration
        )
      }
    )
    if (result === 'forced')
      return reply.code(409).send({ error: 'forced_by_organization' })
    if (result === 'invalid')
      return reply.code(400).send({ error: 'invalid_request' })
    return result
  })

  // A new access code, made by the server.
  app.post(
    '/api/rooms/:friendlyId/access-codes/:name',
    async (request, reply) => {
      const user = await requireUser(resolve, request, reply)
      if (!user) return reply
      const name = z
        .object({
          name: roomSettingName.extract([
            'glViewerAccessCode',
            'glModeratorAccessCode'
          ])
        })
        .safeParse(request.params)
      if (!name.success) return reply.code(404).send({ error: 'not_found' })
      return withRoom(
        deps,
        user,
        request.params,
        'configure',
        reply,
        async (tx, room) => {
          const configuration = await roomConfiguration(tx, room.row.org_id)
          if (configuration[name.data.name] === 'false') {
            return reply.code(409).send({ error: 'forced_by_organization' })
          }
          const code = newAccessCode()
          await saveSettings(tx, room.row, { [name.data.name]: code })
          return { code }
        }
      )
    }
  )

  // Sharing, within one organization only.
  app.post('/api/rooms/:friendlyId/members', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const body = shareBody.safeParse(request.body)
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' })
    const organizationId = user.identity.organizationId
    if (!organizationId)
      return reply.code(403).send({ error: 'sharing_disabled' })
    return withRoom(
      deps,
      user,
      request.params,
      'share',
      reply,
      async (tx, room) => {
        if (!(await organizationSettings(tx, organizationId)).shareRooms) {
          return reply.code(403).send({ error: 'sharing_disabled' })
        }
        const added: string[] = []
        for (const raw of body.data.emails) {
          const email = raw.toLowerCase()
          if (email === room.row.owner_email) continue
          const member = await findMemberByEmail(tx, organizationId, email)
          if (member) {
            if (member.user_id === room.row.owner_id) continue
            const [row] = await tx<{ user_id: string }[]>`
            insert into room_members (room_id, org_id, user_id, email, name)
            values (${room.row.id}, ${organizationId}, ${member.user_id},
                    ${member.email}, ${member.name})
            on conflict do nothing returning user_id`
            if (!row) continue
            await emit(tx, {
              type: 'com.twake.bbb.room.shared.v1',
              organizationId,
              actorId: user.identity.userId,
              subject: room.row.id,
              data: {
                room: {
                  id: room.row.id,
                  friendlyId: room.row.friendly_id,
                  name: room.row.name
                },
                url: `${deps.config.APP_URL}/rooms/${room.row.friendly_id}`,
                recipients: [
                  {
                    uuid: member.user_id,
                    email: member.email,
                    reason: 'shared'
                  }
                ]
              }
            })
          } else {
            await tx`insert into room_invites (room_id, org_id, email)
            values (${room.row.id}, ${organizationId}, ${email})
            on conflict do nothing`
          }
          added.push(email)
        }
        return {
          members: await membersOf(tx, room.row.id),
          invites: await invitesOf(tx, room.row.id),
          added
        }
      }
    )
  })

  app.delete(
    '/api/rooms/:friendlyId/members/:userId',
    async (request, reply) => {
      const user = await requireUser(resolve, request, reply)
      if (!user) return reply
      const target = z.object({ userId: z.uuid() }).safeParse(request.params)
      if (!target.success) return reply.code(404).send({ error: 'not_found' })
      // A person may leave a room shared with them.
      const leaving = target.data.userId === user.identity.userId
      return withRoom(
        deps,
        user,
        request.params,
        leaving ? 'view' : 'share',
        reply,
        async (tx, room) => {
          await tx`delete from room_members
        where room_id = ${room.row.id} and user_id = ${target.data.userId}`
          return reply.code(204).send()
        }
      )
    }
  )

  app.delete(
    '/api/rooms/:friendlyId/invites/:email',
    async (request, reply) => {
      const user = await requireUser(resolve, request, reply)
      if (!user) return reply
      const target = z.object({ email: z.email() }).safeParse(request.params)
      if (!target.success) return reply.code(404).send({ error: 'not_found' })
      return withRoom(
        deps,
        user,
        request.params,
        'share',
        reply,
        async (tx, room) => {
          await tx`delete from room_invites
        where room_id = ${room.row.id} and email = ${target.data.email.toLowerCase()}`
          return reply.code(204).send()
        }
      )
    }
  )

  // The file BBB shows when the meeting starts.
  app.put('/api/rooms/:friendlyId/presentation', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const query = z
      .object({ filename: z.string().trim().min(1).max(255) })
      .safeParse(request.query)
    const data = request.body
    if (!query.success || !Buffer.isBuffer(data) || data.length === 0) {
      return reply.code(400).send({ error: 'invalid_request' })
    }
    return withRoom(
      deps,
      user,
      request.params,
      'presentation',
      reply,
      async (tx, room) => {
        if (
          room.row.org_id &&
          !(await organizationSettings(tx, room.row.org_id)).presentationUpload
        ) {
          return reply.code(403).send({ error: 'upload_disabled' })
        }
        const contentType =
          request.headers['content-type'] ?? 'application/octet-stream'
        await tx`
        insert into room_presentations (room_id, org_id, filename, content_type, data)
        values (${room.row.id}, ${room.row.org_id}, ${query.data.filename}, ${contentType}, ${data})
        on conflict (room_id) do update set filename = excluded.filename,
          content_type = excluded.content_type, data = excluded.data, uploaded_at = now()`
        return { filename: query.data.filename }
      }
    )
  })

  app.delete('/api/rooms/:friendlyId/presentation', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    return withRoom(
      deps,
      user,
      request.params,
      'presentation',
      reply,
      async (tx, room) => {
        await tx`delete from room_presentations where room_id = ${room.row.id}`
        return reply.code(204).send()
      }
    )
  })
}
