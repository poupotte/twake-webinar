import { z } from 'zod'
import { organizationRoles } from '@twake-bbb/api-contract'
import type { Deps } from '../context.ts'
import { enterTenant, organizationTenant, type Tx } from '../infra/db.ts'
import { deleteRoomEverywhere } from '../modules/recordings/recordings.ts'
import type { RoomRow } from '../store.ts'
import {
  deletedSince,
  emailDeletedKey,
  isFresh,
  markDeleted,
  memberDisabledKey,
  memberRoleKey,
  organizationBlockedKey,
  organizationDeletedKey,
  userDeletedKey
} from './freshness.ts'
import { MalformedEventError, parseOrDrop, type Handler } from './router.ts'
import type { PlatformEventName } from './topology.ts'

const optional = <T extends z.ZodType>(schema: T) =>
  schema.nullish().catch(null)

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

const lower = (email: string | null | undefined) => email?.toLowerCase() ?? null

function deletionMarkers(person: {
  userId: string | null
  email: string | null
}) {
  return [
    ...(person.userId ? [userDeletedKey(person.userId)] : []),
    ...(person.email ? [emailDeletedKey(person.email)] : [])
  ]
}

async function deleteRooms(deps: Deps, tx: Tx, rooms: RoomRow[]) {
  for (const room of rooms) await deleteRoomEverywhere(deps, tx, room)
}

