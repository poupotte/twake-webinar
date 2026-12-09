import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

interface Tree {
  [key: string]: string | Tree
}

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>(
    (all, [key, value]) => {
      if (typeof value === 'string') all[`${prefix}${key}`] = value
      else Object.assign(all, flatten(value, `${prefix}${key}.`))
      return all
    },
    {}
  )
}

// Vitest runs in the frontend workspace
const dir = resolve('src/locales')
const load = (lang: string) =>
  flatten(JSON.parse(readFileSync(join(dir, `${lang}.json`), 'utf8')) as Tree)
const languages = readdirSync(dir)
  .filter(file => file.endsWith('.json'))
  .map(file => file.replace('.json', ''))
const placeholders = (value: string) =>
  [...new Set(value.match(/%\{\w+\}/g) ?? [])].sort()
// Plural forms polyglot expects per language
const FORMS: Record<string, number> = {
  en: 2,
  fr: 2,
  de: 2,
  es: 2,
  it: 2,
  ru: 3,
  vi: 1
}

describe('locales', () => {
  const en = load('en')

  it('has the seven languages', () => {
    expect(languages.sort()).toEqual(['de', 'en', 'es', 'fr', 'it', 'ru', 'vi'])
  })

  for (const lang of languages) {
    it(`${lang} has the keys, placeholders and plural forms of en`, () => {
      const strings = load(lang)
      expect(Object.keys(strings).sort()).toEqual(Object.keys(en).sort())
      for (const [key, value] of Object.entries(strings)) {
        expect(placeholders(value), `${lang} ${key}`).toEqual(
          placeholders(en[key] ?? '')
        )
        // Each language has its own number of plural forms.
        const forms = en[key]?.includes('%{smart_count}')
          ? value.split(' |||| ').length
          : FORMS[lang]
        expect(forms, `${lang} ${key}`).toBe(FORMS[lang])
      }
    })
  }
})
