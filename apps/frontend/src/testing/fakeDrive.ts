import { vi } from 'vitest'

import type {
  Drive,
  FileToSave,
  PickedFile,
  SavedFile
} from '@/application/drive'

/**
 * Drive on a Workplace that has `uploadApp` and `pickApp`, or none when
 * null. A save stores the file under its name, unless `save` says
 * otherwise. The picker is ready at once and gives `picked` (null: the
 * person cancels); a picked file downloads as `content`.
 */
export function fakeDrive({
  uploadApp = 'drive',
  pickApp = 'drive',
  picked = {
    name: 'slides.pdf',
    size: 4,
    mimeType: 'application/pdf',
    downloadLink:
      'https://drive.workplace.test/files/downloads/secret/slides.pdf'
  },
  content = '%PDF',
  save = file =>
    Promise.resolve<SavedFile | null>({
      id: 'file-1',
      name: file.name,
      dirId: 'io.cozy.apps/meetings'
    })
}: {
  uploadApp?: string | null
  pickApp?: string | null
  picked?: PickedFile | null
  content?: string
  save?: (file: FileToSave) => Promise<SavedFile | null>
} = {}): Drive & {
  saveUrl: ReturnType<typeof vi.fn<Drive['saveUrl']>>
  pick: ReturnType<typeof vi.fn<Drive['pick']>>
} {
  return {
    findUploadApp: vi.fn(() => Promise.resolve(uploadApp)),
    saveUrl: vi.fn<Drive['saveUrl']>(file => save(file)),
    fileUrl: vi.fn((appSlug: string, fileId: string) =>
      Promise.resolve<string | null>(
        `https://${appSlug}.workplace.test/#/file/${fileId}`
      )
    ),
    findPickApp: vi.fn(() => Promise.resolve(pickApp)),
    pick: vi.fn<Drive['pick']>((_options, _container, frame) => {
      frame.onReadyToUse()
      return { file: Promise.resolve(picked), stop: vi.fn() }
    }),
    download: vi.fn((file: PickedFile) =>
      Promise.resolve(
        new File([content], file.name, {
          type: file.mimeType ?? 'application/octet-stream'
        })
      )
    )
  }
}
