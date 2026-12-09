import { and, asc, eq, getColumns, sql } from 'drizzle-orm'
import type { Logger } from 'pino'
import { asSystem, inTenant, SYSTEM, type Db } from '../infra/db.ts'
import type { IncomingMessage } from './envelope.ts'
import type { Outcome, Park } from './router.ts'
import { parkedEvents } from './schema.ts'

export const WAIT_SECONDS = 5 * 60
const RETRY_EVERY_MS = 5000
const BATCH = 100
const PARKING_LOCK = 0x62626470

export type DeadLetter = (
  message: IncomingMessage,
  reason: string
) => Promise<void>

export function parkIn(db: Db): Park {
  return async (message, key, reason) => {
    await asSystem(db, tx =>
      tx
        .insert(parkedEvents)
        .values({
          source: key.source,
          id: key.id,
          exchange: message.exchange,
          routingKey: message.routingKey,
          messageId: message.messageId ?? null,
          body: message.body,
          reason
        })
        .onConflictDoNothing()
    )
  }
}

/**
 * Runs the parked events again. One the copy still cannot take stays parked
 * until it has waited WAIT_SECONDS, then goes to the dead letter queue.
 */
export async function retryParked(
  db: Db,
  handle: (message: IncomingMessage) => Promise<Outcome>,
  deadLetter: DeadLetter,
  log: Logger
): Promise<void> {
  const rows = await asSystem(db, tx =>
    tx
      .select({
        ...getColumns(parkedEvents),
        expired: sql<boolean>`${parkedEvents.parkedAt} < now() - make_interval(secs => ${WAIT_SECONDS})`
      })
      .from(parkedEvents)
      .orderBy(asc(parkedEvents.parkedAt))
      .limit(BATCH)
  )
  for (const row of rows) {
    const message: IncomingMessage = {
      exchange: row.exchange,
      routingKey: row.routingKey,
      ...(row.messageId !== null && { messageId: row.messageId }),
      body: row.body
    }
    const context = {
      routingKey: row.routingKey,
      source: row.source,
      id: row.id
    }
    let outcome: Outcome
    try {
      outcome = await handle(message)
    } catch (error) {
      log.warn({ err: error, ...context }, 'parked event failed, retried')
      continue
    }
    if (outcome === 'parked' && !row.expired) continue
    try {
      // The row goes only once the dead letter is sent.
      await asSystem(db, async tx => {
        await tx
          .delete(parkedEvents)
          .where(
            and(
              eq(parkedEvents.source, row.source),
              eq(parkedEvents.id, row.id)
            )
          )
        if (outcome === 'parked' || outcome === 'rejected') {
          await deadLetter(message, row.reason)
          log.warn(
            { ...context, reason: row.reason },
            'parked event dead lettered'
          )
        }
      })
    } catch (error) {
      log.error(
        { err: error, ...context },
        'parked event could not leave the parking'
      )
    }
  }
}

/** Retries the parked events every few seconds, one replica at a time. */
export function scheduleParkedRetries(
  db: Db,
  handle: (message: IncomingMessage) => Promise<Outcome>,
  deadLetter: DeadLetter,
  log: Logger
): () => Promise<void> {
  let timer: NodeJS.Timeout | undefined
  let stopped = false
  let running: Promise<void> = Promise.resolve()
  const pass = () =>
    inTenant(db, SYSTEM, async tx => {
      const [lock] = await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(${PARKING_LOCK}) as locked`
      )
      if (lock?.locked) await retryParked(db, handle, deadLetter, log)
    })
  const loop = () => {
    running = pass()
      .catch((error: unknown) => {
        log.error({ err: error }, 'retrying parked events failed')
      })
      .finally(() => {
        if (!stopped) timer = setTimeout(loop, RETRY_EVERY_MS)
      })
  }
  timer = setTimeout(loop, RETRY_EVERY_MS)
  // A pass may still dead letter, so the broker connection must outlive it.
  return () => {
    stopped = true
    clearTimeout(timer)
    return running
  }
}
