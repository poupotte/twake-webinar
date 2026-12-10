import type { App } from '@linagora/twake-sdk'
import { describe, expect, it } from 'vitest'

import {
  findPickApp,
  findUploadApp,
  pickerData,
  readPickedFile,
  readSavedFile
} from '@/adapters/platform/twakeDrive'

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

describe('findPickApp', () => {
  it('finds the app that picks files, not the one that only stores them', () => {
    const apps = [
      app('store', [{ action: 'UPLOAD', type: ['io.cozy.files'] }]),
      app('drive', [{ action: 'pick', type: ['io.cozy.files'] }])
    ]
    expect(findPickApp(apps)?.slug).toBe('drive')
  })
})

describe('pickerData', () => {
  it('offers one file to take, and no sharing link', () => {
    expect(
      pickerData({
        label: 'Use as presentation',
        accept: ['application/pdf'],
        maxFileSize: 10,
        theme: 'dark'
      })
    ).toEqual({
      multiple: false,
      sharingLink: null,
      downloadLink: {
        label: 'Use as presentation',
        accept: ['application/pdf'],
        maxFileSize: 10
      },
      theme: { type: 'dark' }
    })
  })
})

describe('readPickedFile', () => {
  const entry = {
    id: 'file-id',
    name: 'slides.pdf',
    size: 1234,
    mimeType: 'application/pdf',
    downloadLink: 'https://alice.example/files/downloads/secret/slides.pdf'
  }

  it('reads the first entry of the picker', () => {
    expect(readPickedFile([entry])).toEqual({
      name: 'slides.pdf',
      size: 1234,
      mimeType: 'application/pdf',
      downloadLink: entry.downloadLink
    })
  })

  it('refuses a link that is not https, or none', () => {
    expect(
      readPickedFile([{ ...entry, downloadLink: 'http://evil.example/x' }])
    ).toBe(null)
    expect(readPickedFile([{ ...entry, downloadLink: undefined }])).toBe(null)
    expect(readPickedFile([])).toBe(null)
  })
})
