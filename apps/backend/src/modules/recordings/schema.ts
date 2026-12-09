import { sql } from 'drizzle-orm'
import {
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uuid
} from 'drizzle-orm/pg-core'
import type { Visibility } from '@twake-webinar/api-contract'
import { timestamptz } from '../../infra/db.ts'
import { followsItsRoom, rooms } from '../rooms/schema.ts'

// A cache of what BBB holds: the visibility lives in BBB.
export const recordings = pgTable.withRLS(
  'recordings',
  {
    recordId: text('record_id').primaryKey(),
    roomId: uuid('room_id').notNull(),
    orgId: text('org_id'),
    name: text().notNull(),
    visibility: text().$type<Visibility>().notNull(),
    lengthMinutes: integer('length_minutes').notNull().default(0),
    participants: integer().notNull().default(0),
    recordedAt: timestamptz('recorded_at').notNull(),
    formats: jsonb()
      .$type<{ type: string; url: string }[]>()
      .notNull()
      .default(sql`'[]'`)
  },
  table => [
    foreignKey({
      name: 'recordings_room_id_fkey',
      columns: [table.roomId],
      foreignColumns: [rooms.id]
    }).onDelete('cascade'),
    index('recordings_room').on(table.roomId),
    ...followsItsRoom()
  ]
)
