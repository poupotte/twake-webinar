import { readdir, readFile } from 'node:fs/promises'
import postgres from 'postgres'

export type Sql = postgres.Sql
export type Tx = postgres.TransactionSql

export interface Tenant {
  organizationId: string | null
  userId: string | null
  email: string | null
  // A public request reaches this room only.
  roomId?: string | null
  // Work across tenants: the poller, the outbox relay, the import.
  system?: boolean
}

export function connect(url: string, max = 10): Sql {
  return postgres(url, {
    max,
    onnotice: () => undefined,
    types: { bigint: postgres.BigInt }
  })
}

/** Switches the transaction to `tenant`, for the statements that follow. */
export async function enterTenant(tx: Tx, tenant: Tenant): Promise<void> {
  await tx`select
    set_config('app.org_id', ${tenant.organizationId ?? ''}, true),
    set_config('app.user_id', ${tenant.userId ?? ''}, true),
    set_config('app.email', ${tenant.email ?? ''}, true),
    set_config('app.room_id', ${tenant.roomId ?? ''}, true),
    set_config('app.system', ${tenant.system ? 'on' : ''}, true)`
}

/** Runs `work` in one transaction that sees the rows of `tenant` only. */
export function inTenant<T>(
  sql: Sql,
  tenant: Tenant,
  work: (tx: Tx) => Promise<T>
): Promise<T> {
  return sql.begin(async tx => {
    await enterTenant(tx, tenant)
    return work(tx)
  }) as Promise<T>
}

export const SYSTEM: Tenant = {
  organizationId: null,
  userId: null,
  email: null,
  system: true
}

export const asSystem = <T>(sql: Sql, work: (tx: Tx) => Promise<T>) =>
  inTenant(sql, SYSTEM, work)

export const organizationTenant = (organizationId: string): Tenant => ({
  organizationId,
  userId: null,
  email: null
})

export const asOrganization = <T>(
  sql: Sql,
  organizationId: string,
  work: (tx: Tx) => Promise<T>
) => inTenant(sql, organizationTenant(organizationId), work)

/** The tenant of a room known by its link, for a request without login. */
export async function publicRoomTenant(
  sql: Sql,
  friendlyId: string
): Promise<{ id: string; organizationId: string | null } | null> {
  const [row] = await sql<{ id: string; org_id: string | null }[]>`
    select id, org_id from public_room_tenant(${friendlyId})`
  return row ? { id: row.id, organizationId: row.org_id } : null
}

/** The tenant of a room known by its meeting, for a BBB callback. */
export async function meetingRoomTenant(
  sql: Sql,
  meetingId: string
): Promise<{ id: string; organizationId: string | null } | null> {
  const [row] = await sql<{ id: string; org_id: string | null }[]>`
    select id, org_id from meeting_room_tenant(${meetingId})`
  return row ? { id: row.id, organizationId: row.org_id } : null
}

// The owner of a table may lift its row level security, a superuser always
// does: the backend refuses to serve as either.
export async function assertRowLevelSecurity(sql: Sql): Promise<void> {
  const [role] = await sql<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
    select rolsuper, rolbypassrls from pg_roles where rolname = current_user`
  if (!role || role.rolsuper || role.rolbypassrls) {
    throw new Error(
      'the database role bypasses row level security: serve as a role without SUPERUSER and BYPASSRLS'
    )
  }
  const owned = await sql<{ tablename: string }[]>`
    select tablename from pg_tables
    where schemaname = 'public'
      and pg_has_role(current_user, tableowner, 'MEMBER')`
  if (owned.length > 0) {
    throw new Error(
      `the database role owns ${owned.map(row => row.tablename).join(', ')}: serve as a role that owns nothing and migrate through DATABASE_MIGRATION_URL`
    )
  }
}

const MIGRATION_LOCK = 0x62626d69
const migrationsFolder = new URL('../../migrations/', import.meta.url)

/**
 * Applies the SQL files of migrations/ in order, under an advisory lock, as
 * the owner of the schema, then grants the serving role what it needs.
 */
export async function migrate(
  migrationUrl: string,
  servingRole: string
): Promise<string[]> {
  const sql = postgres(migrationUrl, { max: 1, onnotice: () => undefined })
  const applied: string[] = []
  try {
    await sql`select pg_advisory_lock(${MIGRATION_LOCK})`
    await sql`create table if not exists schema_migrations (
      name text primary key, applied_at timestamptz not null default now())`
    const done = new Set(
      (await sql<{ name: string }[]>`select name from schema_migrations`).map(
        row => row.name
      )
    )
    const files = (await readdir(migrationsFolder))
      .filter(name => name.endsWith('.sql'))
      .sort()
    for (const name of files) {
      if (done.has(name)) continue
      const body = await readFile(new URL(name, migrationsFolder), 'utf8')
      await sql.begin(async tx => {
        await tx.unsafe(body)
        await tx`insert into schema_migrations (name) values (${name})`
      })
      applied.push(name)
    }
    const role = sql(servingRole)
    await sql`grant usage on schema public to ${role}`
    await sql`grant select, insert, update, delete on all tables in schema public to ${role}`
    await sql`revoke insert, update, delete on schema_migrations from ${role}`
    await sql`grant usage, select on all sequences in schema public to ${role}`
    await sql`grant execute on all functions in schema public to ${role}`
    await sql`select pg_advisory_unlock(${MIGRATION_LOCK})`
  } finally {
    await sql.end()
  }
  return applied
}

export async function pendingMigrations(sql: Sql): Promise<string[]> {
  const files = (await readdir(migrationsFolder))
    .filter(name => name.endsWith('.sql'))
    .sort()
  const [table] = await sql<{ name: string | null }[]>`
    select to_regclass('schema_migrations')::text as name`
  if (!table?.name) return files
  const done = new Set(
    (await sql<{ name: string }[]>`select name from schema_migrations`).map(
      row => row.name
    )
  )
  return files.filter(name => !done.has(name))
}

const TRANSIENT = /^(08|53|57P0|40001$|40P01$|55P03$|57014$)/
export function isTransient(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code !== 'string') return false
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
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown }
  if (typeof code !== 'string' || !/^2[23]/.test(code)) return null
  return typeof message === 'string' ? `${code}: ${message}` : code
}
