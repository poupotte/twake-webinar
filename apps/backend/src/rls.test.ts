// Tenant isolation, against a real PostgreSQL with the serving role (not the
// owner, no BYPASSRLS): RLS_DATABASE_URL=postgres://twake_webinar:...@host/db.
// Every case runs in a transaction that is rolled back.
// RLS_OWNER_DATABASE_URL, the owner of the tables, adds the case of one role.
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import {
  assertRowLevelSecurity,
  connect,
  type Tenant,
  type Tx
} from './infra/db.ts'
import { newFriendlyId, newMeetingId } from './domain/rooms.ts'

const url = process.env.RLS_DATABASE_URL
const ownerUrl = process.env.RLS_OWNER_DATABASE_URL

class Rollback extends Error {}

describe.skipIf(!url)('row level security', () => {
  const db = connect(url ?? '', 2)
  afterAll(() => db.$client.end())

  const alice = {
    organizationId: `org-a-${randomUUID()}`,
    userId: randomUUID(),
    email: 'alice@a.test'
  }
  const bob = {
    organizationId: `org-b-${randomUUID()}`,
    userId: randomUUID(),
    email: 'bob@b.test'
  }
  const carol = {
    organizationId: null,
    userId: randomUUID(),
    email: 'carol@c.test'
  }
  const dave = {
    organizationId: null,
    userId: randomUUID(),
    email: 'dave@d.test'
  }

  async function as(tx: Tx, tenant: Tenant) {
    await tx.execute(sql`select
      set_config('app.org_id', ${tenant.organizationId ?? ''}, true),
      set_config('app.user_id', ${tenant.userId ?? ''}, true),
      set_config('app.email', ${tenant.email ?? ''}, true),
      set_config('app.room_id', ${tenant.roomId ?? ''}, true),
      set_config('app.system', ${tenant.system ? 'on' : ''}, true)`)
  }

  async function rolledBack(work: (tx: Tx) => Promise<void>) {
    await expect(
      db.transaction(async tx => {
        await work(tx)
        throw new Rollback()
      })
    ).rejects.toBeInstanceOf(Rollback)
  }

  async function roomOf(
    tx: Tx,
    owner: typeof alice | typeof carol,
    name: string
  ) {
    await as(tx, owner)
    const [room] = await tx.execute<{ id: string; friendly_id: string }>(sql`
      insert into rooms (org_id, owner_id, owner_email, name, friendly_id, meeting_id)
      values (${owner.organizationId}, ${owner.userId}, ${owner.email}, ${name},
              ${newFriendlyId()}, ${newMeetingId()})
      returning id, friendly_id`)
    if (!room) throw new Error('no room')
    await tx.execute(sql`insert into room_settings (room_id, org_id, name, value)
      values (${room.id}, ${owner.organizationId}, 'record', 'true')`)
    return room
  }

  it('serves with a role that row level security binds', async () => {
    await expect(assertRowLevelSecurity(db)).resolves.toEqual([])
  })

  it.skipIf(!ownerUrl)('names the tables a serving role owns', async () => {
    const owner = connect(ownerUrl ?? '', 1)
    try {
      expect(await assertRowLevelSecurity(owner)).toContain('rooms')
    } finally {
      await owner.$client.end()
    }
  })

  // drizzle-kit enables row level security but cannot force it: every table
  // needs its FORCE in a migration.
  it('forces row level security on every table but the revoked sessions', async () => {
    const tables = await db.execute<{ name: string }>(sql`
      select c.relname as name from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and not (c.relrowsecurity and c.relforcerowsecurity)`)
    expect(tables.map(table => table.name)).toEqual(['revoked_sessions'])
  })

  it('keeps the rooms of an organization from another', async () => {
    await rolledBack(async tx => {
      const room = await roomOf(tx, alice, 'A')
      await as(tx, bob)
      expect(
        await tx.execute(sql`select id from rooms where id = ${room.id}`)
      ).toHaveLength(0)
      expect(
        await tx.execute(
          sql`select room_id from room_settings where room_id = ${room.id}`
        )
      ).toHaveLength(0)
      const updated = await tx.execute(
        sql`update rooms set name = 'stolen' where id = ${room.id} returning id`
      )
      expect(updated).toHaveLength(0)
      await as(tx, alice)
      expect(
        await tx.execute(sql`select name from rooms where id = ${room.id}`)
      ).toEqual([{ name: 'A' }])
    })
  })

  it('refuses to write a row into another organization', async () => {
    await rolledBack(async tx => {
      await as(tx, bob)
      const insert =
        tx.execute(sql`insert into rooms (org_id, owner_id, owner_email, name, friendly_id, meeting_id)
          values (${alice.organizationId}, ${bob.userId}, ${bob.email}, 'x',
                  ${newFriendlyId()}, ${newMeetingId()})`)
      // Drizzle wraps the error of Postgres.
      const refused = await insert.then(
        () => null,
        (error: unknown) => (error instanceof Error ? error.cause : null)
      )
      expect(refused).toBeInstanceOf(Error)
      expect((refused as Error).message).toMatch(/row-level security/)
    })
  })

  it('keeps a B2C room to its owner', async () => {
    await rolledBack(async tx => {
      const room = await roomOf(tx, carol, 'C')
      await as(tx, dave)
      expect(
        await tx.execute(sql`select id from rooms where id = ${room.id}`)
      ).toHaveLength(0)
      expect(
        await tx.execute(
          sql`select room_id from room_settings where room_id = ${room.id}`
        )
      ).toHaveLength(0)
    })
  })

  it('shows a public request the room of its link only', async () => {
    await rolledBack(async tx => {
      const one = await roomOf(tx, alice, 'one')
      const two = await roomOf(tx, alice, 'two')
      await as(tx, {
        organizationId: alice.organizationId,
        userId: null,
        email: null,
        roomId: one.id
      })
      const seen = await tx.execute<{ id: string }>(
        sql`select id from rooms where id in (${one.id}, ${two.id})`
      )
      expect(seen.map(row => row.id)).toEqual([one.id])
    })
  })

  it('shows nothing without a tenant', async () => {
    await rolledBack(async tx => {
      const room = await roomOf(tx, alice, 'A')
      await as(tx, { organizationId: null, userId: null, email: null })
      expect(
        await tx.execute(sql`select id from rooms where id = ${room.id}`)
      ).toHaveLength(0)
      expect(await tx.execute(sql`select * from outbox limit 1`)).toHaveLength(
        0
      )
      expect(
        await tx.execute(sql`select * from org_members limit 1`)
      ).toHaveLength(0)
    })
  })

  it('keeps the preferences of a person to that person', async () => {
    await rolledBack(async tx => {
      await as(tx, {
        organizationId: null,
        userId: null,
        email: null,
        system: true
      })
      await tx.execute(
        sql`insert into user_settings (email, version, language) values (${alice.email}, 1, 'fr')`
      )
      await as(tx, bob)
      expect(
        await tx.execute(
          sql`select * from user_settings where email = ${alice.email}`
        )
      ).toHaveLength(0)
      await as(tx, alice)
      expect(
        await tx.execute(
          sql`select language from user_settings where email = ${alice.email}`
        )
      ).toEqual([{ language: 'fr' }])
    })
  })

  it('lets the link lookup find a room without exposing the table', async () => {
    await rolledBack(async tx => {
      const room = await roomOf(tx, alice, 'A')
      await as(tx, { organizationId: null, userId: null, email: null })
      const [found] = await tx.execute<{ id: string; org_id: string }>(sql`
        select id, org_id from public_room_tenant(${room.friendly_id})`)
      expect(found).toEqual({ id: room.id, org_id: alice.organizationId })
      // The lookup leaves no system right behind it
      expect(
        await tx.execute(sql`select id from rooms where id = ${room.id}`)
      ).toHaveLength(0)
    })
  })
})
