import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  index,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  uuid
} from 'drizzle-orm/pg-core'
import type { OrganizationRole } from '@twake-webinar/api-contract'
import { organizationRows, timestamptz } from '../../infra/db.ts'

// Role and state of each member, from the SSO claims at sign-in and from
// the b2b.member.* events, the newest winning.
export const orgMembers = pgTable.withRLS(
  'org_members',
  {
    orgId: text('org_id').notNull(),
    userId: uuid('user_id').notNull(),
    email: text().notNull(),
    name: text(),
    role: text().$type<OrganizationRole>(),
    disabled: boolean().notNull().default(false),
    roleFromEvent: boolean('role_from_event').notNull().default(false),
    seenAt: timestamptz('seen_at').notNull().defaultNow()
  },
  table => [
    primaryKey({ columns: [table.orgId, table.userId] }),
    index('org_members_email').on(table.orgId, table.email),
    organizationRows()
  ]
)

// A person's Twake Workplace settings, from user.settings.updated.
export const userSettings = pgTable.withRLS(
  'user_settings',
  {
    email: text().primaryKey(),
    version: bigint({ mode: 'number' }).notNull(),
    language: text(),
    timezone: text(),
    theme: text(),
    avatar: text(),
    name: text()
  },
  () => [
    pgPolicy('own', {
      using: sql`app_system() or email = app_email()`,
      withCheck: sql`app_system() or email = app_email()`
    })
  ]
)

// SSO sessions ended by a back-channel logout. Checked before any tenant is
// known, so outside row level security.
export const revokedSessions = pgTable('revoked_sessions', {
  sessionId: text('session_id').primaryKey(),
  revokedAt: timestamptz('revoked_at').notNull().defaultNow()
})
