import type { Tx } from '../infra/db.ts'

// The objects of the copy, by the events that change them. Deletion markers
// outlive what they deleted; an email can be given to someone else later, so
// its marker only holds back older events.
export const memberRoleKey = (organizationId: string, person: string) =>
  `organization:${organizationId}:member:${person}:role`
export const memberDisabledKey = (organizationId: string, person: string) =>
  `organization:${organizationId}:member:${person}:disabled`
export const organizationBlockedKey = (organizationId: string) =>
  `organization:${organizationId}:blocked`
export const organizationDeletedKey = (organizationId: string) =>
  `organization:${organizationId}:deleted`
export const userDeletedKey = (userId: string) => `user:${userId}:deleted`
export const emailDeletedKey = (email: string) => `email:${email}:deleted`

/**
 * Records that an event of time `at` changed `object`, unless a newer one
 * already did: false then, and the event must not apply. An event without a
 * time cannot be ordered, so it applies.
 */
export async function isFresh(
  tx: Tx,
  at: Date | undefined,
  object: string
): Promise<boolean> {
  if (at === undefined) return true
  const accepted = await tx`insert into last_changes (object, at)
    values (${object}, ${at})
    on conflict (object) do update set at = excluded.at
      where last_changes.at <= excluded.at
    returning 1`
  return accepted.length > 0
}

/** Whether one of `markers` was deleted at or after `at`. */
export async function deletedSince(
  tx: Tx,
  at: Date | undefined,
  markers: string[]
): Promise<boolean> {
  if (at === undefined || markers.length === 0) return false
  const [deleted] = await tx`select 1 from last_changes
    where object = any(${markers}) and at >= ${at} limit 1`
  return deleted !== undefined
}

/** Marks objects deleted at `at`, keeping a later deletion time. */
export async function markDeleted(
  tx: Tx,
  at: Date | undefined,
  markers: string[]
): Promise<void> {
  for (const marker of markers) await isFresh(tx, at, marker)
}
