import de from '@/locales/de.json'
import en from '@/locales/en.json'
import es from '@/locales/es.json'
import fr from '@/locales/fr.json'
import it from '@/locales/it.json'
import ru from '@/locales/ru.json'
import vi from '@/locales/vi.json'

export const DICTIONARIES = { en, fr, de, es, it, ru, vi } as const

export type Lang = keyof typeof DICTIONARIES

export const isLang = (value: string): value is Lang => value in DICTIONARIES

/** The language of the person's settings, else of the browser, else English */
export function pickLang(
  preferred: string | null | undefined,
  browser: readonly string[] = navigator.languages
): Lang {
  for (const candidate of [preferred, ...browser]) {
    const base = candidate?.slice(0, 2).toLowerCase()
    if (base && isLang(base)) return base
  }
  return 'en'
}
