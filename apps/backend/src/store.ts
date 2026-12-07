import { randomUUID } from 'node:crypto'
import {
  roomSettingNames,
  visibilities,
  type Branding,
  type ConfigurationValue,
  type OrganizationRole,
  type OrganizationSettings,
  type Person,
  type Recording,
  type RoomConfiguration,
  type RoomSettingName,
  type RoomSettings,
  type Visibility
} from '@twake-bbb/api-contract'
import type { Tx } from './infra/db.ts'
import { DEFAULT_CONFIGURATION } from './domain/rooms.ts'

export interface RoomRow {
  id: string
  org_id: string | null
  owner_id: string
  owner_email: string
  owner_name: string | null
  name: string
  friendly_id: string
  meeting_id: string
  last_session: Date | null
  online: boolean
  create_time: string | null
  recordings_processing: number
  created_at: Date
}

export interface LoadedRoom {
  row: RoomRow
  memberIds: string[]
  stored: Partial<RoomSettings>
}

export async function findRoom(
  tx: Tx,
  friendlyId: string
): Promise<LoadedRoom | null> {
  const [row] = await tx<RoomRow[]>`
    select * from rooms where friendly_id = ${friendlyId}`
  if (!row) return null
  return withDetails(tx, row)
}

export async function findRoomById(
  tx: Tx,
  id: string
): Promise<LoadedRoom | null> {
  const [row] = await tx<RoomRow[]>`select * from rooms where id = ${id}`
  return row ? withDetails(tx, row) : null
}

async function withDetails(tx: Tx, row: RoomRow): Promise<LoadedRoom> {
  const members = await tx<{ user_id: string }[]>`
    select user_id from room_members where room_id = ${row.id}`
  const settings = await tx<{ name: RoomSettingName; value: string }[]>`
    select name, value from room_settings where room_id = ${row.id}`
  const stored: Partial<RoomSettings> = {}
  for (const { name, value } of settings) {
    if ((roomSettingNames as readonly string[]).includes(name)) {
      stored[name] = value
    }
  }
  return { row, memberIds: members.map(member => member.user_id), stored }
}

export async function saveSettings(
  tx: Tx,
  room: RoomRow,
  settings: Partial<RoomSettings>
): Promise<void> {
  for (const [name, value] of Object.entries(settings)) {
    await tx`
      insert into room_settings (room_id, org_id, name, value)
      values (${room.id}, ${room.org_id}, ${name}, ${value})
      on conflict (room_id, name) do update set value = excluded.value`
  }
}

export const DEFAULT_ORGANIZATION_SETTINGS: OrganizationSettings = {
  primaryColor: null,
  logoUrl: null,
  maintenanceBanner: null,
  helpUrl: null,
  termsUrl: null,
  privacyUrl: null,
  shareRooms: true,
  presentationUpload: true,
  defaultVisibility: 'Published',
  roomLimit: null,
  canRecord: true,
  // Playback that needs a login comes later: the protected states are off.
  allowedVisibilities: ['Published', 'Unpublished', 'Public']
}

export async function organizationSettings(
  tx: Tx,
  organizationId: string
): Promise<OrganizationSettings & { blocked: boolean }> {
  const [row] = await tx<{ settings: Partial<OrganizationSettings>; blocked: boolean }[]>`
    select settings, blocked from org_settings where org_id = ${organizationId}`
  const settings = { ...DEFAULT_ORGANIZATION_SETTINGS, ...(row?.settings ?? {}) }
  settings.allowedVisibilities = settings.allowedVisibilities.filter(value =>
    (visibilities as readonly string[]).includes(value)
  )
  return { ...settings, blocked: row?.blocked ?? false }
}

export function brandingOf(settings: OrganizationSettings): Branding {
  return {
    primaryColor: settings.primaryColor,
    logoUrl: settings.logoUrl,
    maintenanceBanner: settings.maintenanceBanner,
    helpUrl: settings.helpUrl,
    termsUrl: settings.termsUrl,
    privacyUrl: settings.privacyUrl
  }
}

export async function roomConfiguration(
  tx: Tx,
  organizationId: string | null
): Promise<RoomConfiguration> {
  const configuration = { ...DEFAULT_CONFIGURATION }
  if (!organizationId) return configuration
  const rows = await tx<{ name: RoomSettingName; value: ConfigurationValue }[]>`
    select name, value from org_room_configuration where org_id = ${organizationId}`
  for (const { name, value } of rows) {
    if ((roomSettingNames as readonly string[]).includes(name)) {
      configuration[name] = value
    }
  }
  return configuration
}

export async function membersOf(tx: Tx, roomId: string): Promise<Person[]> {
  const rows = await tx<{ user_id: string; email: string; name: string | null }[]>`
    select user_id, email, name from room_members where room_id = ${roomId}
    order by lower(coalesce(name, email))`
  return rows.map(row => ({
    userId: row.user_id,
    email: row.email,
    name: row.name
  }))
}

export async function invitesOf(tx: Tx, roomId: string): Promise<string[]> {
  const rows = await tx<{ email: string }[]>`
    select email from room_invites where room_id = ${roomId} order by email`
  return rows.map(row => row.email)
}

export interface MemberRow {
  user_id: string
  email: string
  name: string | null
  role: OrganizationRole | null
  disabled: boolean
  role_from_event: boolean
}

export async function findMemberByEmail(
  tx: Tx,
  organizationId: string,
  email: string
): Promise<MemberRow | null> {
  const [row] = await tx<MemberRow[]>`
    select * from org_members
    where org_id = ${organizationId} and email = ${email.toLowerCase()}`
  return row ?? null
}

export async function userSettings(tx: Tx, email: string) {
  const [row] = await tx<
    {
      language: string | null
      timezone: string | null
      theme: string | null
      avatar: string | null
      name: string | null
    }[]
  >`select language, timezone, theme, avatar, name from user_settings
    where email = ${email.toLowerCase()}`
  return row ?? null
}

export interface RecordingRow {
  record_id: string
  room_id: string
  org_id: string | null
  name: string
  visibility: Visibility
  length_minutes: number
  participants: number
  recorded_at: Date
  formats: { type: string; url: string }[]
  friendly_id: string
  room_name: string
}

export function recordingOf(row: RecordingRow): Recording {
  return {
    recordId: row.record_id,
    name: row.name,
    visibility: row.visibility,
    lengthMinutes: row.length_minutes,
    participants: row.participants,
    recordedAt: row.recorded_at.toISOString(),
    formats: row.formats,
    room: { friendlyId: row.friendly_id, name: row.room_name }
  }
}

/** Queues a CloudEvent, sent on `activity` once the transaction commits. */
export async function emit(
  tx: Tx,
  event: {
    type: string
    organizationId: string | null
    actorId?: string | null
    subject?: string
    data: Record<string, unknown>
  }
): Promise<void> {
  const cloudEvent = {
    specversion: '1.0',
    id: randomUUID(),
    source: 'twake://bbb',
    type: event.type,
    time: new Date().toISOString(),
    ...(event.subject ? { subject: event.subject } : {}),
    ...(event.organizationId ? { twakeorg: event.organizationId } : {}),
    ...(event.actorId ? { twakeactorid: event.actorId } : {}),
    data: event.data
  }
  await tx`insert into outbox (org_id, event)
    values (${event.organizationId}, ${tx.json(JSON.parse(JSON.stringify(cloudEvent)))})`
}
