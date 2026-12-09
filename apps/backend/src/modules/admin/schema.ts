import { sql } from 'drizzle-orm'
import { boolean, jsonb, pgTable, primaryKey, text } from 'drizzle-orm/pg-core'
import type {
  ConfigurationValue,
  OrganizationSettings,
  RoomSettingName
} from '@twake-webinar/api-contract'
import { organizationRows, timestamptz } from '../../infra/db.ts'

export const orgSettings = pgTable.withRLS(
  'org_settings',
  {
    orgId: text('org_id').primaryKey(),
    settings: jsonb()
      .$type<Partial<OrganizationSettings>>()
      .notNull()
      .default(sql`'{}'`),
    blocked: boolean().notNull().default(false),
    updatedAt: timestamptz('updated_at').notNull().defaultNow()
  },
  () => [organizationRows()]
)

export const orgRoomConfiguration = pgTable.withRLS(
  'org_room_configuration',
  {
    orgId: text('org_id').notNull(),
    name: text().$type<RoomSettingName>().notNull(),
    value: text().$type<ConfigurationValue>().notNull()
  },
  table => [
    primaryKey({ columns: [table.orgId, table.name] }),
    organizationRows()
  ]
)
