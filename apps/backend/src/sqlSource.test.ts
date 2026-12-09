// The files of sql/functions against a migrated PostgreSQL:
// RLS_DATABASE_URL=postgres://twake_webinar:...@host/db.
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'
import { afterAll, describe, expect, it } from 'vitest'

const url = process.env.RLS_DATABASE_URL
const root = fileURLToPath(new URL('../sql/functions/', import.meta.url))

type SqlFile = [path: string, content: string]

const byPath = (a: SqlFile, b: SqlFile) => a[0].localeCompare(b[0])

describe.skipIf(!url)('the sql source files', () => {
  const sql = postgres(url ?? '', { max: 1, onnotice: () => undefined })
  afterAll(() => sql.end())

  it('hold every function of the database, as it prints them', async () => {
    const functions = await sql<{ name: string; definition: string }[]>`
      select p.proname as name, pg_get_functiondef(p.oid) as definition
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'`
    const database = functions
      .map((f): SqlFile => [`${f.name}.sql`, `${f.definition.trimEnd()};\n`])
      .sort(byPath)
    const files = readdirSync(root)
      .filter(file => file.endsWith('.sql'))
      .map((file): SqlFile => [file, readFileSync(`${root}${file}`, 'utf8')])
      .sort(byPath)
    expect(files).toEqual(database)
  })
})
