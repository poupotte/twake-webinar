import { and, eq, isNull, sql, type SQL } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { z } from 'zod'
import { organizationRoles } from '@twake-webinar/api-contract'
import type { Deps } from '../context.ts'
import { enterTenant, organizationTenant, type Tx } from '../infra/db.ts'
import { orgRoomConfiguration, orgSettings } from '../modules/admin/schema.ts'
import { deleteRoomEverywhere } from '../modules/recordings/recordings.ts'
import { roomInvites, roomMembers, rooms } from '../modules/rooms/schema.ts'
import { orgMembers, userSettings } from '../modules/session/schema.ts'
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

// The person by uuid or by email, either of which may be missing: a missing
// one matches nothing.
const isPerson = (
  userColumn: AnyPgColumn,
  emailColumn: AnyPgColumn,
  person: { userId: string | null; email: string | null }
): SQL =>
  sql`(${userColumn} = ${person.userId} or ${emailColumn} = ${person.email})`

async function deleteRooms(deps: Deps, tx: Tx, owned: RoomRow[]) {
  for (const room of owned) await deleteRoomEverywhere(deps, tx, room)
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
    await tx
      .insert(userSettings)
      .values({
        email: person.email,
        version,
        language: person.language ?? null,
        timezone: person.timezone ?? null,
        theme: person.theme ?? null,
        avatar: person.avatar ?? null,
        name
      })
      .onConflictDoUpdate({
        target: userSettings.email,
        set: {
          version: sql`excluded.version`,
          language: sql`excluded.language`,
          timezone: sql`excluded.timezone`,
          theme: sql`excluded.theme`,
          avatar: sql`excluded.avatar`,
          name: sql`excluded.name`
        },
        setWhere: sql`${userSettings.version} < excluded.version`
      })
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
    const isMember = and(
      eq(orgMembers.orgId, organizationId),
      isPerson(orgMembers.userId, orgMembers.email, { userId, email })
    )
    if (isRoleChange) {
      const updated = await tx
        .update(orgMembers)
        .set({ role, roleFromEvent: true })
        .where(isMember)
        .returning({ userId: orgMembers.userId })
      if (updated.length === 0 && userId && email) {
        await tx.insert(orgMembers).values({
          orgId: organizationId,
          userId,
          email,
          role,
          roleFromEvent: true
        })
      }
    } else {
      await tx
        .update(orgMembers)
        .set({ disabled: event.routingKey === 'b2b.member.disabled' })
        .where(isMember)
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
    const owned = await tx
      .select()
      .from(rooms)
      .where(
        and(
          eq(rooms.orgId, organizationId),
          isPerson(rooms.ownerId, rooms.ownerEmail, { userId, email })
        )
      )
    await deleteRooms(deps, tx, owned)
    await tx
      .delete(roomMembers)
      .where(
        and(
          eq(roomMembers.orgId, organizationId),
          isPerson(roomMembers.userId, roomMembers.email, { userId, email })
        )
      )
    if (email) {
      await tx
        .delete(roomInvites)
        .where(
          and(
            eq(roomInvites.orgId, organizationId),
            eq(roomInvites.email, email)
          )
        )
    }
    await tx
      .delete(orgMembers)
      .where(
        and(
          eq(orgMembers.orgId, organizationId),
          isPerson(orgMembers.userId, orgMembers.email, { userId, email })
        )
      )
    return { organizationId, userId }
  }

  // A B2C person: no organization, so the work stays the system's.
  const personDeleted: Handler = async (event, tx) => {
    const person = parseOrDrop(userDeleted, event.body, event.routingKey)
    const userId = person.uuid ?? null
    const email = lower(person.internalEmail)
    await markDeleted(tx, event.at, deletionMarkers({ userId, email }))
    const owned = await tx
      .select()
      .from(rooms)
      .where(
        and(
          isNull(rooms.orgId),
          isPerson(rooms.ownerId, rooms.ownerEmail, { userId, email })
        )
      )
    await deleteRooms(deps, tx, owned)
    if (email) {
      await tx.delete(userSettings).where(eq(userSettings.email, email))
    }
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
    const owned = await tx
      .select()
      .from(rooms)
      .where(eq(rooms.orgId, organizationId))
    await deleteRooms(deps, tx, owned)
    await tx.delete(orgSettings).where(eq(orgSettings.orgId, organizationId))
    await tx
      .delete(orgRoomConfiguration)
      .where(eq(orgRoomConfiguration.orgId, organizationId))
    await tx.delete(orgMembers).where(eq(orgMembers.orgId, organizationId))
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
    await tx
      .insert(orgSettings)
      .values({ orgId: organizationId, blocked })
      .onConflictDoUpdate({
        target: orgSettings.orgId,
        set: { blocked: sql`excluded.blocked`, updatedAt: sql`now()` }
      })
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
