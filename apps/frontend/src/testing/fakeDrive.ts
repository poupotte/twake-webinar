import { vi } from 'vitest'

import type { Drive, FileToSave, SavedFile } from '@/application/drive'

/**
 * Drive on a Workplace that has `uploadApp`, or none when null. A save
 * stores the file under its name, unless `save` says otherwise.
 */
export function fakeDrive({
  uploadApp = 'drive',
  save = file =>
    Promise.resolve<SavedFile | null>({
      id: 'file-1',
      name: file.name,
      dirId: 'io.cozy.apps/meetings'
    })
}: {
  uploadApp?: string | null
  save?: (file: FileToSave) => Promise<SavedFile | null>
} = {}): Drive & { saveUrl: ReturnType<typeof vi.fn<Drive['saveUrl']>> } {
  return {
    findUploadApp: vi.fn(() => Promise.resolve(uploadApp)),
    saveUrl: vi.fn<Drive['saveUrl']>(file => save(file)),
    fileUrl: vi.fn((appSlug: string, fileId: string) =>
      Promise.resolve<string | null>(
        `https://${appSlug}.workplace.test/#/file/${fileId}`
      )
    )
  }
}
