import { describe, expect, it } from 'vitest'

import { formatShortDate } from '@/ui/i18n/useI18n'

describe('formatShortDate', () => {
  const now = new Date(2026, 11, 10, 18, 0)

  it('gives the time of a date of today', () => {
    expect(
      formatShortDate(new Date(2026, 11, 10, 9, 5).toISOString(), 'en', now)
    ).toBe('9:05 AM')
  })

  it('gives the day and month of a date of this year', () => {
    expect(
      formatShortDate(new Date(2026, 11, 8, 9, 5).toISOString(), 'en', now)
    ).toBe('Dec 8')
  })

  it('gives the full date of an earlier year', () => {
    expect(
      formatShortDate(new Date(2025, 11, 8, 9, 5).toISOString(), 'en', now)
    ).toBe('Dec 8, 2025')
  })
})
