// Applies the pending migrations, for a deployment that runs them as a job
// rather than at start: DATABASE_MIGRATION_URL owns the schema, and the user of
// DATABASE_URL is granted what it serves with.
import { migrate } from '../infra/db.ts'

const migrationUrl = process.env.DATABASE_MIGRATION_URL
const servingUrl = process.env.DATABASE_URL
if (!migrationUrl || !servingUrl) {
  console.error('DATABASE_MIGRATION_URL and DATABASE_URL are required')
  process.exit(2)
}
const servingRole = decodeURIComponent(new URL(servingUrl).username)
const { adopted, applied } = await migrate(migrationUrl, servingRole)
if (adopted) console.log(`baseline recorded: ${adopted}`)
console.log(applied.length ? `applied: ${applied.join(', ')}` : 'up to date')
