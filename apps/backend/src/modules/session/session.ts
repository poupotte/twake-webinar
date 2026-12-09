import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Me, Person } from '@twake-bbb/api-contract'
import type { Identity } from '../../auth.ts'
import {
  isAdmin,
  requireUser,
  type Deps,
  type ResolveUser
} from '../../context.ts'
import { inTenant, type Tx } from '../../infra/db.ts'
import { initialSettings } from '../../domain/rooms.ts'
import {
  emit,
  organizationSettings,
  roomConfiguration,
  saveSettings,
  userSettings,
  type RoomRow
} from '../../store.ts'

/** Runs on a person's first request, then once a minute. */
export async function onFirstSeen(
  tx: Tx,
  identity: Identity,
  appUrl: string
): Promise<void> {
  const organizationId = identity.organizationId
  if (organizationId) {
    await tx`
      insert into org_members (org_id, user_id, email, name, role)
      values (${organizationId}, ${identity.userId}, ${identity.email},
              ${identity.name}, ${identity.organizationRole})
      on conflict (org_id, user_id) do update set
        email = excluded.email,
        name = excluded.name,
        seen_at = now(),
        role = case when org_members.role_from_event then org_members.role
                    else excluded.role end`
    // Shares made to their email before they ever signed in.
    const invites = await tx<{ room_id: string }[]>`
      delete from room_invites where email = ${identity.email}
      returning room_id`
    for (const { room_id } of invites) {
      const [room] = await tx<
        Pick<RoomRow, 'id' | 'friendly_id' | 'name' | 'owner_id'>[]
      >`
        with added as (
          insert into room_members (room_id, org_id, user_id, email, name)
          select r.id, r.org_id, ${identity.userId}, ${identity.email}, ${identity.name}
          from rooms r where r.id = ${room_id} and r.owner_id <> ${identity.userId}
          on conflict do nothing
          returning room_id)
        select r.id, r.friendly_id, r.name, r.owner_id
        from rooms r join added a on a.room_id = r.id`
      if (!room) continue
      // Told now: until this sign-in, nobody knew whom to tell
      await emit(tx, {
        type: 'com.twake.bbb.room.shared.v1',
        organizationId,
        actorId: room.owner_id,
        subject: room.id,
        data: {
          room: { id: room.id, friendlyId: room.friendly_id, name: room.name },
          url: `${appUrl}/rooms/${room.friendly_id}`,
          recipients: [
            { uuid: identity.userId, email: identity.email, reason: 'shared' }
          ]
        }
      })
    }
  }
  await claimImportedRooms(tx, identity)
}

interface ImportedRoom {
  friendly_id: string
  meeting_id: string
  name: string
  last_session: Date | null
  created_at: Date | null
  settings: Record<string, string>
  shared_emails: string[]
  presentation_filename: string | null
  presentation_content_type: string | null
  presentation: Buffer | null
}

// Greenlight has one flat list of users: only the login tells the
// organization of each, so its rooms wait for their owner here.
async function claimImportedRooms(tx: Tx, identity: Identity) {
  const imported = await tx<ImportedRoom[]>`
    delete from imported_rooms where owner_email = ${identity.email}
    returning *`
  if (imported.length === 0) return
  const configuration = await roomConfiguration(tx, identity.organizationId)
  for (const room of imported) {
    const [row] = await tx<RoomRow[]>`
      insert into rooms (org_id, owner_id, owner_email, owner_name, name,
                         friendly_id, meeting_id, last_session, created_at)
      values (${identity.organizationId}, ${identity.userId}, ${identity.email},
              ${identity.name}, ${room.name}, ${room.friendly_id},
              ${room.meeting_id}, ${room.last_session},
              ${room.created_at ?? new Date()})
      on conflict do nothing
      returning *`
    if (!row) continue
    await saveSettings(tx, row, {
      ...initialSettings(configuration),
      ...room.settings
    })
    if (identity.organizationId) {
      for (const email of room.shared_emails) {
        await tx`insert into room_invites (room_id, org_id, email)
          values (${row.id}, ${row.org_id}, ${email.toLowerCase()})
          on conflict do nothing`
      }
    }
    if (room.presentation && room.presentation_filename) {
      await tx`
        insert into room_presentations (room_id, org_id, filename, content_type, data)
        values (${row.id}, ${row.org_id}, ${room.presentation_filename},
                ${room.presentation_content_type ?? 'application/octet-stream'},
                ${room.presentation})`
    }
  }
}

