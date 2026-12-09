import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8' }).split('\n')

// Diffed from the merge base, so that a function changed on main since the
// branch started is not written back with the branch's older body. Sorted, so
// that app_* come before the functions that call them.
function changedSqlFiles(): string[] {
  const [base = ''] = git('merge-base', 'origin/main', 'HEAD')
  return [
    ...git(
      'diff',
      '--name-only',
      '--relative',
      '--diff-filter=d',
      base,
      '--',
      'sql'
    ),
    ...git('ls-files', '--others', '--exclude-standard', '--', 'sql')
  ]
    .filter(path => path.endsWith('.sql'))
    .sort()
}

const name = process.argv[2]
if (!name)
  throw new Error('Usage: npm run db:sql -w @twake-webinar/backend <name>')
const files = changedSqlFiles()
if (files.length === 0) {
  throw new Error(
    'No file under sql/ added or changed since origin/main. A removed function needs its DROP written in a migration by hand.'
  )
}

const before = new Set(readdirSync('drizzle'))
execFileSync('npx', ['drizzle-kit', 'generate', '--custom', `--name=${name}`], {
  stdio: 'inherit'
})
const created = readdirSync('drizzle').find(dir => !before.has(dir))
if (!created) throw new Error('drizzle-kit created no migration')

writeFileSync(
  `drizzle/${created}/migration.sql`,
  files
    .map(file => readFileSync(file, 'utf8').trimEnd())
    .join('\n--> statement-breakpoint\n') + '\n'
)
console.log(`drizzle/${created}/migration.sql: ${files.join(', ')}`)
