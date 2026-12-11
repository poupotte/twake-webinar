import { and, count, desc, eq, exists, getColumns, or, sql } from 'drizzle-orm'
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
} from '@twake-webinar/api-contract'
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
import { roomInvites, roomMembers, roomPresentations, rooms } from './schema.ts'

export function roomOf(
  row: RoomRow,
  access: Room['access'],
  presentation: string | null
): Room {
  return {
    id: row.id,
    friendlyId: row.friendlyId,
    name: row.name,
    owner: {
      userId: row.ownerId,
      email: row.ownerEmail,
      name: row.ownerName
    },
    access,
    online: row.online,
    participants: null,
    lastSession: row.lastSession?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    recordingsProcessing: row.recordingsProcessing,
    presentation: presentation ? { filename: presentation } : null
  }
}

export const roomFacts = (room: LoadedRoom) => ({
  ownerId: room.row.ownerId,
  organizationId: room.row.orgId,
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
  const result = await inTenant(deps.db, user.tenant, async tx => {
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

/** The presentation as the room's page shows it, without its bytes */
async function presentationFile(tx: Tx, roomId: string) {
  const [row] = await tx
    .select({
      filename: roomPresentations.filename,
      bytes: sql<number>`octet_length(${roomPresentations.data})`.mapWith(
        Number
      ),
      uploadedAt: roomPresentations.uploadedAt
    })
    .from(roomPresentations)
    .where(eq(roomPresentations.roomId, roomId))
  return row ? { ...row, uploadedAt: row.uploadedAt.toISOString() } : null
}

export async function presentationName(tx: Tx, roomId: string) {
  const [row] = await tx
    .select({ filename: roomPresentations.filename })
    .from(roomPresentations)
    .where(eq(roomPresentations.roomId, roomId))
  return row?.filename ?? null
}

/** Who is in the meeting of a running room, as BBB counts them. */
async function participantsOf(
  deps: Pick<Deps, 'bbb'>,
  row: RoomRow
): Promise<number | null> {
  if (!row.online) return null
  const info = await deps.bbb.getMeetingInfo(row.meetingId).catch(() => null)
  return info?.participantCount ?? null
}

export async function detailsOf(
  deps: Deps,
  tx: Tx,
  user: User,
  room: LoadedRoom
): Promise<RoomDetails> {
  const relation = relationTo(actorOf(user), roomFacts(room))
  const configuration = await roomConfiguration(tx, room.row.orgId)
  const presentation = await presentationFile(tx, room.row.id)
  const base = roomOf(
    room.row,
    relation === 'none' ? 'shared' : relation,
    presentation?.filename ?? null
  )
  return {
    ...base,
    presentation,
    participants: await participantsOf(deps, room.row),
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
    const userId = user.identity.userId
    const rows = await inTenant(deps.db, user.tenant, tx =>
      tx
        .select({
          ...getColumns(rooms),
          shared: sql<boolean>`${rooms.ownerId} <> ${userId}`,
          presentation: roomPresentations.filename
        })
        .from(rooms)
        .leftJoin(roomPresentations, eq(roomPresentations.roomId, rooms.id))
        .where(
          or(
            eq(rooms.ownerId, userId),
            exists(
              tx
                .select({ one: sql`1` })
                .from(roomMembers)
                .where(
                  and(
                    eq(roomMembers.roomId, rooms.id),
                    eq(roomMembers.userId, userId)
                  )
                )
            )
          )
        )
        .orderBy(
          desc(rooms.online),
          sql`${rooms.lastSession} desc nulls last`,
          desc(rooms.createdAt)
        )
    )
    // Asked to BBB once the transaction is over: only the running rooms
    return {
      rooms: await Promise.all(
        rows.map(async row => ({
          ...roomOf(row, row.shared ? 'shared' : 'owner', row.presentation),
          participants: await participantsOf(deps, row)
        }))
      )
    }
  })

  app.post('/api/rooms', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const body = createRoomBody.safeParse(request.body)
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' })
    const result = await inTenant(deps.db, user.tenant, async tx => {
      const organizationId = user.identity.organizationId
      const limit = organizationId
        ? (await organizationSettings(tx, organizationId)).roomLimit
        : deps.config.B2C_ROOM_LIMIT
      if (limit !== null) {
        const [owned] = await tx
          .select({ n: count() })
          .from(rooms)
          .where(eq(rooms.ownerId, user.identity.userId))
        if ((owned?.n ?? 0) >= limit) return null
      }
      const [row] = await tx
        .insert(rooms)
        .values({
          orgId: organizationId,
          ownerId: user.identity.userId,
          ownerEmail: user.identity.email,
          ownerName: user.identity.name,
          name: body.data.name,
          friendlyId: newFriendlyId(),
          meetingId: newMeetingId()
        })
        .returning()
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
        await tx
          .update(rooms)
          .set({ name: body.data.name })
          .where(eq(rooms.id, room.row.id))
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
        const configuration = await roomConfiguration(tx, room.row.orgId)
        const { name } = body.data
        const value = body.data.value
        const check = checkSetting(name, value, configuration)
        if (check !== 'ok') return check
        if (name === 'record' && value === 'true') {
          const canRecord = room.row.orgId
            ? (await organizationSettings(tx, room.row.orgId)).canRecord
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
          const configuration = await roomConfiguration(tx, room.row.orgId)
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
          if (email === room.row.ownerEmail) continue
          const member = await findMemberByEmail(tx, organizationId, email)
          if (member) {
            if (member.userId === room.row.ownerId) continue
            const [row] = await tx
              .insert(roomMembers)
              .values({
                roomId: room.row.id,
                orgId: organizationId,
                userId: member.userId,
                email: member.email,
                name: member.name
              })
              .onConflictDoNothing()
              .returning({ userId: roomMembers.userId })
            if (!row) continue
            await emit(tx, {
              type: 'com.twake.bbb.room.shared.v1',
              organizationId,
              actorId: user.identity.userId,
              subject: room.row.id,
              data: {
                room: {
                  id: room.row.id,
                  friendlyId: room.row.friendlyId,
                  name: room.row.name
                },
                url: `${deps.config.APP_URL}/shared/${room.row.friendlyId}`,
                recipients: [
                  {
                    uuid: member.userId,
                    email: member.email,
                    reason: 'shared'
                  }
                ]
              }
            })
          } else {
            await tx
              .insert(roomInvites)
              .values({ roomId: room.row.id, orgId: organizationId, email })
              .onConflictDoNothing()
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
          await tx
            .delete(roomMembers)
            .where(
              and(
                eq(roomMembers.roomId, room.row.id),
                eq(roomMembers.userId, target.data.userId)
              )
            )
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
          await tx
            .delete(roomInvites)
            .where(
              and(
                eq(roomInvites.roomId, room.row.id),
                eq(roomInvites.email, target.data.email.toLowerCase())
              )
            )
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
          room.row.orgId &&
          !(await organizationSettings(tx, room.row.orgId)).presentationUpload
        ) {
          return reply.code(403).send({ error: 'upload_disabled' })
        }
        const contentType =
          request.headers['content-type'] ?? 'application/octet-stream'
        await tx
          .insert(roomPresentations)
          .values({
            roomId: room.row.id,
            orgId: room.row.orgId,
            filename: query.data.filename,
            contentType,
            data
          })
          .onConflictDoUpdate({
            target: roomPresentations.roomId,
            set: {
              filename: sql`excluded.filename`,
              contentType: sql`excluded.content_type`,
              data: sql`excluded.data`,
              uploadedAt: sql`now()`
            }
          })
        return { filename: query.data.filename }
      }
    )
  })

  // The file itself, for those who can see the room to preview it.
  app.get('/api/rooms/:friendlyId/presentation', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    return withRoom(
      deps,
      user,
      request.params,
      'view',
      reply,
      async (tx, room) => {
        const [file] = await tx
          .select({
            filename: roomPresentations.filename,
            contentType: roomPresentations.contentType,
            data: roomPresentations.data
          })
          .from(roomPresentations)
          .where(eq(roomPresentations.roomId, room.row.id))
        if (!file) return reply.code(404).send({ error: 'not_found' })
        return reply
          .header('content-type', file.contentType)
          .header(
            'content-disposition',
            `attachment; filename="${encodeURIComponent(file.filename)}"`
          )
          .header('x-content-type-options', 'nosniff')
          .header('cache-control', 'private, no-store')
          .send(file.data)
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
        await tx
          .delete(roomPresentations)
          .where(eq(roomPresentations.roomId, room.row.id))
        return reply.code(204).send()
      }
    )
  })
}