export function platformRoutes(deps: Deps): ReadonlyMap<string, Handler> {
  const settingsUpdatedHandler: Handler = async (event, tx, log) => {
    const { version, payload: person } = parseOrDrop(
      settingsUpdated,
      event.body,
      event.routingKey
    )
    if (await deletedSince(tx, event.at, [emailDeletedKey(person.email)])) {
      log.info('settings of a deleted person, ignored')
      return {}
    }
    const name =
      person.display_name?.trim() ||
      [person.first_name?.trim(), person.last_name?.trim()]
        .filter(Boolean)
        .join(' ') ||
      null
    // Settings carry their own version: an older one is ignored.
    await tx`insert into user_settings (email, version, language, timezone, theme, avatar, name)
      values (${person.email}, ${version}, ${person.language ?? null},
              ${person.timezone ?? null}, ${person.theme ?? null},
              ${person.avatar ?? null}, ${name})
      on conflict (email) do update set version = excluded.version,
        language = excluded.language, timezone = excluded.timezone,
        theme = excluded.theme, avatar = excluded.avatar, name = excluded.name
      where user_settings.version < excluded.version`
    return {}
  }

  const memberHandler: Handler = async (event, tx, log) => {
    const member = parseOrDrop(memberEvent, event.body, event.routingKey)
    const organizationId = member.organizationId
    const userId = member.uuid ?? null
    const email = lower(member.internalEmail ?? member.email)
    const person = userId ?? email
    if (!person) throw new MalformedEventError('no uuid nor email')
    const subject = { organizationId, userId }
    const isRoleChange = event.routingKey === 'b2b.member.role.changed'
    const role = member.newRole ?? member.role ?? null
    if (isRoleChange && !role) throw new MalformedEventError('no role')
    const markers = [
      organizationDeletedKey(organizationId),
      ...deletionMarkers({ userId, email })
    ]
    const object = isRoleChange
      ? memberRoleKey(organizationId, person)
      : memberDisabledKey(organizationId, person)
    if (
      (await deletedSince(tx, event.at, markers)) ||
      !(await isFresh(tx, event.at, object))
    ) {
      log.info(subject, 'older than what the copy holds, ignored')
      return subject
    }
    await enterTenant(tx, organizationTenant(organizationId))
    if (isRoleChange) {
      const updated = await tx`update org_members set role = ${role},
          role_from_event = true
        where org_id = ${organizationId}
          and (user_id = ${userId} or email = ${email})`
      if (updated.count === 0 && userId && email) {
        await tx`insert into org_members (org_id, user_id, email, role, role_from_event)
          values (${organizationId}, ${userId}, ${email}, ${role}, true)`
      }
    } else {
      await tx`update org_members
        set disabled = ${event.routingKey === 'b2b.member.disabled'}
        where org_id = ${organizationId}
          and (user_id = ${userId} or email = ${email})`
    }
    return subject
  }

  const organizationUserDeleted: Handler = async (event, tx) => {
    const person = parseOrDrop(userDeleted, event.body, event.routingKey)
    if (!person.organizationId) throw new MalformedEventError('no organization')
    const organizationId = person.organizationId
    const userId = person.uuid ?? null
    const email = lower(person.internalEmail)
    await markDeleted(tx, event.at, deletionMarkers({ userId, email }))
    await enterTenant(tx, organizationTenant(organizationId))
    const rooms = await tx<RoomRow[]>`select * from rooms
      where org_id = ${organizationId}
        and (owner_id = ${userId} or owner_email = ${email})`
    await deleteRooms(deps, tx, rooms)
    await tx`delete from room_members where org_id = ${organizationId}
      and (user_id = ${userId} or email = ${email})`
    await tx`delete from room_invites where org_id = ${organizationId}
      and email = ${email}`
    await tx`delete from org_members where org_id = ${organizationId}
      and (user_id = ${userId} or email = ${email})`
    return { organizationId, userId }
  }

  // A B2C person: no organization, so the work stays the system's.
  const personDeleted: Handler = async (event, tx) => {
    const person = parseOrDrop(userDeleted, event.body, event.routingKey)
    const userId = person.uuid ?? null
    const email = lower(person.internalEmail)
    await markDeleted(tx, event.at, deletionMarkers({ userId, email }))
    const rooms = await tx<RoomRow[]>`select * from rooms
      where org_id is null
        and (owner_id = ${userId} or owner_email = ${email})`
    await deleteRooms(deps, tx, rooms)
    if (email) await tx`delete from user_settings where email = ${email}`
    return { userId }
  }

  const organizationDeleted: Handler = async (event, tx) => {
    const { organizationId } = parseOrDrop(
      organizationEvent,
      event.body,
      event.routingKey
    )
    await markDeleted(tx, event.at, [organizationDeletedKey(organizationId)])
    await enterTenant(tx, organizationTenant(organizationId))
    const rooms = await tx<RoomRow[]>`select * from rooms
      where org_id = ${organizationId}`
    await deleteRooms(deps, tx, rooms)
    await tx`delete from org_settings where org_id = ${organizationId}`
    await tx`delete from org_room_configuration where org_id = ${organizationId}`
    await tx`delete from org_members where org_id = ${organizationId}`
    return { organizationId }
  }

  const organizationBlocking: Handler = async (event, tx, log) => {
    const { organizationId } = parseOrDrop(
      organizationEvent,
      event.body,
      event.routingKey
    )
    const subject = { organizationId }
    if (
      (await deletedSince(tx, event.at, [
        organizationDeletedKey(organizationId)
      ])) ||
      !(await isFresh(tx, event.at, organizationBlockedKey(organizationId)))
    ) {
      log.info(subject, 'older than what the copy holds, ignored')
      return subject
    }
    const blocked = event.routingKey === 'organization.blocked'
    await enterTenant(tx, organizationTenant(organizationId))
    await tx`insert into org_settings (org_id, blocked) values (${organizationId}, ${blocked})
      on conflict (org_id) do update set blocked = excluded.blocked, updated_at = now()`
    return subject
  }

  const routes: [PlatformEventName, Handler][] = [
    ['user.settings.updated', settingsUpdatedHandler],
    ['b2b.member.role.changed', memberHandler],
    ['b2b.member.disabled', memberHandler],
    ['b2b.member.enabled', memberHandler],
    ['domain.user.deleted', organizationUserDeleted],
    ['domain.organization.deleted', organizationDeleted],
    ['user.deleted', personDeleted],
    ['organization.blocked', organizationBlocking],
    ['organization.unblocked', organizationBlocking]
  ]
  return new Map<string, Handler>(routes)
}
