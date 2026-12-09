import { and, gte, inArray, sql } from 'drizzle-orm'
import type { Tx } from '../infra/db.ts'
import { lastChanges } from './schema.ts'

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
  const accepted = await tx
    .insert(lastChanges)
    .values({ object, at })
    .onConflictDoUpdate({
      target: lastChanges.object,
      set: { at: sql`excluded.at` },
      setWhere: sql`${lastChanges.at} <= excluded.at`
    })
    .returning({ object: lastChanges.object })
  return accepted.length > 0
}

/** Whether one of `markers` was deleted at or after `at`. */
export async function deletedSince(
  tx: Tx,
  at: Date | undefined,
  markers: string[]
): Promise<boolean> {
  if (at === undefined || markers.length === 0) return false
  const [deleted] = await tx
    .select({ object: lastChanges.object })
    .from(lastChanges)
    .where(and(inArray(lastChanges.object, markers), gte(lastChanges.at, at)))
    .limit(1)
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
