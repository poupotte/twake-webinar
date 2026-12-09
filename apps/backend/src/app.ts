import rateLimit from '@fastify/rate-limit'
import Fastify, { type FastifyBaseLogger, type FastifyError } from 'fastify'
import { createUserResolver, type Deps } from './context.ts'
import { isTransient } from './infra/db.ts'
import { registerAdmin } from './modules/admin/admin.ts'
import { registerMeetings } from './modules/meetings/meetings.ts'
import { registerRecordings } from './modules/recordings/recordings.ts'
import { registerRooms } from './modules/rooms/rooms.ts'
import { onFirstSeen, registerSession } from './modules/session/session.ts'

export interface Metrics {
  requests: Map<string, number>
}

export async function buildApp(deps: Deps, metrics?: Metrics) {
  const hops = deps.config.HTTP_TRUSTED_PROXY_HOPS
  const loggerInstance: FastifyBaseLogger = deps.logger
  const app = Fastify({
    loggerInstance,
    trustProxy: (_address: string, hop: number) => hop < hops,
    bodyLimit: deps.config.PRESENTATION_MAX_BYTES
  })

  // The presentation upload sends the file as it is.
  app.addContentTypeParser(
    [
      'application/pdf',
      'application/octet-stream',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-powerpoint',
      'application/vnd.oasis.opendocument.presentation',
      'image/png',
      'image/jpeg'
    ],
    { parseAs: 'buffer' },
    (_request, body, done) => {
      done(null, body)
    }
  )
  // BBB and the SSO post forms.
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_request, body, done) => {
      done(null, Object.fromEntries(new URLSearchParams(body as string)))
    }
  )

  // Only the routes that set their own limit are limited.
  await app.register(rateLimit, { global: false })

  app.setErrorHandler<FastifyError>((error, request, reply) => {
    const status =
      error.statusCode !== undefined && error.statusCode >= 400
        ? error.statusCode
        : 500
    if (status < 500) return reply.code(status).send({ error: error.code })
    const unavailable = isTransient(error)
    request.log.error({ err: error }, error.message)
    return reply
      .code(unavailable ? 503 : 500)
      .send({ error: unavailable ? 'unavailable' : 'server_error' })
  })

  if (metrics) {
    app.addHook('onResponse', (request, reply, done) => {
      const key = [
        request.method,
        request.routeOptions.url ?? 'unmatched',
        String(reply.statusCode)
      ].join(' ')
      metrics.requests.set(key, (metrics.requests.get(key) ?? 0) + 1)
      done()
    })
  }

  app.get('/health/live', { logLevel: 'silent' }, (_request, reply) => {
    const alive = deps.isAlive()
    return reply
      .code(alive ? 200 : 503)
      .send({ status: alive ? 'ok' : 'unavailable' })
  })
  app.get('/health/ready', { logLevel: 'silent' }, async (_request, reply) => {
    const ready = await deps.isReady().catch(() => false)
    return reply
      .code(ready ? 200 : 503)
      .send({ status: ready ? 'ok' : 'unavailable' })
  })

  const resolve = createUserResolver(deps, onFirstSeen)
  registerSession(app, deps, resolve)
  registerRooms(app, deps, resolve)
  registerMeetings(app, deps, resolve)
  registerRecordings(app, deps, resolve)
  registerAdmin(app, deps, resolve)
  await app.ready()
  return app
}

export function renderMetrics(metrics: Metrics): string {
  const lines = [
    '# HELP http_requests_total HTTP requests by route and status',
    '# TYPE http_requests_total counter'
  ]
  for (const [key, count] of metrics.requests) {
    const [method = '', route = '', status = ''] = key.split(' ')
    lines.push(
      `http_requests_total{method="${method}",route="${route}",status="${status}"} ${String(count)}`
    )
  }
  const memory = process.memoryUsage()
  lines.push(
    '# TYPE process_resident_memory_bytes gauge',
    `process_resident_memory_bytes ${String(memory.rss)}`
  )
  return `${lines.join('\n')}\n`
}
