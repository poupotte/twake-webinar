import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { eq } from 'drizzle-orm'
import { pino } from 'pino'
import { buildApp, renderMetrics, type Metrics } from './app.ts'
import { createAuthenticator, discoverIdentityProvider } from './auth.ts'
import { loadConfig } from './config.ts'
import type { Deps } from './context.ts'
import { renderEventMetrics } from './events/metrics.ts'
import { startRelay } from './events/outbox.ts'
import { parkIn, scheduleParkedRetries } from './events/parking.ts'
import { platformRoutes } from './events/platform.ts'
import { createMessageHandler } from './events/router.ts'
import { consumerStats, startConsumer, startPublisher } from './infra/amqp.ts'
import { httpBbb } from './infra/bbb.ts'
import { contactSearchClient } from './infra/contacts.ts'
import {
  asSystem,
  assertRowLevelSecurity,
  connect,
  migrate,
  pendingMigrations
} from './infra/db.ts'
import { startErrorReporting } from './infra/errorReporting.ts'
import { startPoller } from './modules/meetings/meetings.ts'
import { rooms } from './modules/rooms/schema.ts'
import { revokedSessions } from './modules/session/schema.ts'
import { createStatusHub } from './status.ts'

const config = loadConfig()
// Before the logger, whose error lines it reports
const stopErrorReporting = config.SENTRY_DSN
  ? startErrorReporting({
      dsn: config.SENTRY_DSN,
      environment: config.SENTRY_ENVIRONMENT,
      release: (
        JSON.parse(
          readFileSync(new URL('../package.json', import.meta.url), 'utf8')
        ) as { version: string }
      ).version
    })
  : undefined
const logger = pino({ level: config.LOG_LEVEL })
const db = connect(config.DATABASE_URL)

if (config.MIGRATE_ON_START) {
  const servingRole = db.$client.options.user
  const { adopted, applied } = await migrate(
    config.DATABASE_MIGRATION_URL ?? config.DATABASE_URL,
    servingRole
  )
  if (adopted) {
    logger.info(
      { baseline: adopted },
      'schema migrated before Drizzle adopted as the baseline'
    )
  }
  if (applied.length > 0) logger.info({ applied }, 'migrations applied')
}
const ownedTables = await assertRowLevelSecurity(db)
if (ownedTables.length > 0) {
  logger.warn(
    { tables: ownedTables },
    'the database role owns tables, so it can lift their row level security: serve as a role without ownership and migrate through DATABASE_MIGRATION_URL'
  )
}

const bbb = httpBbb({ url: config.BBB_URL, secret: config.BBB_SECRET })
const provider = await discoverIdentityProvider({
  issuer: new URL(config.OIDC_ISSUER),
  clientId: config.OIDC_CLIENT_ID,
  clientSecret: config.OIDC_CLIENT_SECRET,
  audience: config.OIDC_AUDIENCE
})
const authenticate = createAuthenticator({
  provider,
  isRevoked: async sessionId =>
    (
      await db
        .select({ sessionId: revokedSessions.sessionId })
        .from(revokedSessions)
        .where(eq(revokedSessions.sessionId, sessionId))
    ).length > 0
})
const status = createStatusHub({
  logger,
  check: async roomId => {
    const [room] = await asSystem(db, tx =>
      tx
        .select({ meetingId: rooms.meetingId })
        .from(rooms)
        .where(eq(rooms.id, roomId))
    )
    // Joinable as soon as BBB has it, the same rule as the join route
    return room ? (await bbb.getMeetingInfo(room.meetingId)) !== null : false
  }
})

let accepting = false
let consumerAlive = () => true
const deps: Deps = {
  db,
  bbb,
  config,
  logger,
  provider,
  authenticate,
  contacts:
    config.CONTACTS_SEARCH_URL && config.CONTACTS_SEARCH_SECRET
      ? contactSearchClient({
          url: config.CONTACTS_SEARCH_URL,
          secret: config.CONTACTS_SEARCH_SECRET,
          logger
        })
      : null,
  status,
  isReady: async () => accepting && (await pendingMigrations(db)).length === 0,
  isAlive: () => consumerAlive()
}

const metrics: Metrics = { requests: new Map() }
const app = await buildApp(deps, metrics)
await app.listen({ host: config.HTTP_HOST, port: config.HTTP_PORT })

// Prometheus, on a port of its own that the ingress does not route.
const stats = consumerStats()
const metricsServer = createServer((request, response) => {
  if (request.url !== '/metrics') {
    response.writeHead(404).end()
    return
  }
  renderEventMetrics(db, stats).then(
    events => {
      response.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' })
      response.end(renderMetrics(metrics) + events)
    },
    (error: unknown) => {
      logger.warn({ err: error }, 'metrics not rendered')
      response.writeHead(503).end()
    }
  )
}).listen(config.METRICS_PORT, config.HTTP_HOST)

const publisher = await startPublisher(
  config.RABBITMQ_URL,
  config.RABBITMQ_ACTIVITY_EXCHANGE,
  logger
)
const stopRelay = startRelay(db, publisher.publish, logger)
const handle = createMessageHandler({
  db,
  routes: platformRoutes(deps),
  park: parkIn(db),
  logger
})
const consumer = await startConsumer({
  url: config.RABBITMQ_URL,
  queue: {
    queue: config.RABBITMQ_QUEUE,
    maxAttempts: config.RABBITMQ_MAX_ATTEMPTS,
    deliveryLimit: config.RABBITMQ_DELIVERY_LIMIT
  },
  logger,
  stats,
  handle
})
consumerAlive = consumer.isAlive
const stopParked = scheduleParkedRetries(
  db,
  handle,
  consumer.deadLetter,
  logger
)
const stopPoller = startPoller(deps)
accepting = true
logger.info('twake-webinar backend started')

let stopping = false
async function shutdown(signal: string) {
  if (stopping) return
  stopping = true
  accepting = false
  logger.info({ signal }, 'shutting down')
  try {
    stopPoller()
    status.close()
    // A parking pass may still dead letter through the consumer's connection.
    await stopParked()
    await consumer.close()
    await stopRelay()
    await publisher.close()
    await app.close()
    metricsServer.close()
    await db.$client.end({ timeout: 5 })
  } catch (error) {
    logger.error({ err: error }, 'shutdown failed')
    process.exitCode = 1
  }
  await stopErrorReporting?.()
}
process.once('SIGTERM', signal => void shutdown(signal))
process.once('SIGINT', signal => void shutdown(signal))
