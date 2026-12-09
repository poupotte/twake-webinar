import { fileURLToPath } from 'node:url'
import { sql } from 'drizzle-orm'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { pgPolicy, timestamp } from 'drizzle-orm/pg-core'
import { migrate as applyMigrations } from 'drizzle-orm/pg-core/async/session'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate as drizzleMigrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

export const timestamptz = (name: string) =>
  timestamp(name, { withTimezone: true })

// The tenant of a request is in transaction settings, set by `enterTenant`,
// and read by the functions of sql/functions: app_org(), app_user(),
// app_email(), app_room(), app_system(). Row level security is forced on every
// table (in the migrations, drizzle-kit cannot say it), so the owner of the
// tables is held by it too.

/** The rows of one organization, and system work. */
export const organizationRows = () =>
  pgPolicy('tenant', {
    using: sql`app_system() or (org_id = app_org())`,
    withCheck: sql`app_system() or (org_id = app_org())`
  })

/** Rows only system work reads and writes: the event bookkeeping. */
export const systemRows = () =>
  pgPolicy('system', {
    using: sql`app_system()`,
    withCheck: sql`app_system()`
  })

export interface Tenant {
  organizationId: string | null
  userId: string | null
  email: string | null
  // A public request reaches this room only.
  roomId?: string | null
  // Work across tenants: the poller, the outbox relay, the import.
  system?: boolean
}

export function connect(url: string, max = 10) {
  return drizzle({ client: postgres(url, { max, onnotice: () => undefined }) })
}

export type Db = ReturnType<typeof connect>
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** Switches the transaction to `tenant`, for the statements that follow. */
export async function enterTenant(tx: Tx, tenant: Tenant): Promise<void> {
  await tx.execute(sql`select
    set_config('app.org_id', ${tenant.organizationId ?? ''}, true),
    set_config('app.user_id', ${tenant.userId ?? ''}, true),
    set_config('app.email', ${tenant.email ?? ''}, true),
    set_config('app.room_id', ${tenant.roomId ?? ''}, true),
    set_config('app.system', ${tenant.system ? 'on' : ''}, true)`)
}

/** Runs `work` in one transaction that sees the rows of `tenant` only. */
export function inTenant<T>(
  db: Db,
  tenant: Tenant,
  work: (tx: Tx) => Promise<T>
): Promise<T> {
  return db.transaction(async tx => {
    await enterTenant(tx, tenant)
    return work(tx)
  })
}

export const SYSTEM: Tenant = {
  organizationId: null,
  userId: null,
  email: null,
  system: true
}

export const asSystem = <T>(db: Db, work: (tx: Tx) => Promise<T>) =>
  inTenant(db, SYSTEM, work)

export const organizationTenant = (organizationId: string): Tenant => ({
  organizationId,
  userId: null,
  email: null
})

type RoomTenant = { id: string; organizationId: string | null } | null

/** The tenant of a room known by its link, for a request without login. */
export async function publicRoomTenant(
  db: Db,
  friendlyId: string
): Promise<RoomTenant> {
  const [row] = await db.execute<{ id: string; org_id: string | null }>(
    sql`select id, org_id from public_room_tenant(${friendlyId})`
  )
  return row ? { id: row.id, organizationId: row.org_id } : null
}

/** The tenant of a room known by its meeting, for a BBB callback. */
export async function meetingRoomTenant(
  db: Db,
  meetingId: string
): Promise<RoomTenant> {
  const [row] = await db.execute<{ id: string; org_id: string | null }>(
    sql`select id, org_id from meeting_room_tenant(${meetingId})`
  )
  return row ? { id: row.id, organizationId: row.org_id } : null
}

