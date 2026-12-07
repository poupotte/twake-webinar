import { createHash } from 'node:crypto'
import amqplib from 'amqplib'
import type { Logger } from 'pino'
import { isTransient } from './db.ts'

export interface Delivery {
  exchange: string
  routingKey: string
  messageId: string
  body: unknown
}

export interface Binding {
  exchange: string
  routingKey: string
}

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

const MAX_ATTEMPTS = 5

// Common settings sends no message id: a redelivery has the same content, and
// two updates never do, since each carries its own version.
const contentId = (body: Buffer) =>
  `sha256:${createHash('sha256').update(body).digest('base64url')}`

/**
 * One queue for the app, bound to the platform events it reads, with a dead
 * letter queue. A transient failure is retried; one that keeps failing goes
 * to the dead letter queue so the others go on.
 */
export async function startConsumer(options: {
  url: string
  queue: string
  bindings: readonly Binding[]
  logger: Logger
  handle: (delivery: Delivery) => Promise<void>
  prefetch?: number
}) {
  const connection = await amqplib.connect(options.url)
  const channel = await connection.createChannel()
  const deadLetterExchange = `${options.queue}.dlx`
  await channel.assertExchange(deadLetterExchange, 'fanout', { durable: true })
  await channel.assertQueue(`${options.queue}.dlq`, { durable: true })
  await channel.bindQueue(`${options.queue}.dlq`, deadLetterExchange, '')
  await channel.assertQueue(options.queue, {
    durable: true,
    deadLetterExchange
  })
  for (const { exchange, routingKey } of options.bindings) {
    await channel.assertExchange(exchange, 'topic', { durable: true })
    await channel.bindQueue(options.queue, exchange, routingKey)
  }
  await channel.prefetch(options.prefetch ?? 5)
  const attempts = new Map<string, number>()
  const { consumerTag } = await channel.consume(options.queue, message => {
    if (!message) return
    const { exchange, routingKey } = message.fields
    const messageId =
      typeof message.properties.messageId === 'string'
        ? message.properties.messageId
        : contentId(message.content)
    let body: unknown
    try {
      body = JSON.parse(message.content.toString('utf8'))
    } catch {
      options.logger.warn({ routingKey }, 'event is not JSON, dropped')
      channel.nack(message, false, false)
      return
    }
    options
      .handle({ exchange, routingKey, messageId, body })
      .then(() => {
        attempts.delete(messageId)
        channel.ack(message)
      })
      .catch((error: unknown) => {
        const attempt = (attempts.get(messageId) ?? 0) + 1
        attempts.set(messageId, attempt)
        if (!isTransient(error) && attempt >= MAX_ATTEMPTS) {
          options.logger.error(
            { err: error, routingKey, messageId },
            'event sent to the dead letter queue after repeated failures'
          )
          attempts.delete(messageId)
          channel.nack(message, false, false)
          return
        }
        options.logger.warn(
          { err: error, routingKey, messageId, attempt },
          'event failed, retried'
        )
        setTimeout(() => channel.nack(message, false, true), 1000 * attempt)
      })
  })
  options.logger.info(
    { queue: options.queue, bindings: options.bindings.length },
    'consuming platform events'
  )
  return {
    async close() {
      await channel.cancel(consumerTag)
      await channel.close()
      await connection.close()
    }
  }
}

export async function startPublisher(url: string, exchange: string) {
  const connection = await amqplib.connect(url)
  const channel = await connection.createConfirmChannel()
  await channel.assertExchange(exchange, 'topic', { durable: true })
  return {
    publish(event: OutgoingEvent): Promise<void> {
      return new Promise((resolve, reject) => {
        channel.publish(
          exchange,
          event.type,
          Buffer.from(JSON.stringify(event)),
          {
            messageId: event.id,
            contentType: 'application/cloudevents+json',
            persistent: true
          },
          error => (error ? reject(error as Error) : resolve())
        )
      })
    },
    async close() {
      await channel.close()
      await connection.close()
    }
  }
}

export type Publisher = Awaited<ReturnType<typeof startPublisher>>
