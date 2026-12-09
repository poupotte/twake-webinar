import { randomUUID } from 'node:crypto'
import {
  roomSettingNames,
  visibilities,
  type OrganizationSettings,
  type Person,
  type Recording,
  type RoomConfiguration,
  type RoomSettingName,
  type RoomSettings
} from '@twake-webinar/api-contract'
import { and, asc, eq, getColumns, sql } from 'drizzle-orm'
import type { Tx } from './infra/db.ts'
import { DEFAULT_CONFIGURATION } from './domain/rooms.ts'
import type { OutgoingEvent } from './events/outbox.ts'
import { outbox } from './events/schema.ts'
import { orgRoomConfiguration, orgSettings } from './modules/admin/schema.ts'
import { recordings } from './modules/recordings/schema.ts'
import {
  roomInvites,
  roomMembers,
  rooms,
  roomSettings
} from './modules/rooms/schema.ts'
import {
  orgMembers,
  userSettings as userSettingsTable
} from './modules/session/schema.ts'

export type RoomRow = typeof rooms.$inferSelect

export interface LoadedRoom {
  row: RoomRow
  memberIds: string[]
  stored: Partial<RoomSettings>
}

export async function findRoom(
  tx: Tx,
  friendlyId: string
): Promise<LoadedRoom | null> {
  const [row] = await tx
    .select()
    .from(rooms)
    .where(eq(rooms.friendlyId, friendlyId))
  return row ? withDetails(tx, row) : null
}

export async function findRoomById(
  tx: Tx,
  id: string
): Promise<LoadedRoom | null> {
  const [row] = await tx.select().from(rooms).where(eq(rooms.id, id))
  return row ? withDetails(tx, row) : null
}

async function withDetails(tx: Tx, row: RoomRow): Promise<LoadedRoom> {
  const members = await tx
    .select({ userId: roomMembers.userId })
    .from(roomMembers)
    .where(eq(roomMembers.roomId, row.id))
  const settings = await tx
    .select({ name: roomSettings.name, value: roomSettings.value })
    .from(roomSettings)
    .where(eq(roomSettings.roomId, row.id))
  const stored: Partial<RoomSettings> = {}
  for (const { name, value } of settings) {
    if ((roomSettingNames as readonly string[]).includes(name)) {
      stored[name as RoomSettingName] = value
    }
  }
  return { row, memberIds: members.map(member => member.userId), stored }
}

export async function saveSettings(
  tx: Tx,
  room: RoomRow,
  settings: Partial<RoomSettings>
): Promise<void> {
  const values = Object.entries(settings).map(([name, value]) => ({
    roomId: room.id,
    orgId: room.orgId,
    name,
    value
  }))
  if (values.length === 0) return
  await tx
    .insert(roomSettings)
    .values(values)
    .onConflictDoUpdate({
      target: [roomSettings.roomId, roomSettings.name],
      set: { value: sql`excluded.value` }
    })
}

export const DEFAULT_ORGANIZATION_SETTINGS: OrganizationSettings = {
  maintenanceBanner: null,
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
  const [row] = await tx
    .select({ settings: orgSettings.settings, blocked: orgSettings.blocked })
    .from(orgSettings)
    .where(eq(orgSettings.orgId, organizationId))
  const settings = {
    ...DEFAULT_ORGANIZATION_SETTINGS,
    ...(row?.settings ?? {})
  }
  settings.allowedVisibilities = settings.allowedVisibilities.filter(value =>
    (visibilities as readonly string[]).includes(value)
  )
  return { ...settings, blocked: row?.blocked ?? false }
}

export async function roomConfiguration(
  tx: Tx,
  organizationId: string | null
): Promise<RoomConfiguration> {
  const configuration = { ...DEFAULT_CONFIGURATION }
  if (!organizationId) return configuration
  const rows = await tx
    .select({
      name: orgRoomConfiguration.name,
      value: orgRoomConfiguration.value
    })
    .from(orgRoomConfiguration)
    .where(eq(orgRoomConfiguration.orgId, organizationId))
  for (const { name, value } of rows) {
    if ((roomSettingNames as readonly string[]).includes(name)) {
      configuration[name] = value
    }
  }
  return configuration
}

export function membersOf(tx: Tx, roomId: string): Promise<Person[]> {
  return tx
    .select({
      userId: roomMembers.userId,
      email: roomMembers.email,
      name: roomMembers.name
    })
    .from(roomMembers)
    .where(eq(roomMembers.roomId, roomId))
    .orderBy(sql`lower(coalesce(${roomMembers.name}, ${roomMembers.email}))`)
}

export async function invitesOf(tx: Tx, roomId: string): Promise<string[]> {
  const rows = await tx
    .select({ email: roomInvites.email })
    .from(roomInvites)
    .where(eq(roomInvites.roomId, roomId))
    .orderBy(asc(roomInvites.email))
  return rows.map(row => row.email)
}

export async function findMemberByEmail(
  tx: Tx,
  organizationId: string,
  email: string
) {
  const [row] = await tx
    .select()
    .from(orgMembers)
    .where(
      and(
        eq(orgMembers.orgId, organizationId),
        eq(orgMembers.email, email.toLowerCase())
      )
    )
  return row ?? null
}

export async function userSettings(tx: Tx, email: string) {
  const [row] = await tx
    .select({
      language: userSettingsTable.language,
      timezone: userSettingsTable.timezone,
      theme: userSettingsTable.theme,
      avatar: userSettingsTable.avatar,
      name: userSettingsTable.name
    })
    .from(userSettingsTable)
    .where(eq(userSettingsTable.email, email.toLowerCase()))
  return row ?? null
}

/** A recording with the link and name of its room. */
export const selectRecordings = (tx: Tx) =>
  tx
    .select({
      ...getColumns(recordings),
      friendlyId: rooms.friendlyId,
      roomName: rooms.name
    })
    .from(recordings)
    .innerJoin(rooms, eq(rooms.id, recordings.roomId))

export type RecordingRow = Awaited<ReturnType<typeof selectRecordings>>[number]

export function recordingOf(row: RecordingRow): Recording {
  return {
    recordId: row.recordId,
    name: row.name,
    visibility: row.visibility,
    lengthMinutes: row.lengthMinutes,
    participants: row.participants,
    recordedAt: row.recordedAt.toISOString(),
    formats: row.formats,
    room: { friendlyId: row.friendlyId, name: row.roomName }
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
  const cloudEvent: OutgoingEvent = {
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
  await tx.insert(outbox).values({
    orgId: event.organizationId,
    event: cloudEvent
  })
}