// The owner of a table may lift its row level security, a superuser always
// does: the backend refuses to serve as either.
export async function assertRowLevelSecurity(db: Db): Promise<void> {
  const [role] = await db.execute<{ rolsuper: boolean; rolbypassrls: boolean }>(
    sql`select rolsuper, rolbypassrls from pg_roles where rolname = current_user`
  )
  if (!role || role.rolsuper || role.rolbypassrls) {
    throw new Error(
      'the database role bypasses row level security: serve as a role without SUPERUSER and BYPASSRLS'
    )
  }
  const owned = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables
      where schemaname = 'public'
        and pg_has_role(current_user, tableowner, 'MEMBER')`
  )
  if (owned.length > 0) {
    throw new Error(
      `the database role owns ${owned.map(row => row.tablename).join(', ')}: serve as a role that owns nothing and migrate through DATABASE_MIGRATION_URL`
    )
  }
}

const MIGRATION_LOCK = 0x62626d69
const migrationsFolder = fileURLToPath(
  new URL('../../drizzle/', import.meta.url)
)

// The migrations of migrations/*.sql, before drizzle-kit: a database that has
// them all holds the schema of the first Drizzle migration.
const LEGACY_MIGRATIONS = [
  '001_init.sql',
  '002_drop_branding.sql',
  '003_events.sql'
]

/**
 * On a database the migrations of migrations/*.sql made, records the first
 * migration as applied without running it, since that schema is its baseline,
 * and drops their table. Returns the migration recorded, if any.
 */
async function adoptLegacySchema(
  client: postgres.Sql,
  db: Db
): Promise<string | null> {
  const [legacy] = await client<{ name: string | null }[]>`
    select to_regclass('public.schema_migrations')::text as name`
  if (!legacy?.name) return null
  const applied = (
    await client<
      { name: string }[]
    >`select name from schema_migrations order by name`
  ).map(row => row.name)
  if (applied.join() !== LEGACY_MIGRATIONS.join()) {
    throw new Error(
      `schema_migrations has ${applied.join(', ') || 'nothing'}: migrate with the release before Drizzle first, to ${LEGACY_MIGRATIONS.join(', ')}`
    )
  }
  const [baseline] = readMigrationFiles({ migrationsFolder })
  if (!baseline) throw new Error('no migration in drizzle/')
  // Drizzle's own bookkeeping, with no statement to run.
  await db.transaction(async tx => {
    await applyMigrations([{ ...baseline, sql: [] }], tx, { migrationsFolder })
    await tx.execute(sql`drop table schema_migrations`)
  })
  return baseline.name
}

// Granted again on every migration, so the tables and functions a migration
// adds are covered.
async function grantServing(client: postgres.Sql, servingRole: string) {
  const role = client(servingRole)
  await client`grant usage on schema public, drizzle to ${role}`
  await client`grant select, insert, update, delete on all tables in schema public to ${role}`
  await client`grant usage, select on all sequences in schema public to ${role}`
  await client`grant execute on all functions in schema public to ${role}`
  await client`grant select on drizzle.__drizzle_migrations to ${role}`
}

/**
 * Applies the migrations of drizzle/ that the database lacks, under an
 * advisory lock so that replicas starting together migrate one after the
 * other, as the owner of the schema, then grants the serving role what it
 * needs. Returns the migrations applied, and the one recorded as the
 * baseline of a database migrated before Drizzle.
 */
export async function migrate(
  migrationUrl: string,
  servingRole: string
): Promise<{ adopted: string | null; applied: string[] }> {
  // One connection, since an advisory lock belongs to its session.
  const client = postgres(migrationUrl, {
    max: 1,
    max_lifetime: null,
    onnotice: () => undefined
  })
  const db = drizzle({ client })
  try {
    await client`select pg_advisory_lock(${MIGRATION_LOCK})`
    const adopted = await adoptLegacySchema(client, db)
    const applied = await pendingMigrations(db)
    await drizzleMigrate(db, { migrationsFolder })
    await grantServing(client, servingRole)
    await client`select pg_advisory_unlock(${MIGRATION_LOCK})`
    return { adopted, applied }
  } finally {
    await client.end()
  }
}

let shippedMigrations: string[] | undefined

/** The migrations of drizzle/ the database has not applied, by folder name. */
export async function pendingMigrations(db: Db): Promise<string[]> {
  shippedMigrations ??= readMigrationFiles({ migrationsFolder }).map(
    migration => migration.name
  )
  const [table] = await db.execute<{ name: string | null }>(
    sql`select to_regclass('drizzle.__drizzle_migrations')::text as name`
  )
  if (!table?.name) return shippedMigrations
  const applied = new Set(
    (
      await db.execute<{ name: string | null }>(
        sql`select name from drizzle.__drizzle_migrations`
      )
    ).map(row => row.name)
  )
  return shippedMigrations.filter(name => !applied.has(name))
}

// Drizzle wraps the error of the driver in its own, as its cause.
function codeOf(error: unknown): { code: string; message: string } | null {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    const code = (cause as { code?: unknown }).code
    if (typeof code === 'string') return { code, message: cause.message }
  }
  return null
}

const TRANSIENT = /^(08|53|57P0|40001$|40P01$|55P03$|57014$)/
export function isTransient(error: unknown): boolean {
  const code = codeOf(error)?.code
  if (code === undefined) return false
  return (
    TRANSIENT.test(code) ||
    ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'CONNECTION_CLOSED'].includes(
      code
    )
  )
}

/**
 * Why Postgres refused a statement for its data (classes 22 and 23: a value
 * out of range, a broken constraint), which no retry changes; null otherwise.
 */
export function postgresRefusal(error: unknown): string | null {
  const refusal = codeOf(error)
  if (!refusal || !/^2[23]/.test(refusal.code)) return null
  return `${refusal.code}: ${refusal.message}`
}
