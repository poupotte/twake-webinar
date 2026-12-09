import { randomInt } from 'node:crypto'
import {
  booleanSettings,
  roomSettingNames,
  type ConfigurationValue,
  type RoomConfiguration,
  type RoomSettingName,
  type RoomSettings,
  type Visibility
} from '@twake-webinar/api-contract'

const LOWER_ALNUM = 'abcdefghijklmnopqrstuvwxyz0123456789'

function randomString(length: number, alphabet = LOWER_ALNUM): string {
  let out = ''
  for (let i = 0; i < length; i++)
    out += alphabet.charAt(randomInt(alphabet.length))
  return out
}

/** The link of a room, as Greenlight makes it: `xxx-xxx-xxx-xxx`. */
export const newFriendlyId = (): string =>
  [0, 1, 2, 3].map(() => randomString(3)).join('-')

/** The id of the meeting in BBB, as Greenlight makes it: 40 characters. */
export const newMeetingId = (): string => randomString(40)

export const newAccessCode = (): string => randomString(6)

export const FRIENDLY_ID = /^[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/

export const DEFAULT_SETTINGS: RoomSettings = {
  record: 'false',
  muteOnStart: 'false',
  guestPolicy: 'ALWAYS_ACCEPT',
  glAnyoneCanStart: 'false',
  glAnyoneJoinAsModerator: 'false',
  glRequireAuthentication: 'false',
  glViewerAccessCode: '',
  glModeratorAccessCode: ''
}

export const DEFAULT_CONFIGURATION: RoomConfiguration = {
  record: 'optional',
  muteOnStart: 'optional',
  guestPolicy: 'optional',
  glAnyoneCanStart: 'optional',
  glAnyoneJoinAsModerator: 'optional',
  glRequireAuthentication: 'optional',
  glViewerAccessCode: 'optional',
  glModeratorAccessCode: 'optional'
}

const isAccessCode = (name: RoomSettingName) =>
  name === 'glViewerAccessCode' || name === 'glModeratorAccessCode'

function enabledValue(name: RoomSettingName, current: string): string {
  if (name === 'guestPolicy') return 'ASK_MODERATOR'
  if (isAccessCode(name)) return current || newAccessCode()
  return 'true'
}

function disabledValue(name: RoomSettingName): string {
  if (name === 'guestPolicy') return 'ALWAYS_ACCEPT'
  if (isAccessCode(name)) return ''
  return 'false'
}

/** The settings a new room starts with, under the organization's choice. */
export function initialSettings(
  configuration: RoomConfiguration
): RoomSettings {
  const settings = { ...DEFAULT_SETTINGS }
  for (const name of roomSettingNames) {
    const config = configuration[name]
    if (config === 'true' || config === 'default_enabled') {
      settings[name] = enabledValue(name, '')
    }
  }
  return settings
}

/** The value BBB and the join rules use: a forced setting wins. */
export function effectiveSettings(
  stored: Partial<RoomSettings>,
  configuration: RoomConfiguration
): RoomSettings {
  const settings = { ...DEFAULT_SETTINGS, ...stored }
  for (const name of roomSettingNames) {
    const config: ConfigurationValue = configuration[name]
    if (config === 'true') settings[name] = enabledValue(name, settings[name])
    if (config === 'false') settings[name] = disabledValue(name)
  }
  return settings
}

/** Whether the owner may change the setting, and the value is valid. */
export function checkSetting(
  name: RoomSettingName,
  value: string,
  configuration: RoomConfiguration
): 'ok' | 'forced' | 'invalid' {
  const config = configuration[name]
  if (config === 'true' || config === 'false') return 'forced'
  if (name === 'guestPolicy') {
    return value === 'ALWAYS_ACCEPT' || value === 'ASK_MODERATOR'
      ? 'ok'
      : 'invalid'
  }
  if (isAccessCode(name)) {
    return value === '' || /^[a-z0-9]{6}$/.test(value) ? 'ok' : 'invalid'
  }
  if ((booleanSettings as readonly string[]).includes(name)) {
    return value === 'true' || value === 'false' ? 'ok' : 'invalid'
  }
  return 'invalid'
}

/** The state of a recording in BBB, for each of Greenlight's visibilities. */
export function bbbStateOf(visibility: Visibility): {
  publish: boolean
  protect: boolean
  listed: boolean
} {
  switch (visibility) {
    case 'Published':
      return { publish: true, protect: false, listed: false }
    case 'Unpublished':
      return { publish: false, protect: false, listed: false }
    case 'Protected':
      return { publish: true, protect: true, listed: false }
    case 'Public':
      return { publish: true, protect: false, listed: true }
    case 'Public/Protected':
      return { publish: true, protect: true, listed: true }
  }
}

export function visibilityOf(state: {
  published: boolean
  protected: boolean
  listed: boolean
}): Visibility {
  if (!state.published) return 'Unpublished'
  if (state.listed) return state.protected ? 'Public/Protected' : 'Public'
  return state.protected ? 'Protected' : 'Published'
}

export const isPublicVisibility = (visibility: Visibility) =>
  visibility === 'Public' || visibility === 'Public/Protected'

/**
 * The mp4 BBB publishes for a recording in its "video" format (`video.yml`:
 * `video-0.m4v` in the playback folder), null without that format.
 */
export function videoFileUrl(
  formats: { type: string; url: string }[]
): string | null {
  const video = formats.find(format => format.type === 'video')
  if (!video) return null
  return new URL(
    'video-0.m4v',
    video.url.endsWith('/') ? video.url : `${video.url}/`
  ).href
}
