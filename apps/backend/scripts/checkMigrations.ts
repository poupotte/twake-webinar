import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * The migrations drizzle-kit generates from the schema.ts files into `out`,
 * which holds a copy of the committed ones: none when they match the schema.
 */
function uncommittedMigrations(out: string): string[] {
  const before = new Set(readdirSync(out))
  execFileSync(
    'npx',
    [
      'drizzle-kit',
      'generate',
      '--dialect=postgresql',
      '--schema=./src/**/schema.ts',
      `--out=${out}`,
      '--name=uncommitted'
    ],
    // No terminal: a question about a rename fails instead of waiting.
    { stdio: ['ignore', 'ignore', 'inherit'] }
  )
  return readdirSync(out).filter(name => !before.has(name))
}

if (import.meta.main) {
  const out = mkdtempSync(join(tmpdir(), 'drizzle-check-'))
  try {
    cpSync('drizzle', out, { recursive: true })
    const missing = uncommittedMigrations(out)
    if (missing.length > 0) {
      const sql = missing
        .map(name => readFileSync(join(out, name, 'migration.sql'), 'utf8'))
        .join('\n')
      console.error(
        `${sql}\nThe schema.ts files differ from the migrations in drizzle/: run npm run db:generate -w @twake-webinar/backend -- --name=<name> and commit the migration.`
      )
      process.exitCode = 1
    }
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}
