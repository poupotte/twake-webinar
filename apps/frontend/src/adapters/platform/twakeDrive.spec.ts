import type { App } from '@linagora/twake-sdk'
import { describe, expect, it } from 'vitest'

import { findUploadApp, readSavedFile } from '@/adapters/platform/twakeDrive'

const app = (slug: string, intents?: unknown): App => ({
  id: slug,
  slug,
  name: slug,
  state: 'ready',
  links: {},
  intents
})

describe('findUploadApp', () => {
  it('finds the app whose manifest stores files from a URL, as the stack matches', () => {
    const drive = app('drive', [
      { action: 'PICK', type: ['io.cozy.files'], href: '/intents' },
      { action: 'upload', type: ['io.cozy.files'], href: '/intents' }
    ])
    expect(
      findUploadApp([
        app('mail'),
        app('photos', [{ action: 'UPLOAD', type: ['image/*'] }]),
        drive
      ])
    ).toBe(drive)
  })

  it('is null without such an app', () => {
    expect(findUploadApp([app('mail'), app('notes', 'not a list')])).toBe(null)
  })
})

describe('readSavedFile', () => {
  const document = { _id: 'f1', name: 'Weekly.mp4', dir_id: 'd1', size: '42' }

  it('reads the stored file when it has the size of the mp4', () => {
    expect(readSavedFile(document, 42)).toEqual({
      id: 'f1',
      name: 'Weekly.mp4',
      dirId: 'd1'
    })
  })

  it('refuses an empty file or no document', () => {
    expect(readSavedFile({ ...document, size: '0' }, 42)).toBe(null)
    expect(readSavedFile(null, 42)).toBe(null)
  })
})
