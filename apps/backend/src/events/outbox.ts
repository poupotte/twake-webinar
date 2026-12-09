import { asc, eq, isNull, lt, sql } from 'drizzle-orm'
import type { Logger } from 'pino'
import { inTenant, SYSTEM, type Db } from '../infra/db.ts'
import { outbox } from './schema.ts'

export interface OutgoingEvent {
  specversion: '1.0'
  id: string
  source: string
  type: string
  time: string
  subject?: string
  twakeorg?: string
  twakeactorid?: string
  data: Record<string, unknown>
}

export type PublishEvent = (event: OutgoingEvent) => Promise<void>

const RELAY_EVERY_MS = 500
const BATCH = 100
const RELAY_LOCK = 0x6262726c

/**
 * Publishes the pending rows in id order and marks them sent, holding a lock
 * so that one replica relays at a time. Stops at the first failure: the next
 * pass starts again from that row.
 */
export async function relayOutbox(
  db: Db,
  publish: PublishEvent,
  log: Logger
): Promise<void> {
  await inTenant(db, SYSTEM, async tx => {
    const [lock] = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(${RELAY_LOCK}) as locked`
    )
    if (!lock?.locked) return
    const rows = await tx
      .select({ id: outbox.id, event: outbox.event })
      .from(outbox)
      .where(isNull(outbox.sentAt))
      .orderBy(asc(outbox.id))
      .limit(BATCH)
    for (const row of rows) {
      try {
        await publish(row.event)
      } catch (error) {
        log.warn(
          { err: error, id: row.event.id, type: row.event.type },
          'event not sent, retried'
        )
        await tx
          .update(outbox)
          .set({ attempts: sql`${outbox.attempts} + 1` })
          .where(eq(outbox.id, row.id))
        break
      }
      await tx
        .update(outbox)
        .set({ sentAt: sql`now()` })
        .where(eq(outbox.id, row.id))
    }
    await tx
      .delete(outbox)
      .where(lt(outbox.sentAt, sql`now() - interval '1 day'`))
  })
}

export function startRelay(
  db: Db,
  publish: PublishEvent,
  log: Logger
): () => Promise<void> {
  let timer: NodeJS.Timeout | undefined
  let stopped = false
  let running: Promise<void> = Promise.resolve()
  const loop = () => {
    running = relayOutbox(db, publish, log)
      .catch((error: unknown) => {
        log.warn({ err: error }, 'outbox relay failed')
      })
      .finally(() => {
        if (!stopped) timer = setTimeout(loop, RELAY_EVERY_MS)
      })
  }
  loop()
  return () => {
    stopped = true
    clearTimeout(timer)
    return running
  }
}
