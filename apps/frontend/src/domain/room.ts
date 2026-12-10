/** Someone a room belongs to or is shared with */
export interface Person {
  /** Null for an address that has not signed in yet */
  userId: string | null
  email: string
  name: string | null
}

// The room settings of Greenlight 3.9, with the same names and meaning, so
// that a room moves between Greenlight and the app unchanged.
export const ROOM_SETTING_NAMES = [
  'record',
  'muteOnStart',
  'guestPolicy',
  'glAnyoneCanStart',
  'glAnyoneJoinAsModerator',
  'glRequireAuthentication',
  'glViewerAccessCode',
  'glModeratorAccessCode'
] as const

export type RoomSettingName = (typeof ROOM_SETTING_NAMES)[number]

export type RoomSettings = Record<RoomSettingName, string>

// How an organization configures each room setting, as Greenlight's
// rooms_configurations: forced on, forced off, left to the owner, or left to
// the owner and on by default.
export const CONFIGURATION_VALUES = [
  'true',
  'false',
  'optional',
  'default_enabled'
] as const

export type ConfigurationValue = (typeof CONFIGURATION_VALUES)[number]

export type RoomConfiguration = Record<RoomSettingName, ConfigurationValue>

/** What the person may do with a room: theirs, shared with them, or as admin */
export type RoomAccess = 'owner' | 'shared' | 'admin'

export interface Room {
  id: string
  /** The `xxx-xxx-xxx-xxx` of the join link */
  friendlyId: string
  name: string
  owner: Person
  access: RoomAccess
  online: boolean
  participants: number | null
  lastSession: string | null
  createdAt: string
  recordingsProcessing: number
  presentation: { filename: string } | null
}

export interface RoomDetails extends Room {
  settings: RoomSettings
  members: Person[]
  invites: string[]
}

/** The rooms of the person, or the ones shared with them */
export type RoomScope = 'mine' | 'shared'

export const isInScope = (room: Room, scope: RoomScope): boolean =>
  (room.access === 'shared') === (scope === 'shared')

/** The rooms whose name holds the search, in any case */
export function matchingRooms<T extends Room>(
  rooms: readonly T[],
  search: string
): T[] {
  const query = search.trim().toLowerCase()
  return rooms.filter(room => room.name.toLowerCase().includes(query))
}

const ACCESS_CODES: readonly RoomSettingName[] = [
  'glViewerAccessCode',
  'glModeratorAccessCode'
]

/** An access code is generated, not switched on or off */
export const isAccessCode = (name: RoomSettingName): boolean =>
  ACCESS_CODES.includes(name)

/** The guest policy is on when it asks the moderator, the others when 'true' */
export const isSettingOn = (name: RoomSettingName, value: string): boolean =>
  name === 'guestPolicy' ? value === 'ASK_MODERATOR' : value === 'true'

/** The value of a setting whose switch is turned on or off */
export function switchedSetting(name: RoomSettingName, on: boolean): string {
  if (name === 'guestPolicy') return on ? 'ASK_MODERATOR' : 'ALWAYS_ACCEPT'
  return String(on)
}

/** The organization forces the setting on: the owner cannot change it */
export const isForced = (
  name: RoomSettingName,
  configuration: RoomConfiguration | null
): boolean => configuration?.[name] === 'true'

/**
 * The organization forces the setting off, or does not let its members
 * record: the room does not show it.
 */
export const isHidden = (
  name: RoomSettingName,
  configuration: RoomConfiguration | null,
  canRecord: boolean
): boolean =>
  configuration?.[name] === 'false' || (name === 'record' && !canRecord)

/** Who the room is shared with: its members, then the invited addresses */
export const sharedWith = (room: RoomDetails): Person[] => [
  ...room.members,
  ...room.invites.map(email => ({ userId: null, name: null, email }))
]

/** Two letters for an avatar: of the name, else of the address */
export function initials(person: {
  name: string | null
  email: string
}): string {
  let source = person.email
  const name = person.name?.trim()
  if (name) source = name
  const parts = source.split(/[\s@.]+/).filter(Boolean)
  return parts
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('')
}

/** The files a room may open with: PDF, slides, images */
export const PRESENTATION_TYPES = [
  'application/pdf',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.presentation',
  'image/png',
  'image/jpeg'
] as const

/** The backend's default PRESENTATION_MAX_BYTES */
export const PRESENTATION_MAX_BYTES = 30 * 1024 * 1024
