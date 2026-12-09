import { describe, expect, it } from 'vitest'

import {
  hasMp4,
  recordingFileName,
  visibilityChoices,
  type Recording
} from '@/domain/recording'

const recording = (overrides: Partial<Recording> = {}): Recording => ({
  recordId: 'r1',
  name: 'Weekly',
  visibility: 'Published',
  lengthMinutes: 12,
  participants: 3,
  recordedAt: '2026-12-07T09:05:00.000Z',
  formats: [
    { type: 'presentation', url: 'https://bbb.test/playback' },
    { type: 'video', url: 'https://bbb.test/video.mp4' }
  ],
  room: { friendlyId: 'abc-def-ghi-jkl', name: 'Weekly' },
  ...overrides
})

describe('recordingFileName', () => {
  it('dates the name of the room and keeps what a file name may hold', () => {
    const at = new Date(2026, 11, 7, 9, 5).toISOString()
    expect(recordingFileName('Weekly: team/ops', at)).toBe(
      'Weekly team ops 2026-12-07 09.05.mp4'
    )
    expect(recordingFileName(' / ', at)).toBe('Recording 2026-12-07 09.05.mp4')
  })
})

describe('hasMp4', () => {
  it('is true for a published recording with its video format', () => {
    expect(hasMp4(recording())).toBe(true)
  })

  it('is false unpublished or without the video format', () => {
    expect(hasMp4(recording({ visibility: 'Unpublished' }))).toBe(false)
    expect(hasMp4(recording({ formats: [] }))).toBe(false)
  })
})

describe('visibilityChoices', () => {
  it('offers the allowed visibilities and keeps the current one', () => {
    expect(visibilityChoices(['Published'], 'Public')).toEqual([
      'Published',
      'Public'
    ])
    expect(visibilityChoices(['Published', 'Public'], 'Public')).toEqual([
      'Published',
      'Public'
    ])
  })
})
