import { DeadLetterError } from '@linagora/rabbitmq-client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { consumerAlive, consumerStats, deliveryHandler } from '../infra/amqp.ts'
import { platformEvent, platformKey } from './envelope.ts'
import { bindings, subscription } from './topology.ts'

const message = {
  exchange: 'b2b',
  routingKey: 'b2b.member.disabled',
  body: { organizationId: 'o' }
}

describe('platformKey', () => {
  it('keys a platform event by its message id', () => {
    expect(platformKey({ ...message, messageId: 'm1' })).toEqual({
      source: 'amqp',
      id: 'm1'
    })
  })

  it('takes the request id of common settings, which sends no message id', () => {
    expect(
      platformKey({ ...message, body: { request_id: 'r1', version: 2 } })
    ).toEqual({
      source: 'amqp',
      id: 'r1'
    })
  })

  it('falls back on the content, the same for a redelivery and not for another event', () => {
    const key = platformKey(message)
    expect(key.id).toMatch(/^sha256:/)
    expect(platformKey({ ...message, body: { organizationId: 'o' } })).toEqual(
      key
    )
    expect(
      platformKey({ ...message, body: { organizationId: 'p' } })
    ).not.toEqual(key)
  })
})

describe('platformEvent', () => {
  it('dates the event by the time in its body first', () => {
    const at = '2026-12-09T10:00:00.000Z'
    expect(
      platformEvent({ ...message, timestamp: 1, body: { timestamp: at } }).at
    ).toEqual(new Date(at))
  })

  it('else by the timestamp of its message, else leaves it undated', () => {
    expect(platformEvent({ ...message, timestamp: 1_800_000_000 }).at).toEqual(
      new Date(1_800_000_000_000)
    )
    expect(platformEvent(message).at).toBe(undefined)
  })
})

describe('subscription', () => {
  it('binds every platform event to one quorum queue, consumed by one replica, on exchanges it does not own', () => {
    const queue = subscription({
      queue: 'twake-webinar',
      maxAttempts: 10,
      deliveryLimit: 20
    })
    expect([
      { exchange: queue.exchange, routingKey: queue.routingKey },
      ...queue.options.bindings
    ]).toEqual(bindings)
    expect(queue.options).toMatchObject({
      deadLetterExchange: 'twake-webinar.dlx',
      passiveExchanges: true,
      maxRetries: 10,
      queueArguments: {
        'x-single-active-consumer': true,
        'x-delivery-limit': 20
      }
    })
    expect(queue.deadLetterRoutingKey).toBe('user.settings.updated.dead')
  })
})

describe('deliveryHandler', () => {
  const properties = {
    exchange: 'b2b',
    routingKey: 'b2b.member.disabled',
    headers: {},
    messageId: 'm1'
  }

  it('counts the outcome and dead letters a rejected event at once', async () => {
    const stats = consumerStats()
    await deliveryHandler(() => Promise.resolve('handled' as const), stats)(
      {},
      properties
    )
    await expect(
      deliveryHandler(() => Promise.resolve('rejected' as const), stats)(
        {},
        properties
      )
    ).rejects.toBeInstanceOf(DeadLetterError)
    expect(Object.fromEntries(stats.outcomes)).toEqual({
      handled: 1,
      rejected: 1
    })
  })

  it('lets a failure through for the client to retry', async () => {
    const stats = consumerStats()
    await expect(
      deliveryHandler(() => Promise.reject(new Error('database down')), stats)(
        {},
        properties
      )
    ).rejects.toThrow('database down')
    expect(stats.outcomes.get('failed')).toBe(1)
  })
})

describe('consumerAlive', () => {
  afterEach(() => vi.useRealTimers())

  it('stays alive through a short broker outage, not a long one', () => {
    vi.useFakeTimers()
    let connected = false
    const isAlive = consumerAlive(
      { isConnected: () => connected },
      consumerStats()
    )
    expect(isAlive()).toBe(true)
    vi.advanceTimersByTime(61_000)
    expect(isAlive()).toBe(false)
    connected = true
    expect(isAlive()).toBe(true)
  })

  it('dies with a stuck handler or a lost subscription', () => {
    vi.useFakeTimers()
    const stats = consumerStats()
    const isAlive = consumerAlive({ isConnected: () => true }, stats)
    stats.started()
    vi.advanceTimersByTime(5 * 60_000 + 1)
    expect(isAlive()).toBe(false)

    const other = consumerStats()
    other.reconnected({ subscriptionsFailed: 1 })
    expect(consumerAlive({ isConnected: () => true }, other)()).toBe(false)
  })
})
