import type { Logger } from 'pino'
import { z } from 'zod'
import { organizationRoles } from '@twake-bbb/api-contract'
import type { Deps } from './context.ts'
import type { Binding, Delivery, Publisher } from './infra/amqp.ts'
import { asOrganization, asSystem, type Sql, type Tx } from './infra/db.ts'
import type { RoomRow } from './store.ts'
import { deleteRoomEverywhere } from './modules/recordings.ts'

export const bindings: readonly Binding[] = [
  { exchange: 'settings', routingKey: 'user.settings.updated' },
  { exchange: 'b2b', routingKey: 'b2b.member.role.changed' },
  { exchange: 'b2b', routingKey: 'b2b.member.disabled' },
  { exchange: 'b2b', routingKey: 'b2b.member.enabled' },
  { exchange: 'b2b', routingKey: 'domain.user.deleted' },
  { exchange: 'b2b', routingKey: 'domain.organization.deleted' },
  { exchange: 'auth', routingKey: 'user.deleted' },
  { exchange: 'billing', routingKey: 'organization.blocked' },
  { exchange: 'billing', routingKey: 'organization.unblocked' }
]

const optional = <T extends z.ZodType>(schema: T) => schema.nullish().catch(null)

const settingsUpdated = z.looseObject({
  version: z.coerce.number().int().nonnegative(),
  payload: z.looseObject({
    email: z.email().transform(email => email.toLowerCase()),
    language: optional(z.string().min(1)),
    timezone: optional(z.string().min(1)),
    theme: optional(z.string().min(1)),
    avatar: optional(z.string().min(1)),
    first_name: optional(z.string()),
    last_name: optional(z.string()),
    display_name: optional(z.string())
  })
})

// The member events carry the person by uuid, by email, or both.
const memberEvent = z.looseObject({
  organizationId: z.string().min(1),
  uuid: optional(z.uuid()),
  internalEmail: optional(z.email()),
  email: optional(z.email()),
  role: optional(z.enum(organizationRoles)),
  newRole: optional(z.enum(organizationRoles))
})

const userDeleted = z.looseObject({
  organizationId: optional(z.string().min(1)),
  uuid: optional(z.uuid()),
  internalEmail: optional(z.email())
})

const organizationEvent = z.looseObject({ organizationId: z.string().min(1) })

class Drop extends Error {}

function parse<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const parsed = schema.safeParse(body)
  if (!parsed.success) throw new Drop(parsed.error.message)
  return parsed.data
}

async function deleteRooms(deps: Deps, tx: Tx, rooms: RoomRow[]) {
  for (const room of rooms) await deleteRoomEverywhere(deps, tx, room)
}

