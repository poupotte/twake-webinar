import type { Logger } from 'pino'
import { z } from 'zod'
import {
  inTenant,
  postgresRefusal,
  SYSTEM,
  type Db,
  type Tx
} from '../infra/db.ts'
import {
  platformEvent,
  platformKey,
  type EventKey,
  type IncomingMessage,
  type PlatformEvent
} from './envelope.ts'
import { processedEvents } from './schema.ts'

/** An event that can never be processed: logged and dropped. */
export class MalformedEventError extends Error {}

/** A well-formed event that contradicts the copy: dead lettered. */
export class RejectedEventError extends Error {}

/** An event about an object a later event may still bring: parked, retried. */
export class NotYetKnownError extends Error {}

/**
 * Applies one event in the transaction the router opens, as the system
 * tenant; a handler switches to the tenant of its organization before its
 * writes.
 */
export type Handler = (
  event: PlatformEvent,
  tx: Tx,
  log: Logger
) => Promise<Subject>

/** Whom the event was about, for the log line of the event */
export interface Subject {
  organizationId?: string | null
  userId?: string | null
}

export type Outcome =
  'handled' | 'duplicate' | 'unrouted' | 'dropped' | 'rejected' | 'parked'

export type Park = (
  message: IncomingMessage,
  key: EventKey,
  reason: string
) => Promise<void>

export function parseOrDrop<T extends z.ZodType>(
  schema: T,
  value: unknown,
  label: string
): z.output<T> {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw new MalformedEventError(`${label}: ${z.prettifyError(result.error)}`)
  }
  return result.data
}

/**
 * Runs `process` once per key: the key is claimed in the same transaction as
 * the handler's writes, so a crash undoes both and a redelivery finds the
 * claim once they commit.
 */
export function once<T>(
  db: Db,
  key: EventKey,
  process: (tx: Tx) => Promise<T>
): Promise<{ result: T } | null> {
  return inTenant(db, SYSTEM, async tx => {
    const claimed = await tx
      .insert(processedEvents)
      .values({ source: key.source, id: key.id })
      .onConflictDoNothing()
      .returning({ id: processedEvents.id })
    if (claimed.length === 0) return null
    return { result: await process(tx) }
  })
}

/**
 * Turns a message into its outcome. Throws for a failure worth retrying (the
 * database or BBB is unreachable).
 */
export function createMessageHandler(deps: {
  db: Db
  routes: ReadonlyMap<string, Handler>
  park: Park
  logger: Logger
}) {
  const { db, routes, park, logger } = deps

  return async (message: IncomingMessage): Promise<Outcome> => {
    const key = platformKey(message)
    const event = platformEvent(message)
    const log = logger.child({
      exchange: message.exchange,
      routingKey: message.routingKey,
      source: key.source,
      id: key.id
    })
    const handler = routes.get(message.routingKey)
    if (!handler) {
      log.warn('no handler for the event')
      return 'unrouted'
    }
    let handled: { result: Subject } | null
    try {
      handled = await once(db, key, tx => handler(event, tx, log))
    } catch (caught) {
      let error = caught
      if (error instanceof NotYetKnownError) {
        try {
          await park(message, key, error.message)
          log.info({ reason: error.message }, 'event parked')
          return 'parked'
        } catch (parkError) {
          error = parkError
        }
      }
      if (error instanceof MalformedEventError) {
        log.error({ reason: error.message }, 'event dropped')
        return 'dropped'
      }
      const reason =
        error instanceof RejectedEventError
          ? error.message
          : postgresRefusal(error)
      if (reason) {
        log.error({ reason }, 'event rejected')
        return 'rejected'
      }
      throw error
    }
    if (!handled) {
      log.info('duplicate event')
      return 'duplicate'
    }
    log.info(handled.result, 'event handled')
    return 'handled'
  }
}
