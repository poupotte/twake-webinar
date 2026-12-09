import { and, eq, ne, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Me, Person } from '@twake-webinar/api-contract'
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
  userSettings
} from '../../store.ts'
import {
  importedRooms,
  roomInvites,
  roomPresentations,
  rooms
} from '../rooms/schema.ts'
import { orgMembers, revokedSessions } from './schema.ts'

/** Runs on a person's first request, then once a minute. */
export async function onFirstSeen(
  tx: Tx,
  identity: Identity,
  appUrl: string
): Promise<void> {
  const organizationId = identity.organizationId
  if (organizationId) {
    await tx
      .insert(orgMembers)
      .values({
        orgId: organizationId,
        userId: identity.userId,
        email: identity.email,
        name: identity.name,
        role: identity.organizationRole
      })
      .onConflictDoUpdate({
        target: [orgMembers.orgId, orgMembers.userId],
        set: {
          email: sql`excluded.email`,
          name: sql`excluded.name`,
          seenAt: sql`now()`,
          role: sql`case when ${orgMembers.roleFromEvent} then ${orgMembers.role}
                    else excluded.role end`
        }
      })
    // Shares made to their email before they ever signed in.
    const invites = await tx
      .delete(roomInvites)
      .where(eq(roomInvites.email, identity.email))
      .returning({ roomId: roomInvites.roomId })
    for (const { roomId } of invites) {
      // The insert and the read of the room in one statement, as a share.
      const [room] = await tx.execute<{
        id: string
        friendlyId: string
        name: string
        ownerId: string
      }>(sql`
        with added as (
          insert into room_members (room_id, org_id, user_id, email, name)
          select r.id, r.org_id, ${identity.userId}, ${identity.email}, ${identity.name}
          from rooms r where r.id = ${roomId} and r.owner_id <> ${identity.userId}
          on conflict do nothing
          returning room_id)
        select r.id, r.friendly_id as "friendlyId", r.name, r.owner_id as "ownerId"
        from rooms r join added a on a.room_id = r.id`)
      if (!room) continue
      // Told now: until this sign-in, nobody knew whom to tell
      await emit(tx, {
        type: 'com.twake.bbb.room.shared.v1',
        organizationId,
        actorId: room.ownerId,
        subject: room.id,
        data: {
          room: { id: room.id, friendlyId: room.friendlyId, name: room.name },
          url: `${appUrl}/rooms/${room.friendlyId}`,
          recipients: [
            { uuid: identity.userId, email: identity.email, reason: 'shared' }
          ]
        }
      })
    }
  }
  await claimImportedRooms(tx, identity)
}

// Greenlight has one flat list of users: only the login tells the
// organization of each, so its rooms wait for their owner here.
async function claimImportedRooms(tx: Tx, identity: Identity) {
  const imported = await tx
    .delete(importedRooms)
    .where(eq(importedRooms.ownerEmail, identity.email))
    .returning()
  if (imported.length === 0) return
  const configuration = await roomConfiguration(tx, identity.organizationId)
  for (const room of imported) {
    const [row] = await tx
      .insert(rooms)
      .values({
        orgId: identity.organizationId,
        ownerId: identity.userId,
        ownerEmail: identity.email,
        ownerName: identity.name,
        name: room.name,
        friendlyId: room.friendlyId,
        meetingId: room.meetingId,
        lastSession: room.lastSession,
        createdAt: room.createdAt ?? new Date()
      })
      .onConflictDoNothing()
      .returning()
    if (!row) continue
    await saveSettings(tx, row, {
      ...initialSettings(configuration),
      ...room.settings
    })
    if (identity.organizationId) {
      for (const email of room.sharedEmails) {
        await tx
          .insert(roomInvites)
          .values({
            roomId: row.id,
            orgId: row.orgId,
            email: email.toLowerCase()
          })
          .onConflictDoNothing()
      }
    }
    if (room.presentation && room.presentationFilename) {
      await tx.insert(roomPresentations).values({
        roomId: row.id,
        orgId: row.orgId,
        filename: room.presentationFilename,
        contentType: room.presentationContentType ?? 'application/octet-stream',
        data: room.presentation
      })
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
    return inTenant(deps.db, user.tenant, tx =>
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
    const known = await inTenant(deps.db, user.tenant, tx =>
      tx
        .select({
          userId: orgMembers.userId,
          email: orgMembers.email,
          name: orgMembers.name
        })
        .from(orgMembers)
        .where(
          and(
            eq(orgMembers.orgId, organizationId),
            eq(orgMembers.disabled, false),
            ne(orgMembers.userId, user.identity.userId),
            sql`(lower(${orgMembers.email}) like ${pattern} or lower(coalesce(${orgMembers.name}, '')) like ${pattern})`
          )
        )
        .orderBy(sql`lower(coalesce(${orgMembers.name}, ${orgMembers.email}))`)
        .limit(20)
    )
    const people = new Map<string, Person>()
    for (const row of known) people.set(row.email, row)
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
    await deps.db
      .insert(revokedSessions)
      .values({ sessionId })
      .onConflictDoNothing()
    return reply.code(200).send()
  })

  return { isAdmin }
}
