import {
  DeadLetterError,
  RabbitMQClient,
  type RabbitMQMessageHandler
} from '@linagora/rabbitmq-client'
import type { Logger } from 'pino'
import type { IncomingMessage } from '../events/envelope.ts'
import type { OutgoingEvent } from '../events/outbox.ts'
import type { DeadLetter } from '../events/parking.ts'
import type { Outcome } from '../events/router.ts'
import { subscription, type QueueOptions } from '../events/topology.ts'

const FIRST_RETRY_MS = 1000
// A handler running longer is stuck.
const STUCK_MS = 5 * 60_000
// The client reconnects on its own: a broker restart should not restart the
// backend.
const DISCONNECTED_MS = 60_000

export type DeadLetterReason =
  'invalid_json' | 'max_retries_exhausted' | 'dead_letter_error'

/** What the consumer did, for the metrics and the liveness. */
export function consumerStats() {
  const outcomes = new Map<Outcome | 'failed', number>()
  const deadLettered = new Map<DeadLetterReason, number>()
  const handling = new Set<{ since: number }>()
  let unsubscribed = false
  return {
    outcomes,
    deadLettered,
    started() {
      const started = { since: Date.now() }
      handling.add(started)
      return started
    },
    ended(started: { since: number }, outcome: Outcome | 'failed') {
      handling.delete(started)
      outcomes.set(outcome, (outcomes.get(outcome) ?? 0) + 1)
    },
    deadLetter(reason: DeadLetterReason) {
      deadLettered.set(reason, (deadLettered.get(reason) ?? 0) + 1)
    },
    // The client gives up on a subscription it fails to restore, and stays
    // connected without consuming.
    reconnected({ subscriptionsFailed }: { subscriptionsFailed: number }) {
      unsubscribed = subscriptionsFailed > 0
    },
    isUnsubscribed: () => unsubscribed,
    isStuck: () =>
      [...handling].some(({ since }) => Date.now() - since > STUCK_MS)
  }
}

export type ConsumerStats = ReturnType<typeof consumerStats>

/** Alive unless a handler is stuck, the subscription is lost or the broker is gone for long. */
export function consumerAlive(
  client: Pick<RabbitMQClient, 'isConnected'>,
  stats: ConsumerStats
): () => boolean {
  let disconnectedSince: number | null = null
  return () => {
    if (client.isConnected()) disconnectedSince = null
    else disconnectedSince ??= Date.now()
    const lost =
      disconnectedSince !== null &&
      Date.now() - disconnectedSince > DISCONNECTED_MS
    return !lost && !stats.isStuck() && !stats.isUnsubscribed()
  }
}

/**
 * Hands each delivery to the router. A rejected event goes to the dead letter
 * queue at once; a thrown error is retried by the client with a growing delay,
 * then dead lettered.
 */
export function deliveryHandler(
  handle: (message: IncomingMessage) => Promise<Outcome>,
  stats: ConsumerStats
): RabbitMQMessageHandler {
  return async (body, properties) => {
    const started = stats.started()
    let outcome: Outcome
    try {
      outcome = await handle({
        exchange: properties.exchange,
        routingKey: properties.routingKey,
        ...(properties.messageId !== undefined && {
          messageId: properties.messageId
        }),
        ...(properties.timestamp !== undefined && {
          timestamp: properties.timestamp
        }),
        body
      })
    } catch (error) {
      stats.ended(started, 'failed')
      throw error
    }
    stats.ended(started, outcome)
    if (outcome === 'rejected')
      throw new DeadLetterError(`rejected ${properties.routingKey}`)
  }
}

function client(
  url: string,
  logger: Logger,
  options: { prefetch: number; maxRetries?: number; stats?: ConsumerStats }
) {
  const { stats } = options
  return new RabbitMQClient({
    url,
    prefetch: options.prefetch,
    retryDelay: FIRST_RETRY_MS,
    ...(options.maxRetries !== undefined && { maxRetries: options.maxRetries }),
    // The client logs every message at info: the router logs them already.
    logger: logger.child({ component: 'amqp' }, { level: 'warn' }),
    ...(stats && {
      hooks: {
        onReconnect: info => {
          stats.reconnected(info)
        },
        onMessageDlq: info => {
          stats.deadLetter(info.reason)
        }
      }
    })
  })
}

/** Consumes the platform events, one at a time, on the app's queue. */
export async function startConsumer(options: {
  url: string
  queue: QueueOptions
  logger: Logger
  stats: ConsumerStats
  handle: (message: IncomingMessage) => Promise<Outcome>
}) {
  const consumer = client(options.url, options.logger, {
    prefetch: 1,
    maxRetries: options.queue.maxAttempts,
    stats: options.stats
  })
  await consumer.init()
  const {
    exchange,
    routingKey,
    queue,
    deadLetterRoutingKey,
    options: subscribeOptions
  } = subscription(options.queue)
  await consumer.subscribe(
    exchange,
    routingKey,
    queue,
    deliveryHandler(options.handle, options.stats),
    subscribeOptions
  )
  options.logger.info({ queue }, 'consuming platform events')

  // Through the queue's dead letter exchange and the key its dead letter
  // queue is bound with.
  const deadLetter: DeadLetter = (message, reason) =>
    consumer.publish(
      subscribeOptions.deadLetterExchange,
      deadLetterRoutingKey,
      message.body as Record<string, unknown>,
      {
        ...(message.messageId !== undefined && {
          messageId: message.messageId
        }),
        mandatory: true,
        headers: {
          'x-twake-webinar-exchange': message.exchange,
          'x-twake-webinar-routing-key': message.routingKey,
          'x-twake-webinar-reason': reason
        }
      }
    )

  return {
    deadLetter,
    isAlive: consumerAlive(consumer, options.stats),
    close: () => consumer.close()
  }
}

/** Publishes the app's CloudEvents, routing key = type, with confirms. */
export async function startPublisher(
  url: string,
  exchange: string,
  logger: Logger
) {
  const publisher = client(url, logger, { prefetch: 1 })
  await publisher.init()
  return {
    // One attempt: the outbox relay tries again on its next pass.
    publish: (event: OutgoingEvent) =>
      publisher.publish(
        exchange,
        event.type,
        { ...event },
        { messageId: event.id, maxAttempts: 1 }
      ),
    close: () => publisher.close()
  }
}
