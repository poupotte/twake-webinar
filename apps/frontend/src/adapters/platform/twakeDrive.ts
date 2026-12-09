import type { App, Sdk } from '@linagora/twake-sdk'
import { Intents } from 'cozy-interapp'

import type { Drive, FileToSave, SavedFile } from '@/application/drive'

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

/**
 * Drive on the person's Workplace, through the platform client: the UPLOAD
 * intent of `io.cozy.files` with cozy-interapp, as Twake Mail saves its
 * attachments.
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
        .catch(() => null)
  }
}