export function createHandler(deps: Deps) {
  const { sql, logger } = deps

  async function apply(delivery: Delivery): Promise<void> {
    const { routingKey, body } = delivery
    switch (routingKey) {
      case 'user.settings.updated': {
        const { version, payload: person } = parse(settingsUpdated, body)
        const name =
          person.display_name?.trim() ||
          [person.first_name?.trim(), person.last_name?.trim()]
            .filter(Boolean)
            .join(' ') ||
          null
        // A message older than the settings held is ignored.
        await asSystem(sql, tx =>
          tx`insert into user_settings (email, version, language, timezone, theme, avatar, name)
            values (${person.email}, ${version}, ${person.language ?? null},
                    ${person.timezone ?? null}, ${person.theme ?? null},
                    ${person.avatar ?? null}, ${name})
            on conflict (email) do update set version = excluded.version,
              language = excluded.language, timezone = excluded.timezone,
              theme = excluded.theme, avatar = excluded.avatar, name = excluded.name
            where user_settings.version < excluded.version`
        )
        return
      }
      case 'b2b.member.role.changed':
      case 'b2b.member.disabled':
      case 'b2b.member.enabled': {
        const event = parse(memberEvent, body)
        const email = (event.internalEmail ?? event.email)?.toLowerCase() ?? null
        const role = event.newRole ?? event.role ?? null
        await asOrganization(sql, event.organizationId, async tx => {
          if (routingKey === 'b2b.member.role.changed') {
            if (!role) throw new Drop('no role')
            const updated = await tx`update org_members set role = ${role},
                role_from_event = true
              where org_id = ${event.organizationId}
                and (user_id = ${event.uuid ?? null} or email = ${email})`
            if (updated.count === 0 && event.uuid && email) {
              await tx`insert into org_members (org_id, user_id, email, role, role_from_event)
                values (${event.organizationId}, ${event.uuid}, ${email}, ${role}, true)`
            }
          } else {
            await tx`update org_members
              set disabled = ${routingKey === 'b2b.member.disabled'}
              where org_id = ${event.organizationId}
                and (user_id = ${event.uuid ?? null} or email = ${email})`
          }
        })
        return
      }
      case 'domain.user.deleted': {
        const event = parse(userDeleted, body)
        if (!event.organizationId) throw new Drop('no organization')
        const organizationId = event.organizationId
        const email = event.internalEmail?.toLowerCase() ?? null
        await asOrganization(sql, organizationId, async tx => {
          const rooms = await tx<RoomRow[]>`select * from rooms
            where org_id = ${organizationId}
              and (owner_id = ${event.uuid ?? null} or owner_email = ${email})`
          await deleteRooms(deps, tx, rooms)
          await tx`delete from room_members where org_id = ${organizationId}
            and (user_id = ${event.uuid ?? null} or email = ${email})`
          await tx`delete from room_invites where org_id = ${organizationId}
            and email = ${email}`
          await tx`delete from org_members where org_id = ${organizationId}
            and (user_id = ${event.uuid ?? null} or email = ${email})`
        })
        return
      }
      case 'user.deleted': {
        const event = parse(userDeleted, body)
        const email = event.internalEmail?.toLowerCase() ?? null
        await asSystem(sql, async tx => {
          const rooms = await tx<RoomRow[]>`select * from rooms
            where org_id is null
              and (owner_id = ${event.uuid ?? null} or owner_email = ${email})`
          await deleteRooms(deps, tx, rooms)
          if (email) await tx`delete from user_settings where email = ${email}`
        })
        return
      }
      case 'domain.organization.deleted': {
        const { organizationId } = parse(organizationEvent, body)
        await asOrganization(sql, organizationId, async tx => {
          const rooms = await tx<RoomRow[]>`select * from rooms
            where org_id = ${organizationId}`
          await deleteRooms(deps, tx, rooms)
          await tx`delete from org_settings where org_id = ${organizationId}`
          await tx`delete from org_room_configuration where org_id = ${organizationId}`
          await tx`delete from org_members where org_id = ${organizationId}`
        })
        return
      }
      case 'organization.blocked':
      case 'organization.unblocked': {
        const { organizationId } = parse(organizationEvent, body)
        const blocked = routingKey === 'organization.blocked'
        await asOrganization(sql, organizationId, tx =>
          tx`insert into org_settings (org_id, blocked) values (${organizationId}, ${blocked})
            on conflict (org_id) do update set blocked = excluded.blocked, updated_at = now()`
        )
        return
      }
      default:
        throw new Drop(`no handler for ${routingKey}`)
    }
  }

  return async (delivery: Delivery): Promise<void> => {
    const [seen] = await asSystem(sql, tx =>
      tx`select 1 from processed_events where message_id = ${delivery.messageId}`
    )
    if (seen) return
    try {
      await apply(delivery)
    } catch (error) {
      if (!(error instanceof Drop)) throw error
      logger.warn(
        { routingKey: delivery.routingKey, reason: error.message },
        'event dropped'
      )
    }
    await asSystem(sql, tx =>
      tx`insert into processed_events (message_id) values (${delivery.messageId})
        on conflict do nothing`
    )
    logger.info({ routingKey: delivery.routingKey }, 'event applied')
  }
}

/** Sends the queued events in order, after their transaction committed. */
export function startRelay(sql: Sql, publisher: Publisher, logger: Logger) {
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    asSystem(sql, async tx => {
      const rows = await tx<{ id: string; event: Parameters<Publisher['publish']>[0] }[]>`
        select id, event from outbox where sent_at is null
        order by id limit 50 for update skip locked`
      for (const row of rows) {
        try {
          await publisher.publish(row.event)
          await tx`update outbox set sent_at = now() where id = ${row.id}`
        } catch (error) {
          logger.warn({ err: error, id: row.id }, 'event not sent, retried')
          await tx`update outbox set attempts = attempts + 1 where id = ${row.id}`
          break
        }
      }
      await tx`delete from outbox where sent_at < now() - interval '7 days'`
    })
      .catch((error: unknown) => logger.warn({ err: error }, 'outbox relay failed'))
      .finally(() => {
        running = false
      })
  }, 1000)
  timer.unref()
  return () => clearInterval(timer)
}
