import { sql } from 'drizzle-orm'
import {
  bigserial,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text
} from 'drizzle-orm/pg-core'
import { systemRows, timestamptz } from '../infra/db.ts'
import type { OutgoingEvent } from './outbox.ts'

// Events of the app, written with the change they tell and relayed to
// RabbitMQ once committed. Anyone writes, only the relay reads.
export const outbox = pgTable.withRLS(
  'outbox',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    orgId: text('org_id'),
    event: jsonb().$type<OutgoingEvent>().notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    attempts: integer().notNull().default(0),
    sentAt: timestamptz('sent_at')
  },
  table => [
    index('outbox_pending')
      .on(table.id)
      .where(sql`sent_at is null`),
    pgPolicy('write', { for: 'insert', withCheck: sql`true` }),
    pgPolicy('relay', { using: sql`app_system()` })
  ]
)

// Keyed by where the event comes from and its id there: ('amqp', message id)
// for a platform event, (source, id) for a CloudEvent.
export const processedEvents = pgTable.withRLS(
  'processed_events',
  {
    id: text().notNull(),
    processedAt: timestamptz('processed_at').notNull().defaultNow(),
    source: text().notNull()
  },
  table => [primaryKey({ columns: [table.source, table.id] }), systemRows()]
)

// An event about an object the copy does not hold yet, retried until the
// event that brings it arrives, then dead lettered.
export const parkedEvents = pgTable.withRLS(
  'parked_events',
  {
    source: text().notNull(),
    id: text().notNull(),
    exchange: text().notNull(),
    routingKey: text('routing_key').notNull(),
    messageId: text('message_id'),
    body: jsonb().notNull(),
    reason: text().notNull(),
    parkedAt: timestamptz('parked_at').notNull().defaultNow()
  },
  table => [primaryKey({ columns: [table.source, table.id] }), systemRows()]
)

// When each object was last changed by an event, so an older one does not
// overwrite it. Kept after the object is deleted, so a late event cannot bring
// it back.
export const lastChanges = pgTable.withRLS(
  'last_changes',
  {
    object: text().primaryKey(),
    at: timestamptz('at').notNull()
  },
  () => [systemRows()]
)
