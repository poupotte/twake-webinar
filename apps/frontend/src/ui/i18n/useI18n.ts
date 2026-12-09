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
