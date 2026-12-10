import type { App, Sdk } from '@linagora/twake-sdk'
import { Intents } from 'cozy-interapp'

import type {
  Drive,
  FileToSave,
  PickedFile,
  PickOptions,
  Picking,
  SavedFile
} from '@/application/drive'

/**
 * The folder of Drive for the files of meetings (twake-drive
 * `docs/upload-intent.md`: the stack creates it under Downloads).
 */
const MEETINGS_FOLDER_ID = 'io.cozy.apps/meetings'

/** Time Drive has to say it is ready: a cross-origin frame tells no load error */
const DRIVE_READY_TIMEOUT_MS = 20_000

/**
 * Time the upload may take once Drive is ready: it reports no progress. Past
 * it the outcome is unknown, the file may still land in Drive.
 */
const DRIVE_UPLOAD_TIMEOUT_MS = 300_000

/**
 * The installed app that handles `action` on `io.cozy.files`, with the
 * stack's rules: action in any case, exact type.
 */
function findFilesApp(apps: readonly App[], action: string): App | null {
  return (
    apps.find(app => {
      const intents: unknown = app.intents
      if (!Array.isArray(intents)) return false
      return intents.some((intent: unknown) => {
        if (typeof intent !== 'object' || intent === null) return false
        const { action: declared, type } = intent as {
          action?: unknown
          type?: unknown
        }
        return (
          typeof declared === 'string' &&
          declared.toUpperCase() === action &&
          Array.isArray(type) &&
          type.includes('io.cozy.files')
        )
      })
    }) ?? null
  )
}

/** The installed app that stores files from a URL (`UPLOAD io.cozy.files`) */
export const findUploadApp = (apps: readonly App[]): App | null =>
  findFilesApp(apps, 'UPLOAD')

/** The installed app that picks files (`PICK io.cozy.files`) */
export const findPickApp = (apps: readonly App[]): App | null =>
  findFilesApp(apps, 'PICK')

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
 */
async function saveUrlToDrive(
  sdk: Sdk,
  file: FileToSave,
  element: HTMLElement,
  frameTitle: string
): Promise<SavedFile | null> {
  const readyTimeout = DRIVE_READY_TIMEOUT_MS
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
    }, readyTimeout + DRIVE_UPLOAD_TIMEOUT_MS)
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

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

/** An https URL; http only on a local machine, as Twake Mail */
function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ||
      (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))
      ? url.href
      : null
  } catch {
    return null
  }
}

/**
 * The file the picker ends with (twake-drive `docs/file-picker-intent.md`:
 * an array of entries, a download link on each), when it has a safe link.
 */
export function readPickedFile(document: unknown): PickedFile | null {
  const entries: unknown[] = Array.isArray(document) ? document : [document]
  const entry = entries[0]
  if (typeof entry !== 'object' || entry === null) return null
  const record = entry as Record<string, unknown>
  const name = readString(record.name)
  const downloadLink = safeUrl(record.downloadLink)
  if (name === null || downloadLink === null) return null
  const size =
    typeof record.size === 'number' && record.size >= 0 ? record.size : null
  return { name, size, mimeType: readString(record.mimeType), downloadLink }
}

/**
 * The data of the picker: one file, taken with a temporary download link
 * only, as Twake Mail attaches one. No sharing link: `null` hides it, and a
 * double click then takes the file too.
 */
export const pickerData = (options: PickOptions): Record<string, unknown> => ({
  multiple: false,
  sharingLink: null,
  downloadLink: {
    label: options.label,
    accept: options.accept,
    maxFileSize: options.maxFileSize
  },
  theme: { type: options.theme }
})

function pickFromDrive(
  sdk: Sdk,
  options: PickOptions,
  container: HTMLElement,
  frame: { title: string; onReadyToUse: () => void }
): Picking {
  const started = new Intents({ client: sdk })
    .create('PICK', 'io.cozy.files', pickerData(options), ['GET'])
    .start(container, {
      title: frame.title,
      // The dialog keeps the focus, Escape working, until Drive is ready
      focus: false,
      onReadyToUse: frame.onReadyToUse
    })
  return {
    file: started.then(document => {
      if (document === null) return null
      const file = readPickedFile(document)
      if (file === null) throw new Error('Drive gave no file to download')
      return file
    }),
    stop: () => {
      started.stop()
    }
  }
}

/** The content of a picked file: its link carries its own secret */
async function downloadPicked(file: PickedFile): Promise<File> {
  const response = await fetch(file.downloadLink, { credentials: 'omit' })
  if (!response.ok)
    throw new Error(`Download failed: ${String(response.status)}`)
  return new File([await response.blob()], file.name, {
    type:
      file.mimeType ??
      response.headers.get('Content-Type') ??
      'application/octet-stream'
  })
}

/**
 * Drive on the person's Workplace, through the platform client: the UPLOAD
 * and PICK intents of `io.cozy.files` with cozy-interapp, as Twake Mail
 * saves and attaches files.
 */
export function twakeDrive(sdk: Sdk): Drive {
  return {
    // The client keeps the apps for the page, the bar asks for them too
    findUploadApp: async () =>
      findUploadApp(await sdk.getAllApps())?.slug ?? null,
    saveUrl: (file, container, frameTitle) =>
      saveUrlToDrive(sdk, file, container, frameTitle),
    fileUrl: (appSlug, fileId) =>
      sdk
        .getAppURL(appSlug, `#/file/${encodeURIComponent(fileId)}`)
        .catch(() => null),
    findPickApp: async () => findPickApp(await sdk.getAllApps())?.slug ?? null,
    pick: (options, container, frame) =>
      pickFromDrive(sdk, options, container, frame),
    download: downloadPicked
  }
}
