// Exports one organization for Greenlight 3, which tools/greenlight/import.rb
// reads inside Greenlight. Recordings stay in BBB: Greenlight finds them back
// with its server_recordings_sync task, by meeting id.
//
//   DATABASE_MIGRATION_URL=postgres://...  node src/tools/exportOrganization.ts <org_id> > export.json
import { and, asc, eq, not } from 'drizzle-orm'
import { union } from 'drizzle-orm/pg-core'
import { asSystem, connect } from '../infra/db.ts'
import { orgRoomConfiguration, orgSettings } from '../modules/admin/schema.ts'
import {
  roomInvites,
  roomMembers,
  roomPresentations,
  rooms,
  roomSettings
} from '../modules/rooms/schema.ts'
import { orgMembers } from '../modules/session/schema.ts'

const organizationId = process.argv[2]
const url = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL
if (!organizationId || !url) {
  console.error(
    'usage: DATABASE_MIGRATION_URL=... exportOrganization.ts <org_id>'
  )
  process.exit(2)
}

const db = connect(url, 1)

try {
  const document = await asSystem(db, async tx => {
    const users = await tx
      .select({
        email: orgMembers.email,
        name: orgMembers.name,
        role: orgMembers.role,
        uuid: orgMembers.userId
      })
      .from(orgMembers)
      .where(
        and(eq(orgMembers.orgId, organizationId), not(orgMembers.disabled))
      )
      .orderBy(asc(orgMembers.email))
    const organizationRooms = await tx
      .select()
      .from(rooms)
      .where(eq(rooms.orgId, organizationId))
      .orderBy(asc(rooms.createdAt))
    const exported = []
    for (const room of organizationRooms) {
      const settings = await tx
        .select({ name: roomSettings.name, value: roomSettings.value })
        .from(roomSettings)
        .where(eq(roomSettings.roomId, room.id))
      const shared = await union(
        tx
          .select({ email: roomMembers.email })
          .from(roomMembers)
          .where(eq(roomMembers.roomId, room.id)),
        tx
          .select({ email: roomInvites.email })
          .from(roomInvites)
          .where(eq(roomInvites.roomId, room.id))
      )
      const [presentation] = await tx
        .select()
        .from(roomPresentations)
        .where(eq(roomPresentations.roomId, room.id))
      exported.push({
        name: room.name,
        friendly_id: room.friendlyId,
        meeting_id: room.meetingId,
        owner_email: room.ownerEmail,
        owner_name: room.ownerName,
        last_session: room.lastSession,
        created_at: room.createdAt,
        settings: Object.fromEntries(
          settings.map(row => [row.name, row.value])
        ),
        shared_with: shared.map(row => row.email),
        presentation: presentation
          ? {
              filename: presentation.filename,
              content_type: presentation.contentType,
              base64: presentation.data.toString('base64')
            }
          : null
      })
    }
    const [settings] = await tx
      .select({ settings: orgSettings.settings })
      .from(orgSettings)
      .where(eq(orgSettings.orgId, organizationId))
    const configuration = await tx
      .select({
        name: orgRoomConfiguration.name,
        value: orgRoomConfiguration.value
      })
      .from(orgRoomConfiguration)
      .where(eq(orgRoomConfiguration.orgId, organizationId))
    return {
      format: 'twake-webinar-export',
      version: 1,
      organization: organizationId,
      exported_at: new Date().toISOString(),
      users,
      rooms: exported,
      site_settings: settings?.settings ?? {},
      room_configuration: Object.fromEntries(
        configuration.map(row => [row.name, row.value])
      )
    }
  })
  process.stdout.write(`${JSON.stringify(document, null, 2)}\n`)
} finally {
  await db.$client.end()
}
