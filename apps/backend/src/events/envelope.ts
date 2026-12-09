import { createHash } from 'node:crypto'
import { z } from 'zod'

/** A message from a platform exchange, as its owner publishes it. */
export interface PlatformEvent {
  routingKey: string
  body: unknown
  /** When its owner made it, for the order of events about one object */
  at: Date | undefined
}

/** Where an event comes from and its id there: what makes it unique. */
export interface EventKey {
  source: string
  id: string
}

export interface IncomingMessage {
  exchange: string
  routingKey: string
  messageId?: string
  /** AMQP timestamp, in seconds */
  timestamp?: number
  body: unknown
}

// Ids end up in primary keys, which Postgres caps at about 2.7 KB.
const MAX_ID = 255

const requestId = z.looseObject({ request_id: z.string().min(1).max(MAX_ID) })

const bodyTime = z.looseObject({
  timestamp: z.iso.datetime({ offset: true })
})

/**
 * The key of a platform event: its message id. Common settings publishes
 * without one and names each message in its body instead; failing that, a
 * redelivery has the same content, so its hash is the key.
 */
export function platformKey(message: IncomingMessage): EventKey {
  const id =
    (message.messageId && message.messageId.length <= MAX_ID
      ? message.messageId
      : undefined) ??
    requestId.safeParse(message.body).data?.request_id ??
    `sha256:${createHash('sha256').update(JSON.stringify(message.body)).digest('base64url')}`
  return { source: 'amqp', id }
}

/** The time the event carries in its body, else the one of its message. */
export function platformEvent(message: IncomingMessage): PlatformEvent {
  const timestamp = bodyTime.safeParse(message.body).data?.timestamp
  return {
    routingKey: message.routingKey,
    body: message.body,
    at:
      timestamp !== undefined
        ? new Date(timestamp)
        : message.timestamp !== undefined
          ? new Date(message.timestamp * 1000)
          : undefined
  }
}
