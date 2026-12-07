import { createServer } from 'node:http'
import { pino } from 'pino'
import { buildApp, renderMetrics, type Metrics } from './app.ts'
import { createAuthenticator, discoverIdentityProvider } from './auth.ts'
import { loadConfig } from './config.ts'
import type { Deps } from './context.ts'
import { createHandler, bindings, startRelay } from './events.ts'
import { startConsumer, startPublisher } from './infra/amqp.ts'
import { httpBbb } from './infra/bbb.ts'
import { contactSearchClient } from './infra/contacts.ts'
import {
  asSystem,
  assertRowLevelSecurity,
  connect,
  migrate,
  pendingMigrations
} from './infra/db.ts'
import { startPoller } from './modules/meetings.ts'
import { createStatusHub } from './status.ts'

const config = loadConfig()
const logger = pino({ level: config.LOG_LEVEL })
const sql = connect(config.DATABASE_URL)

if (config.MIGRATE_ON_START) {
  if (!config.DATABASE_MIGRATION_URL) {
    throw new Error('MIGRATE_ON_START needs DATABASE_MIGRATION_URL')
  }
  const servingRole = sql.options.user
  const applied = await migrate(config.DATABASE_MIGRATION_URL, servingRole)
  if (applied.length > 0) logger.info({ applied }, 'migrations applied')
}
await assertRowLevelSecurity(sql)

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
    (await sql`select 1 from revoked_sessions where session_id = ${sessionId}`)
      .length > 0
})
const status = createStatusHub({
  logger,
  check: async roomId => {
    const [room] = await asSystem(sql, tx =>
      tx<{ meeting_id: string }[]>`select meeting_id from rooms where id = ${roomId}`
    )
    // Joinable as soon as BBB has it, the same rule as the join route
    return room ? (await bbb.getMeetingInfo(room.meeting_id)) !== null : false
  }
})

let accepting = false
const deps: Deps = {
  sql,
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
  isReady: async () =>
    accepting && (await pendingMigrations(sql)).length === 0
}

const metrics: Metrics = { requests: new Map() }
const app = await buildApp(deps, metrics)
await app.listen({ host: config.HTTP_HOST, port: config.HTTP_PORT })

// Prometheus, on a port of its own that the ingress does not route.
const metricsServer = createServer((request, response) => {
  if (request.url !== '/metrics') {
    response.writeHead(404).end()
    return
  }
  response.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' })
  response.end(renderMetrics(metrics))
}).listen(config.METRICS_PORT, config.HTTP_HOST)

const publisher = await startPublisher(
  config.RABBITMQ_URL,
  config.RABBITMQ_ACTIVITY_EXCHANGE
)
const stopRelay = startRelay(sql, publisher, logger)
const consumer = await startConsumer({
  url: config.RABBITMQ_URL,
  queue: config.RABBITMQ_QUEUE,
  bindings,
  logger,
  handle: createHandler(deps)
})
const stopPoller = startPoller(deps)
accepting = true
logger.info('twake-bbb backend started')

let stopping = false
async function shutdown(signal: string) {
  if (stopping) return
  stopping = true
  accepting = false
  logger.info({ signal }, 'shutting down')
  try {
    stopPoller()
    stopRelay()
    status.close()
    await consumer.close()
    await publisher.close()
    await app.close()
    metricsServer.close()
    await sql.end({ timeout: 5 })
  } catch (error) {
    logger.error({ err: error }, 'shutdown failed')
    process.exitCode = 1
  }
}
process.once('SIGTERM', signal => void shutdown(signal))
process.once('SIGINT', signal => void shutdown(signal))
