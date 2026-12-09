import type { Logger } from 'pino'
import { inTenant, SYSTEM, type Sql } from '../infra/db.ts'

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
  sql: Sql,
  publish: PublishEvent,
  log: Logger
): Promise<void> {
  await inTenant(sql, SYSTEM, async tx => {
    const [lock] = await tx<{ locked: boolean }[]>`
      select pg_try_advisory_xact_lock(${RELAY_LOCK}) as locked`
    if (!lock?.locked) return
    const rows = await tx<{ id: string; event: OutgoingEvent }[]>`
      select id::text as id, event from outbox where sent_at is null
      order by outbox.id limit ${BATCH}`
    for (const row of rows) {
      try {
        await publish(row.event)
      } catch (error) {
        log.warn(
          { err: error, id: row.event.id, type: row.event.type },
          'event not sent, retried'
        )
        await tx`update outbox set attempts = attempts + 1 where id = ${row.id}`
        break
      }
      await tx`update outbox set sent_at = now() where id = ${row.id}`
    }
    await tx`delete from outbox where sent_at < now() - interval '1 day'`
  })
}

export function startRelay(
  sql: Sql,
  publish: PublishEvent,
  log: Logger
): () => Promise<void> {
  let timer: NodeJS.Timeout | undefined
  let stopped = false
  let running: Promise<void> = Promise.resolve()
  const loop = () => {
    running = relayOutbox(sql, publish, log)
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
