import { useI18n as useTwakeI18n } from 'twake-i18n'

export function useT(): (
  key: string,
  options?: Record<string, unknown>
) => string {
  return useTwakeI18n().t
}

export function useLang(): string {
  return useTwakeI18n().lang
}

export function formatDate(value: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value))
}

/**
 * A date as Twake Mail shows it in its lists: the time for today, the day
 * and month for this year, the full date otherwise. `formatDate` gives the
 * full one, for a tooltip.
 */
export function formatShortDate(
  value: string,
  lang: string,
  now: Date = new Date()
): string {
  const date = new Date(value)
  const sameYear = date.getFullYear() === now.getFullYear()
  const today = sameYear && date.toDateString() === now.toDateString()
  return new Intl.DateTimeFormat(
    lang,
    today
      ? { timeStyle: 'short' }
      : sameYear
        ? { day: 'numeric', month: 'short' }
        : { dateStyle: 'medium' }
  ).format(date)
}

/** A file size in kB or MB, as file managers show it */
export function formatFileSize(bytes: number, lang: string): string {
  const mega = bytes >= 1_000_000
  return new Intl.NumberFormat(lang, {
    style: 'unit',
    unit: mega ? 'megabyte' : 'kilobyte',
    unitDisplay: 'short',
    maximumFractionDigits: mega ? 1 : 0
  }).format(Math.max(bytes / (mega ? 1_000_000 : 1_000), mega ? 0 : 1))
}
