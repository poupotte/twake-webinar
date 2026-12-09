import { z } from 'zod'

const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform(value => value === 'true')

const list = z
  .string()
  .default('')
  .transform(value =>
    value
      .split(',')
      .map(item => item.trim())
      .filter(Boolean)
  )

// Configuration comes from the environment only, checked once at start.
const schema = z.object({
  LOG_LEVEL: z.string().default('info'),
  HTTP_HOST: z.string().default('0.0.0.0'),
  HTTP_PORT: z.coerce.number().int().default(8080),
  METRICS_PORT: z.coerce.number().int().default(9464),
  HTTP_TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  // The address users open, which BBB calls back too.
  APP_URL: z.url({ protocol: /^https?$/ }),
  // Where BBB calls back, when it does not reach APP_URL.
  CALLBACK_URL: z.url({ protocol: /^https?$/ }).optional(),
  DATABASE_URL: z.string().min(1),
  // The role that owns the tables and migrates them: DATABASE_URL when unset.
  DATABASE_MIGRATION_URL: z.string().min(1).optional(),
  MIGRATE_ON_START: flag,
  RABBITMQ_URL: z.string().min(1),
  RABBITMQ_QUEUE: z.string().default('twake-webinar'),
  // Attempts of a failing event in the process, with a growing delay, before
  // its dead letter queue.
  RABBITMQ_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(10),
  // Deliveries of one message before the broker dead letters it: stops a
  // message that crashes the process from looping.
  RABBITMQ_DELIVERY_LIMIT: z.coerce.number().int().min(1).default(20),
  RABBITMQ_ACTIVITY_EXCHANGE: z.string().default('activity'),
  OIDC_ISSUER: z.url(),
  OIDC_CLIENT_ID: z.string().min(1),
  OIDC_CLIENT_SECRET: z.string().min(1),
  // The client id the browser signs in with: its tokens carry it as audience.
  OIDC_AUDIENCE: z.string().min(1),
  BBB_URL: z.url({ protocol: /^https?$/ }),
  BBB_SECRET: z.string().min(16),
  // Signs the links BBB fetches presentations and meeting_ended from.
  CALLBACK_SECRET: z.string().min(32),
  CONTACTS_SEARCH_URL: z.url().optional(),
  CONTACTS_SEARCH_SECRET: z.string().optional(),
  B2C_ROOM_LIMIT: z.coerce.number().int().min(0).default(5),
  B2C_CAN_RECORD: flag,
  PRESENTATION_MAX_BYTES: z.coerce
    .number()
    .int()
    .default(30 * 1024 * 1024),
  JOIN_RATE_PER_MINUTE: z.coerce.number().int().min(1).default(20),
  POLL_SECONDS: z.coerce.number().int().min(5).default(60),
  ORIGIN_NAME: z.string().default('twake-webinar'),
  // Errors go to Sentry when set
  SENTRY_DSN: z.url({ protocol: /^https?$/ }).optional(),
  SENTRY_ENVIRONMENT: z.string().min(1).optional(),
  SEARCH_ORIGINS: list
})

export type Config = z.infer<typeof schema>

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env)
  if (!parsed.success) {
    throw new Error(
      `invalid configuration: ${parsed.error.issues
        .map(issue => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ')}`
    )
  }
  return parsed.data
}
