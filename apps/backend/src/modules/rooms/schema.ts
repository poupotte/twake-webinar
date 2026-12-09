import { sql } from 'drizzle-orm'
import {
  boolean,
  bytea,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  uuid
} from 'drizzle-orm/pg-core'
import { timestamptz } from '../../infra/db.ts'

// A room is seen by its organization, by its owner when it has none (B2C), by
// a public request on it alone, and by system work: see room_in_tenant.
export const rooms = pgTable.withRLS(
  'rooms',
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: text('org_id'),
    ownerId: uuid('owner_id').notNull(),
    ownerEmail: text('owner_email').notNull(),
    ownerName: text('owner_name'),
    name: text().notNull(),
    // The link of the room: 12 characters, xxx-xxx-xxx-xxx, as in Greenlight.
    friendlyId: text('friendly_id').notNull().unique('rooms_friendly_id_key'),
    // The meeting in BBB: 40 random characters, as in Greenlight.
    meetingId: text('meeting_id').notNull().unique('rooms_meeting_id_key'),
    lastSession: timestamptz('last_session'),
    online: boolean().notNull().default(false),
    createTime: text('create_time'),
    recordingsProcessing: integer('recordings_processing').notNull().default(0),
    createdAt: timestamptz('created_at').notNull().defaultNow()
  },
  table => [
    index('rooms_org').on(table.orgId),
    index('rooms_owner').on(table.ownerId),
    pgPolicy('tenant', {
      using: sql`room_in_tenant(org_id, owner_id, id)`,
      withCheck: sql`room_in_tenant(org_id, owner_id, id)`
    })
  ]
)

// The rows of a room carry its organization and follow it: the policy of rooms
// applies to the subquery.
export const followsItsRoom = () => [
  pgPolicy('tenant', {
    using: sql`org_id is not distinct from app_org() or app_system()`,
    withCheck: sql`org_id is not distinct from app_org() or app_system()`
  }),
  pgPolicy('room', {
    as: 'restrictive',
    using: sql`exists (select 1 from rooms r where r.id = room_id)`,
    withCheck: sql`exists (select 1 from rooms r where r.id = room_id)`
  })
]

export const roomSettings = pgTable.withRLS(
  'room_settings',
  {
    roomId: uuid('room_id').notNull(),
    orgId: text('org_id'),
    name: text().notNull(),
    value: text().notNull()
  },
  table => [
    primaryKey({ columns: [table.roomId, table.name] }),
    foreignKey({
      name: 'room_settings_room_id_fkey',
      columns: [table.roomId],
      foreignColumns: [rooms.id]
    }).onDelete('cascade'),
    ...followsItsRoom()
  ]
)

export const roomMembers = pgTable.withRLS(
  'room_members',
  {
    roomId: uuid('room_id').notNull(),
    orgId: text('org_id'),
    userId: uuid('user_id').notNull(),
    email: text().notNull(),
    name: text()
  },
  table => [
    primaryKey({ columns: [table.roomId, table.userId] }),
    foreignKey({
      name: 'room_members_room_id_fkey',
      columns: [table.roomId],
      foreignColumns: [rooms.id]
    }).onDelete('cascade'),
    index('room_members_user').on(table.userId),
    ...followsItsRoom()
  ]
)

// Shares waiting for the first sign-in of a person, by email.
export const roomInvites = pgTable.withRLS(
  'room_invites',
  {
    roomId: uuid('room_id').notNull(),
    orgId: text('org_id'),
    email: text().notNull()
  },
  table => [
    primaryKey({ columns: [table.roomId, table.email] }),
    foreignKey({
      name: 'room_invites_room_id_fkey',
      columns: [table.roomId],
      foreignColumns: [rooms.id]
    }).onDelete('cascade'),
    index('room_invites_email').on(table.email),
    ...followsItsRoom()
  ]
)

export const roomPresentations = pgTable.withRLS(
  'room_presentations',
  {
    roomId: uuid('room_id').primaryKey(),
    orgId: text('org_id'),
    filename: text().notNull(),
    contentType: text('content_type').notNull(),
    data: bytea().notNull(),
    uploadedAt: timestamptz('uploaded_at').notNull().defaultNow()
  },
  table => [
    foreignKey({
      name: 'room_presentations_room_id_fkey',
      columns: [table.roomId],
      foreignColumns: [rooms.id]
    }).onDelete('cascade'),
    ...followsItsRoom()
  ]
)

// Rooms imported from Greenlight, waiting for their owner's first sign-in.
export const importedRooms = pgTable.withRLS(
  'imported_rooms',
  {
    friendlyId: text('friendly_id').primaryKey(),
    meetingId: text('meeting_id')
      .notNull()
      .unique('imported_rooms_meeting_id_key'),
    ownerEmail: text('owner_email').notNull(),
    ownerSubject: text('owner_subject'),
    name: text().notNull(),
    lastSession: timestamptz('last_session'),
    createdAt: timestamptz('created_at'),
    settings: jsonb()
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'`),
    sharedEmails: jsonb('shared_emails')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    presentationFilename: text('presentation_filename'),
    presentationContentType: text('presentation_content_type'),
    presentation: bytea()
  },
  table => [
    index('imported_rooms_owner').on(table.ownerEmail),
    pgPolicy('own', {
      using: sql`app_system() or owner_email = app_email()`,
      withCheck: sql`app_system()`
    })
  ]
)
