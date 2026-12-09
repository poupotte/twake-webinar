import { sql } from 'drizzle-orm'
import { asSystem, type Db } from '../infra/db.ts'
import type { ConsumerStats } from '../infra/amqp.ts'

/** The event metrics, in Prometheus text: outcomes counted, queues measured. */
export async function renderEventMetrics(
  db: Db,
  stats: ConsumerStats
): Promise<string> {
  const [counts] = await asSystem(db, tx =>
    tx.execute<{ parked: number; pending: number; oldest: number }>(sql`select
      (select count(*)::int from parked_events) as parked,
      (select count(*)::int from outbox where sent_at is null) as pending,
      coalesce((select extract(epoch from now() - min(created_at))::int
        from outbox where sent_at is null), 0) as oldest`)
  )
  const lines = [
    '# HELP events_total Platform events by outcome',
    '# TYPE events_total counter',
    ...[...stats.outcomes].map(
      ([outcome, count]) =>
        `events_total{outcome="${outcome}"} ${String(count)}`
    ),
    '# HELP events_dead_lettered_total Platform events sent to the dead letter queue, by reason',
    '# TYPE events_dead_lettered_total counter',
    ...[...stats.deadLettered].map(
      ([reason, count]) =>
        `events_dead_lettered_total{reason="${reason}"} ${String(count)}`
    ),
    '# HELP events_parked Events waiting for an object the copy does not hold yet',
    '# TYPE events_parked gauge',
    `events_parked ${String(counts?.parked ?? 0)}`,
    '# HELP outbox_pending Events of the app not published yet',
    '# TYPE outbox_pending gauge',
    `outbox_pending ${String(counts?.pending ?? 0)}`,
    '# HELP outbox_oldest_pending_seconds Age of the oldest event not published yet',
    '# TYPE outbox_oldest_pending_seconds gauge',
    `outbox_oldest_pending_seconds ${String(counts?.oldest ?? 0)}`
  ]
  return `${lines.join('\n')}\n`
}
