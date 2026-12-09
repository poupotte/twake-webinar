import type { App, Sdk } from '@linagora/twake-sdk'
import { Intents } from 'cozy-interapp'

/**
 * The folder of Drive for the files of meetings (twake-drive
 * `docs/upload-intent.md`: the stack creates it under Downloads).
 */
export const MEETINGS_FOLDER_ID = 'io.cozy.apps/meetings'

/** Time Drive has to say it is ready: a cross-origin frame tells no load error */
export const DRIVE_READY_TIMEOUT_MS = 20_000

/**
 * Time the upload may take once Drive is ready: it reports no progress. Past
 * it the outcome is unknown, the file may still land in Drive.
 */
export const DRIVE_UPLOAD_TIMEOUT_MS = 300_000

/** A file Drive stored */
export interface SavedFile {
  id: string
  name: string
  dirId: string
}

/**
 * The installed app that stores files from a URL (`UPLOAD io.cozy.files` in
 * its manifest), with the stack's rules: action in any case, exact type.
 */
export function findUploadApp(apps: readonly App[]): App | null {
  return (
    apps.find(app => {
      const intents: unknown = app.intents
      if (!Array.isArray(intents)) return false
      return intents.some((intent: unknown) => {
        if (typeof intent !== 'object' || intent === null) return false
        const { action, type } = intent as { action?: unknown; type?: unknown }
        return (
          typeof action === 'string' &&
          action.toUpperCase() === 'UPLOAD' &&
          Array.isArray(type) &&
          type.includes('io.cozy.files')
        )
      })
    }) ?? null
  )
}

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

function readString(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * The `io.cozy.files` document the UPLOAD intent ends with, when it holds
 * `size` bytes. Another size is no saved file: a stack without `SourceURL`
 * stores an empty file.
 */
export function readSavedFile(
  document: unknown,
  size: number
): SavedFile | null {
  if (typeof document !== 'object' || document === null) return null
  const record = document as Record<string, unknown>
  const id = readString(record._id) ?? readString(record.id)
  const name = readString(record.name)
  const dirId = readString(record.dir_id)
  const stored =
    typeof record.size === 'string' ? Number(record.size) : record.size
  if (id === null || name === null || dirId === null) return null
  return stored === size ? { id, name, dirId } : null
}

/**
 * One file into the meetings folder of Drive, through its UPLOAD intent
 * from a URL: the stack downloads it, the browser never sees its bytes.
 * The frame of the intent has no interface and goes in `element`, hidden.
 * Resolves with what Drive stored, null when it took too long or stored
 * something else; rejects when Drive answers an error.
 */
export async function saveUrlToDrive(
  sdk: Sdk,
  file: { url: string; name: string; size: number },
  element: HTMLElement,
  frameTitle: string,
  {
    readyTimeout = DRIVE_READY_TIMEOUT_MS,
    uploadTimeout = DRIVE_UPLOAD_TIMEOUT_MS
  }: { readyTimeout?: number; uploadTimeout?: number } = {}
): Promise<SavedFile | null> {
  const started = new Intents({ client: sdk })
    .create('UPLOAD', 'io.cozy.files', {
      url: file.url,
      folderId: MEETINGS_FOLDER_ID,
      name: file.name
    })
    .start(element, { title: frameTitle, focus: false, readyTimeout })
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>(resolve => {
    timer = setTimeout(() => {
      resolve(null)
    }, readyTimeout + uploadTimeout)
  })
  try {
    const document = await Promise.race([started, late])
    return readSavedFile(document, file.size)
  } finally {
    clearTimeout(timer)
    // A stopped intent never settles; stopping a settled one is harmless
    started.stop()
  }
}
