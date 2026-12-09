import type { Logger } from 'pino'
import { asSystem, inTenant, SYSTEM, type Sql } from '../infra/db.ts'
import type { IncomingMessage } from './envelope.ts'
import type { Outcome, Park } from './router.ts'

export const WAIT_SECONDS = 5 * 60
const RETRY_EVERY_MS = 5000
const BATCH = 100
const PARKING_LOCK = 0x62626470

export type DeadLetter = (
  message: IncomingMessage,
  reason: string
) => Promise<void>

export function parkIn(sql: Sql): Park {
  return async (message, key, reason) => {
    await asSystem(
      sql,
      tx =>
        tx`insert into parked_events
          (source, id, exchange, routing_key, message_id, body, reason)
        values (${key.source}, ${key.id}, ${message.exchange}, ${message.routingKey},
          ${message.messageId ?? null}, ${tx.json(message.body as never)}, ${reason})
        on conflict do nothing`
    )
  }
}

interface ParkedRow {
  source: string
  id: string
  exchange: string
  routing_key: string
  message_id: string | null
  body: unknown
  reason: string
  expired: boolean
}

/**
 * Runs the parked events again. One the copy still cannot take stays parked
 * until it has waited WAIT_SECONDS, then goes to the dead letter queue.
 */
export async function retryParked(
  sql: Sql,
  handle: (message: IncomingMessage) => Promise<Outcome>,
  deadLetter: DeadLetter,
  log: Logger
): Promise<void> {
  const rows = await asSystem(
    sql,
    tx =>
      tx<
        ParkedRow[]
      >`select source, id, exchange, routing_key, message_id, body, reason,
        parked_at < now() - make_interval(secs => ${WAIT_SECONDS}) as expired
      from parked_events order by parked_at limit ${BATCH}`
  )
  for (const row of rows) {
    const message: IncomingMessage = {
      exchange: row.exchange,
      routingKey: row.routing_key,
      ...(row.message_id !== null && { messageId: row.message_id }),
      body: row.body
    }
    const context = {
      routingKey: row.routing_key,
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
      await asSystem(sql, async tx => {
        await tx`delete from parked_events where source = ${row.source} and id = ${row.id}`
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
  sql: Sql,
  handle: (message: IncomingMessage) => Promise<Outcome>,
  deadLetter: DeadLetter,
  log: Logger
): () => Promise<void> {
  let timer: NodeJS.Timeout | undefined
  let stopped = false
  let running: Promise<void> = Promise.resolve()
  const pass = () =>
    inTenant(sql, SYSTEM, async tx => {
      const [lock] = await tx<{ locked: boolean }[]>`
        select pg_try_advisory_xact_lock(${PARKING_LOCK}) as locked`
      if (lock?.locked) await retryParked(sql, handle, deadLetter, log)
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