export async function meOf(
  tx: Tx,
  deps: Pick<Deps, 'config'>,
  identity: Identity,
  role: Me['role']
): Promise<Me> {
  const settings = await userSettings(tx, identity.email)
  const configuration = await roomConfiguration(tx, identity.organizationId)
  const organization = identity.organizationId
    ? await organizationSettings(tx, identity.organizationId)
    : null
  return {
    userId: identity.userId,
    email: identity.email,
    name: settings?.name || identity.name || identity.email,
    organizationId: identity.organizationId,
    role,
    isAdmin:
      identity.organizationId !== null &&
      (role === 'owner' || role === 'admin'),
    language: settings?.language ?? null,
    avatarUrl: settings?.avatar ?? null,
    theme: settings?.theme ?? null,
    limits: organization
      ? {
          roomLimit: organization.roomLimit,
          canRecord: organization.canRecord,
          shareRooms: organization.shareRooms,
          presentationUpload: organization.presentationUpload,
          allowedVisibilities: organization.allowedVisibilities
        }
      : {
          roomLimit: deps.config.B2C_ROOM_LIMIT,
          canRecord: deps.config.B2C_CAN_RECORD,
          shareRooms: false,
          presentationUpload: true,
          allowedVisibilities: ['Published', 'Unpublished']
        },
    maintenanceBanner: organization?.maintenanceBanner ?? null,
    configuration
  }
}

const logoutBody = z.object({ logout_token: z.string().min(1) })

export function registerSession(
  app: FastifyInstance,
  deps: Deps,
  resolve: ResolveUser
) {
  app.get('/api/me', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    return inTenant(deps.sql, user.tenant, tx =>
      meOf(tx, deps, user.identity, user.role)
    )
  })

  // People to share a room with: common contacts when the platform has
  // them, merged with the members of the organization the app has seen.
  app.get('/api/people', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const organizationId = user.identity.organizationId
    if (!organizationId) return { people: [] }
    const q = z
      .object({ q: z.string().trim().max(100).default('') })
      .parse(request.query).q
    const pattern = `%${q.toLowerCase().replace(/[\\%_]/g, '\\$&')}%`
    const known = await inTenant(
      deps.sql,
      user.tenant,
      tx =>
        tx<{ user_id: string; email: string; name: string | null }[]>`
        select user_id, email, name from org_members
        where org_id = ${organizationId} and not disabled
          and user_id <> ${user.identity.userId}
          and (lower(email) like ${pattern} or lower(coalesce(name, '')) like ${pattern})
        order by lower(coalesce(name, email)) limit 20`
    )
    const people = new Map<string, Person>()
    for (const row of known) {
      people.set(row.email, {
        userId: row.user_id,
        email: row.email,
        name: row.name
      })
    }
    if (deps.contacts && q.length >= 2) {
      for (const contact of await deps.contacts.search(
        user.identity.email,
        q
      )) {
        if (
          !people.has(contact.email) &&
          contact.email !== user.identity.email
        ) {
          people.set(contact.email, { userId: null, ...contact })
        }
      }
    }
    return { people: [...people.values()] }
  })

  app.post('/api/auth/backchannel-logout', async (request, reply) => {
    reply.header('cache-control', 'no-store')
    const body = logoutBody.safeParse(
      typeof request.body === 'string'
        ? Object.fromEntries(new URLSearchParams(request.body))
        : request.body
    )
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' })
    let sessionId: string
    try {
      sessionId = await deps.provider.verifyLogoutToken(body.data.logout_token)
    } catch (error) {
      request.log.warn({ err: error }, 'logout token refused')
      return reply.code(400).send({ error: 'invalid_request' })
    }
    await deps.sql`insert into revoked_sessions (session_id) values (${sessionId})
      on conflict do nothing`
    return reply.code(200).send()
  })

  return { isAdmin }
}
