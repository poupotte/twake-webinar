// Imports the rooms of a Greenlight 3 database, which it only reads.
//
//   GREENLIGHT_DATABASE_URL=postgres://...  DATABASE_MIGRATION_URL=postgres://...
//   node src/tools/importGreenlight.ts [--storage <dir>] [--organization <org_id>] [--dry-run]
//
// Each room waits in imported_rooms until its owner signs in: the SSO tells
// their organization then, and the room becomes theirs with the same link and
// the same meeting, so BBB gives its recordings back. Shared users become
// invites. --storage is the Active Storage folder of Greenlight (the disk
// service), for the presentations. --organization also imports the site
// settings and the room configuration into that organization.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { sql } from 'drizzle-orm'
import postgres from 'postgres'
import {
  roomSettingNames,
  configurationValues,
  type ConfigurationValue,
  type RoomSettingName
} from '@twake-webinar/api-contract'
import { asSystem, connect } from '../infra/db.ts'
import { orgRoomConfiguration, orgSettings } from '../modules/admin/schema.ts'
import { importedRooms } from '../modules/rooms/schema.ts'

const { values: options } = parseArgs({
  options: {
    storage: { type: 'string' },
    organization: { type: 'string' },
    'dry-run': { type: 'boolean', default: false }
  }
})

const greenlightUrl = process.env.GREENLIGHT_DATABASE_URL
const targetUrl = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL
if (!greenlightUrl || !targetUrl) {
  console.error(
    'GREENLIGHT_DATABASE_URL and DATABASE_MIGRATION_URL are required'
  )
  process.exit(2)
}

const greenlight = postgres(greenlightUrl, {
  max: 1,
  onnotice: () => undefined
})
const target = connect(targetUrl, 1)

interface GreenlightRoom {
  id: string
  name: string
  friendly_id: string
  meeting_id: string
  last_session: Date | null
  created_at: Date | null
  owner_email: string
  owner_subject: string | null
}

const known = new Set<string>(roomSettingNames)

async function presentationOf(roomId: string) {
  if (!options.storage) return null
  const [blob] = await greenlight<
    { key: string; filename: string; content_type: string | null }[]
  >`
    select b.key, b.filename, b.content_type
    from active_storage_attachments a
    join active_storage_blobs b on b.id = a.blob_id
    where a.record_type = 'Room' and a.name = 'presentation' and a.record_id = ${roomId}
    limit 1`
  if (!blob) return null
  // The disk service of Active Storage: ab/cd/abcd...
  const path = join(
    options.storage,
    blob.key.slice(0, 2),
    blob.key.slice(2, 4),
    blob.key
  )
  try {
    return {
      filename: blob.filename,
      contentType: blob.content_type ?? 'application/octet-stream',
      data: await readFile(path)
    }
  } catch {
    console.warn(`presentation of ${roomId} not found at ${path}: skipped`)
    return null
  }
}

async function importRooms() {
  const rooms = await greenlight<GreenlightRoom[]>`
    select r.id, r.name, r.friendly_id, r.meeting_id, r.last_session,
           r.created_at, lower(u.email) as owner_email,
           u.external_id as owner_subject
    from rooms r join users u on u.id = r.user_id
    order by r.created_at`
  let imported = 0
  for (const room of rooms) {
    const options_ = await greenlight<{ name: string; value: string }[]>`
      select o.name, rmo.value
      from room_meeting_options rmo
      join meeting_options o on o.id = rmo.meeting_option_id
      where rmo.room_id = ${room.id}`
    const settings = Object.fromEntries(
      options_
        .filter(option => known.has(option.name))
        .map(option => [option.name, option.value])
    )
    const shared = await greenlight<{ email: string }[]>`
      select lower(u.email) as email
      from shared_accesses s join users u on u.id = s.user_id
      where s.room_id = ${room.id}`
    const presentation = await presentationOf(room.id)
    if (options['dry-run']) {
      console.log(
        `${room.friendly_id} ${room.name} (${room.owner_email}), shared with ${String(shared.length)}`
      )
      continue
    }
    const [row] = await target
      .insert(importedRooms)
      .values({
        friendlyId: room.friendly_id,
        meetingId: room.meeting_id,
        ownerEmail: room.owner_email,
        ownerSubject: room.owner_subject,
        name: room.name,
        lastSession: room.last_session,
        createdAt: room.created_at,
        settings,
        sharedEmails: shared.map(user => user.email),
        presentationFilename: presentation?.filename ?? null,
        presentationContentType: presentation?.contentType ?? null,
        presentation: presentation?.data ?? null
      })
      .onConflictDoNothing({ target: importedRooms.friendlyId })
      .returning({ friendlyId: importedRooms.friendlyId })
    if (row) imported += 1
  }
  return { found: rooms.length, imported }
}

const truthy = (value: string | undefined) => value === 'true'

async function importSite(organizationId: string) {
  const site = Object.fromEntries(
    (
      await greenlight<{ name: string; value: string }[]>`
        select s.name, ss.value from site_settings ss join settings s on s.id = ss.setting_id`
    ).map(row => [row.name, row.value])
  )
  const settings: Record<string, unknown> = {}
  if (site.Maintenance) settings.maintenanceBanner = site.Maintenance
  if (site.ShareRooms !== undefined)
    settings.shareRooms = truthy(site.ShareRooms)
  if (site.PreuploadPresentation !== undefined) {
    settings.presentationUpload = truthy(site.PreuploadPresentation)
  }
  if (site.DefaultRecordingVisibility)
    settings.defaultVisibility = site.DefaultRecordingVisibility
  const configuration = await greenlight<{ name: string; value: string }[]>`
    select o.name, c.value from rooms_configurations c
    join meeting_options o on o.id = c.meeting_option_id`
  const valid = configuration.filter(
    (row): row is { name: RoomSettingName; value: ConfigurationValue } =>
      known.has(row.name) &&
      (configurationValues as readonly string[]).includes(row.value)
  )
  if (options['dry-run']) {
    console.log('site settings', settings, 'room configuration', valid)
    return
  }
  await asSystem(target, async tx => {
    await tx
      .insert(orgSettings)
      .values({ orgId: organizationId, settings })
      .onConflictDoUpdate({
        target: orgSettings.orgId,
        set: {
          settings: sql`${orgSettings.settings} || excluded.settings`,
          updatedAt: sql`now()`
        }
      })
    for (const row of valid) {
      await tx
        .insert(orgRoomConfiguration)
        .values({ orgId: organizationId, name: row.name, value: row.value })
        .onConflictDoUpdate({
          target: [orgRoomConfiguration.orgId, orgRoomConfiguration.name],
          set: { value: sql`excluded.value` }
        })
    }
  })
  console.log(
    `site settings and ${String(valid.length)} room configuration values imported into ${organizationId}`
  )
}

try {
  // The owner of the schema writes here: imported_rooms takes no tenant
  await target.execute(sql`select set_config('app.system', 'on', false)`)
  const { found, imported } = await importRooms()
  console.log(
    options['dry-run']
      ? `${String(found)} rooms found (dry run: nothing written)`
      : `${String(found)} rooms found, ${String(imported)} imported (the others were imported before)`
  )
  if (options.organization) await importSite(options.organization)
} finally {
  await greenlight.end()
  await target.$client.end()
}
