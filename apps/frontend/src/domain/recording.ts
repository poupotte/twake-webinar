// The five visibility states of Greenlight, stored in BBB: `publish`,
// `protect` and the metadata `gl-listed`.
export const VISIBILITIES = [
  'Published',
  'Unpublished',
  'Protected',
  'Public',
  'Public/Protected'
] as const

export type Visibility = (typeof VISIBILITIES)[number]

/** A playback of the recording: BBB's `presentation`, its mp4 `video`... */
export interface RecordingFormat {
  type: string
  url: string
}

export interface Recording {
  recordId: string
  name: string
  visibility: Visibility
  lengthMinutes: number
  participants: number
  recordedAt: string
  formats: RecordingFormat[]
  room: { friendlyId: string; name: string }
}

/** BBB serves the mp4 of its "video" format while the recording is published */
export const hasMp4 = (recording: Recording): boolean =>
  recording.visibility !== 'Unpublished' &&
  recording.formats.some(format => format.type === 'video')

/** The visibilities a select offers: the allowed ones, and the current one */
export const visibilityChoices = (
  allowed: readonly Visibility[],
  current: Visibility
): Visibility[] => [...new Set([...allowed, current])]

const pad = (value: number) => String(value).padStart(2, '0')

/**
 * `<name> <YYYY-MM-DD HH.mm>.mp4`, in local time: the recordings of a room
 * share its name. Without the characters a file name may not hold.
 */
export function recordingFileName(name: string, recordedAt: string): string {
  const date = new Date(recordedAt)
  const stamp = `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}.${pad(date.getMinutes())}`
  const base = Array.from(name, char =>
    char.charCodeAt(0) < 0x20 || '/\\:*?"<>|'.includes(char) ? ' ' : char
  )
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  return `${base || 'Recording'} ${stamp}.mp4`
}
