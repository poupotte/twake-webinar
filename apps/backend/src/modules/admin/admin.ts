import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import {
  organizationSettingsSchema,
  roomConfigurationBody
} from '@twake-bbb/api-contract'
import {
  isAdmin,
  requireUser,
  type Deps,
  type ResolveUser,
  type User
} from '../../context.ts'
import { inTenant } from '../../infra/db.ts'
import {
  organizationSettings,
  recordingOf,
  roomConfiguration,
  type RecordingRow,
  type RoomRow
} from '../../store.ts'
import { roomOf } from '../rooms/rooms.ts'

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
    return inTenant(deps.sql, admin.tenant, async tx => {
      const rows = await tx<(RoomRow & { presentation: string | null })[]>`
        select r.*, p.filename as presentation from rooms r
        left join room_presentations p on p.room_id = r.id
        where r.org_id = ${admin.organizationId}
          and (${q} = '' or r.name ilike ${`%${q}%`} or r.owner_email ilike ${`%${q}%`}
               or r.friendly_id = ${q})
        order by r.online desc, r.last_session desc nulls last, r.created_at desc
        limit 1000`
      return {
        rooms: rows.map(row =>
          roomOf(
            row,
            row.owner_id === admin.identity.userId ? 'owner' : 'admin',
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
    return inTenant(deps.sql, admin.tenant, async tx => {
      const rows = await tx<RecordingRow[]>`
        select g.*, r.friendly_id, r.name as room_name
        from recordings g join rooms r on r.id = g.room_id
        where g.org_id = ${admin.organizationId}
          and (${q} = '' or g.name ilike ${`%${q}%`} or r.name ilike ${`%${q}%`})
        order by g.recorded_at desc limit 1000`
      return { recordings: rows.map(recordingOf) }
    })
  })

  app.get('/api/admin/settings', async (request, reply) => {
    const admin = await requireAdmin(resolve, request, reply)
    if (!admin) return reply
    return inTenant(deps.sql, admin.tenant, async tx => {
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
    await inTenant(
      deps.sql,
      admin.tenant,
      tx =>
        tx`insert into org_settings (org_id, settings)
        values (${admin.organizationId}, ${tx.json(body.data)})
        on conflict (org_id) do update set settings = excluded.settings, updated_at = now()`
    )
    return body.data
  })

  app.get('/api/admin/room-configuration', async (request, reply) => {
    const admin = await requireAdmin(resolve, request, reply)
    if (!admin) return reply
    return inTenant(deps.sql, admin.tenant, tx =>
      roomConfiguration(tx, admin.organizationId)
    )
  })

  app.put('/api/admin/room-configuration', async (request, reply) => {
    const admin = await requireAdmin(resolve, request, reply)
    if (!admin) return reply
    const body = roomConfigurationBody.safeParse(request.body)
    if (!body.success) return reply.code(400).send({ error: 'invalid_request' })
    return inTenant(deps.sql, admin.tenant, async tx => {
      await tx`insert into org_room_configuration (org_id, name, value)
        values (${admin.organizationId}, ${body.data.name}, ${body.data.value})
        on conflict (org_id, name) do update set value = excluded.value`
      return roomConfiguration(tx, admin.organizationId)
    })
  })
}
