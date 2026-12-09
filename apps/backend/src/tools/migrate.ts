// Applies the pending migrations, for a deployment that runs them as a job
// rather than at start: DATABASE_MIGRATION_URL owns the schema (DATABASE_URL
// when unset), and the user of DATABASE_URL is granted what it serves with.
import { migrate } from '../infra/db.ts'

const servingUrl = process.env.DATABASE_URL
if (!servingUrl) {
  console.error('DATABASE_URL is required')
  process.exit(2)
}
const migrationUrl = process.env.DATABASE_MIGRATION_URL ?? servingUrl
const servingRole = decodeURIComponent(new URL(servingUrl).username)
const { adopted, applied } = await migrate(migrationUrl, servingRole)
if (adopted) console.log(`baseline recorded: ${adopted}`)
console.log(applied.length ? `applied: ${applied.join(', ')}` : 'up to date')
