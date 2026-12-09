import { and, desc, eq, getColumns, ilike, or, sql } from 'drizzle-orm'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import {
  organizationSettingsSchema,
  roomConfigurationBody
} from '@twake-webinar/api-contract'
import {
  isAdmin,
  requireUser,
  type Deps,
  type ResolveUser,
  type User
} from '../../context.ts'
import { inTenant } from '../../infra/db.ts'
import { recordings } from '../recordings/schema.ts'
import { roomOf } from '../rooms/rooms.ts'
import { roomPresentations, rooms } from '../rooms/schema.ts'
import {
  organizationSettings,
  recordingOf,
  roomConfiguration,
  selectRecordings
} from '../../store.ts'
import { orgRoomConfiguration, orgSettings } from './schema.ts'

async function requireAdmin(
  resolve: ResolveUser,
  request: FastifyRequest,
  reply: FastifyReply
): Promise<(User & { organizationId: string }) | null> {
  const user = await requireUser(resolve, request, reply)
  if (!user) return null
  const organizationId = user.identity.organizationId
  if (!organizationId || !isAdmin(user)) {
    await reply.code(403).send({ error: 'forbidden' })
    return null
  }
  return { ...user, organizationId }
}

const search = z.object({ q: z.string().trim().max(100).default('') })

/** The admin area: the rooms, recordings and settings of one organization. */
export function registerAdmin(
  app: FastifyInstance,
  deps: Deps,
  resolve: ResolveUser
) {
  app.get('/api/admin/rooms', async (request, reply) => {
    const admin = await requireAdmin(resolve, request, reply)
    if (!admin) return reply
    const { q } = search.parse(request.query)
    return inTenant(deps.db, admin.tenant, async tx => {
      const rows = await tx
        .select({
          ...getColumns(rooms),
          presentation: roomPresentations.filename
        })
        .from(rooms)
        .leftJoin(roomPresentations, eq(roomPresentations.roomId, rooms.id))
        .where(
          and(
            eq(rooms.orgId, admin.organizationId),
            q === ''
              ? undefined
              : or(
                  ilike(rooms.name, `%${q}%`),
                  ilike(rooms.ownerEmail, `%${q}%`),
                  eq(rooms.friendlyId, q)
                )
          )
        )
        .orderBy(
          desc(rooms.online),
          sql`${rooms.lastSession} desc nulls last`,
          desc(rooms.createdAt)
        )
        .limit(1000)
      return {
        rooms: rows.map(row =>
          roomOf(
            row,
            row.ownerId === admin.identity.userId ? 'owner' : 'admin',
            row.presentation
          )
        )
      }
    })
  })

  app.get('/api/admin/recordings', async (request, reply) => {
    const admin = await requireAdmin(resolve, request, reply)
    if (!admin) return reply
    const { q } = search.parse(request.query)
    return inTenant(deps.db, admin.tenant, async tx => {
      const rows = await selectRecordings(tx)
        .where(
          and(
            eq(recordings.orgId, admin.organizationId),
            q === ''
              ? undefined
              : or(
                  ilike(recordings.name, `%${q}%`),
                  ilike(rooms.name, `%${q}%`)
                )
          )
        )
        .orderBy(desc(recordings.recordedAt))
        .limit(1000)
      return { recordings: rows.map(recordingOf) }
    })
  })

  app.get('/api/admin/settings', async (request, reply) => {
    const admin = await requireAdmin(resolve, request, reply)
    if (!admin) return reply
    return inTenant(deps.db, admin.tenant, async tx => {
      const settings: Partial<
        Awaited<ReturnType<typeof organizationSettings>>
      > = await organizationSettings(tx, admin.organizationId)
      // Billing blocks an organization: not a setting its admin sees.
      delete settings.blocked
      return settings
    })
  })

  app.put('/api/admin/settings', async (request, reply) => {
    const admin = await requireAdmin(resolve, request, reply)
    if (!admin) return reply
    const body = organizationSettingsSchema.safeParse(request.body)
    if (!body.success) {
      return reply
        .code(400)
        .send({ error: 'invalid_request', issues: body.error.issues })
    }
    if (!body.data.allowedVisibilities.includes(body.data.defaultVisibility)) {
      return reply.code(400).send({ error: 'default_visibility_not_allowed' })
    }
    await inTenant(deps.db, admin.tenant, tx =>
      tx
        .insert(orgSettings)
        .values({ orgId: admin.organizationId, settings: body.data })
        .onConflictDoUpdate({
          target: orgSettings.orgId,
          set: { settings: sql`excluded.settings`, updatedAt: sql`now()` }
        })
    )
    return body.data
  })

  app.get('/api/admin/room-configuration', async (request, reply) => {
    const admin = await requireAdmin(resolve, request, reply)
    if (!admin) return reply
    return inTenant(deps.db, admin.tenant, tx =>
      roomConfiguration(tx, admin.organizationId)
    )
  })

  app.put('/api/admin/room-configuration', async (request, reply) => {
    const admin = await requireAdmin(resolve, request, reply)
    if (!admin) return reply
    const body = roomConfigurationBody.safeParse(request.body)
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' })
    return inTenant(deps.db, admin.tenant, async tx => {
      await tx
        .insert(orgRoomConfiguration)
        .values({
          orgId: admin.organizationId,
          name: body.data.name,
          value: body.data.value
        })
        .onConflictDoUpdate({
          target: [orgRoomConfiguration.orgId, orgRoomConfiguration.name],
          set: { value: sql`excluded.value` }
        })
      return roomConfiguration(tx, admin.organizationId)
    })
  })
}
