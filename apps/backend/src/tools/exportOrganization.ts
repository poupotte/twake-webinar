// Exports one organization for Greenlight 3, which tools/greenlight/import.rb
// reads inside Greenlight. Recordings stay in BBB: Greenlight finds them back
// with its server_recordings_sync task, by meeting id.
//
//   DATABASE_MIGRATION_URL=postgres://...  node src/tools/exportOrganization.ts <org_id> > export.json
import postgres from 'postgres'

const organizationId = process.argv[2]
const url = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL
if (!organizationId || !url) {
  console.error(
    'usage: DATABASE_MIGRATION_URL=... exportOrganization.ts <org_id>'
  )
  process.exit(2)
}

const sql = postgres(url, { max: 1, onnotice: () => undefined })

try {
  const document = await sql.begin(async tx => {
    await tx`select set_config('app.system', 'on', true)`
    const users = await tx<
      {
        email: string
        name: string | null
        role: string | null
        uuid: string
      }[]
    >`
      select email, name, role, user_id as uuid from org_members
      where org_id = ${organizationId} and not disabled order by email`
    const rooms = await tx<
      {
        id: string
        name: string
        friendly_id: string
        meeting_id: string
        owner_email: string
        owner_name: string | null
        last_session: Date | null
        created_at: Date
      }[]
    >`select id, name, friendly_id, meeting_id, owner_email, owner_name, last_session, created_at
      from rooms where org_id = ${organizationId} order by created_at`
    const exported = []
    for (const room of rooms) {
      const settings = await tx<{ name: string; value: string }[]>`
        select name, value from room_settings where room_id = ${room.id}`
      const shared = await tx<{ email: string }[]>`
        select email from room_members where room_id = ${room.id}
        union select email from room_invites where room_id = ${room.id}`
      const [presentation] = await tx<
        { filename: string; content_type: string; data: Buffer }[]
      >`
        select filename, content_type, data from room_presentations where room_id = ${room.id}`
      exported.push({
        name: room.name,
        friendly_id: room.friendly_id,
        meeting_id: room.meeting_id,
        owner_email: room.owner_email,
        owner_name: room.owner_name,
        last_session: room.last_session,
        created_at: room.created_at,
        settings: Object.fromEntries(
          settings.map(row => [row.name, row.value])
        ),
        shared_with: shared.map(row => row.email),
        presentation: presentation
          ? {
              filename: presentation.filename,
              content_type: presentation.content_type,
              base64: presentation.data.toString('base64')
            }
          : null
      })
    }
    const [settings] = await tx<{ settings: Record<string, unknown> }[]>`
      select settings from org_settings where org_id = ${organizationId}`
    const configuration = await tx<{ name: string; value: string }[]>`
      select name, value from org_room_configuration where org_id = ${organizationId}`
    return {
      format: 'twake-bbb-export',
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
  await sql.end()
}
