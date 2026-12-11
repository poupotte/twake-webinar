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

/** The presentation of a room, as its page shows it */
export interface PresentationFile {
  filename: string
  bytes: number
  uploadedAt: string
}

export interface RoomDetails extends Room {
  presentation: PresentationFile | null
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

/** What the list of rooms sorts by */
export type RoomSortKey = 'name' | 'lastSession'

/** The date a room sorts by: its last session, else its creation */
export const roomDate = (room: Room): string =>
  room.lastSession ?? room.createdAt

/**
 * The rooms in progress first, then the others; each sorted by name, in the
 * order of the language, or by date: that of their last session, else of
 * their creation for a room never started.
 */
export function sortedRooms<T extends Room>(
  rooms: readonly T[],
  sort: { by: RoomSortKey; direction: 'asc' | 'desc' },
  lang: string
): T[] {
  const sign = sort.direction === 'asc' ? 1 : -1
  const byName = new Intl.Collator(lang, { sensitivity: 'base' })
  return [...rooms].sort(
    (a, b) =>
      Number(b.online) - Number(a.online) ||
      (sort.by === 'name'
        ? sign * byName.compare(a.name, b.name)
        : sign * (Date.parse(roomDate(a)) - Date.parse(roomDate(b))) ||
          byName.compare(a.name, b.name))
  )
}

/** How the browser can show a presentation as it is, if it can */
export type PresentationPreview = 'pdf' | 'image'

/**
 * Only these types are shown in the page: the type comes from the uploader,
 * and anything else (HTML, SVG) could run in the app's origin.
 */
export function presentationPreview(type: string): PresentationPreview | null {
  if (type === 'application/pdf') return 'pdf'
  if (type === 'image/png' || type === 'image/jpeg') return 'image'
  return null
}
