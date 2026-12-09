// Every platform event the app handles, on the exchange its owner publishes
// it on; the routing key is its name. An event without a binding here never
// arrives. The first one gives the dead letter routing key of the queue, so it
// stays first.
export const PLATFORM_EVENTS = {
  'user.settings.updated': 'settings',
  'b2b.member.role.changed': 'b2b',
  'b2b.member.disabled': 'b2b',
  'b2b.member.enabled': 'b2b',
  'domain.user.deleted': 'b2b',
  'domain.organization.deleted': 'b2b',
  'user.deleted': 'auth',
  'organization.blocked': 'billing',
  'organization.unblocked': 'billing'
} as const

export type PlatformEventName = keyof typeof PLATFORM_EVENTS

export interface Binding {
  exchange: string
  routingKey: string
}

export const bindings: readonly Binding[] = Object.entries(PLATFORM_EVENTS).map(
  ([routingKey, exchange]) => ({ exchange, routingKey })
)

export interface QueueOptions {
  queue: string
  /** Handler attempts in the process before the dead letter queue */
  maxAttempts: number
  /** Deliveries before the broker dead letters a message that crashes the process */
  deliveryLimit: number
}

/**
 * One quorum queue for the app, consumed by one replica at a time, with its
 * own dead letter exchange and queue. The exchanges belong to the platform:
 * they are checked, never declared.
 */
export function subscription(options: QueueOptions) {
  const [primary, ...rest] = bindings
  if (!primary) throw new Error('no platform event to bind')
  return {
    ...primary,
    queue: options.queue,
    deadLetterRoutingKey: `${primary.routingKey}.dead`,
    options: {
      bindings: rest,
      deadLetterExchange: `${options.queue}.dlx`,
      passiveExchanges: true,
      maxRetries: options.maxAttempts,
      maxRetryDelay: 60_000,
      queueArguments: {
        'x-single-active-consumer': true,
        'x-delivery-limit': options.deliveryLimit
      }
    }
  }
}
