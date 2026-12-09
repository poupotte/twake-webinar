// The event pipeline against a real PostgreSQL, with the serving role:
// RLS_DATABASE_URL=postgres://twake_webinar:...@host/twake_webinar. Each case uses
// keys of its own and removes its rows.
import { randomUUID } from 'node:crypto'
import { inArray, like, or, sql } from 'drizzle-orm'
import { pino } from 'pino'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { Deps } from '../context.ts'
import {
  asSystem,
  connect,
  organizationTenant,
  enterTenant
} from '../infra/db.ts'
import type { IncomingMessage } from './envelope.ts'
import { isFresh, deletedSince, markDeleted } from './freshness.ts'
import { relayOutbox, type OutgoingEvent } from './outbox.ts'
import { parkIn, retryParked } from './parking.ts'
import { platformRoutes } from './platform.ts'
import { orgSettings } from '../modules/admin/schema.ts'
import { orgMembers } from '../modules/session/schema.ts'
import { lastChanges, outbox, parkedEvents, processedEvents } from './schema.ts'
import {
  createMessageHandler,
  MalformedEventError,
  NotYetKnownError,
  RejectedEventError,
  type Handler
} from './router.ts'

const url = process.env.RLS_DATABASE_URL
const logger = pino({ level: 'silent' })

describe.skipIf(!url)('event pipeline', () => {
  const db = connect(url ?? '', 4)
  afterAll(() => db.$client.end())

  const keys: string[] = []
  const objects: string[] = []
  const organizations: string[] = []
  afterAll(() =>
    asSystem(db, async tx => {
      await tx.delete(processedEvents).where(inArray(processedEvents.id, keys))
      await tx.delete(parkedEvents).where(inArray(parkedEvents.id, keys))
      await tx
        .delete(lastChanges)
        .where(
          or(
            inArray(lastChanges.object, objects),
            ...organizations.map(o =>
              like(lastChanges.object, `organization:${o}:%`)
            )
          )
        )
      await tx
        .delete(orgMembers)
        .where(inArray(orgMembers.orgId, organizations))
      await tx
        .delete(orgSettings)
        .where(inArray(orgSettings.orgId, organizations))
    })
  )

  const newMessage = (
    routingKey: string,
    body: unknown = {}
  ): IncomingMessage => {
    const messageId = `test-${randomUUID()}`
    keys.push(messageId)
    return { exchange: 'b2b', routingKey, messageId, body }
  }

  const handlerWith = (routes: Record<string, Handler>) =>
    createMessageHandler({
      db,
      routes: new Map(Object.entries(routes)),
      park: parkIn(db),
      logger
    })

  const parked = (id: string) =>
    asSystem(db, tx =>
      tx.execute(
        sql`select reason from parked_events where source = 'amqp' and id = ${id}`
      )
    )

  describe('router', () => {
    it('applies an event once, its claim committed with its writes', async () => {
      const organizationId = `org-${randomUUID()}`
      organizations.push(organizationId)
      const handle = handlerWith({
        'organization.blocked': async (_event, tx) => {
          await enterTenant(tx, organizationTenant(organizationId))
          await tx.execute(
            sql`insert into org_settings (org_id, blocked) values (${organizationId}, true)`
          )
          return { organizationId }
        }
      })
      const message = newMessage('organization.blocked')
      expect(await handle(message)).toBe('handled')
      expect(await handle(message)).toBe('duplicate')
    })

    it('undoes the claim with the writes of a failing handler, so a retry applies it', async () => {
      let calls = 0
      const handle = handlerWith({
        'organization.blocked': () => {
          calls += 1
          return calls === 1
            ? Promise.reject(new Error('BBB is down'))
            : Promise.resolve({})
        }
      })
      const message = newMessage('organization.blocked')
      await expect(handle(message)).rejects.toThrow('BBB is down')
      expect(await handle(message)).toBe('handled')
    })

    it('drops a malformed event, dead letters a rejected one and one Postgres refuses', async () => {
      const handle = handlerWith({
        malformed: () =>
          Promise.reject(new MalformedEventError('no organization')),
        rejected: () =>
          Promise.reject(new RejectedEventError('contradicts the copy')),
        refused: async (_event, tx) => {
          await tx.execute(sql`select 1 / 0`)
          return {}
        }
      })
      expect(await handle(newMessage('malformed'))).toBe('dropped')
      expect(await handle(newMessage('rejected'))).toBe('rejected')
      expect(await handle(newMessage('refused'))).toBe('rejected')
      expect(await handle(newMessage('nobody.handles.this'))).toBe('unrouted')
    })

    it('parks an event that comes too early, and handles it once its object is there', async () => {
      let known = false
      const handle = handlerWith({
        'b2b.member.disabled': () =>
          known
            ? Promise.resolve({})
            : Promise.reject(new NotYetKnownError('member not known yet'))
      })
      const message = newMessage('b2b.member.disabled')
      expect(await handle(message)).toBe('parked')
      expect(await parked(message.messageId ?? '')).toEqual([
        { reason: 'member not known yet' }
      ])

      const deadLetter = vi.fn(() => Promise.resolve())
      await retryParked(db, handle, deadLetter, logger)
      expect(await parked(message.messageId ?? '')).toHaveLength(1)

      known = true
      await retryParked(db, handle, deadLetter, logger)
      expect(await parked(message.messageId ?? '')).toHaveLength(0)
      expect(deadLetter).not.toHaveBeenCalled()
      expect(await handle(message)).toBe('duplicate')
    })

    it('dead letters a parked event still unknown after the wait', async () => {
      const handle = handlerWith({
        'b2b.member.disabled': () =>
          Promise.reject(new NotYetKnownError('member not known yet'))
      })
      const message = newMessage('b2b.member.disabled')
      await handle(message)
      await asSystem(db, tx =>
        tx.execute(sql`update parked_events set parked_at = now() - interval '6 minutes'
          where id = ${message.messageId ?? ''}`)
      )
      const deadLetter = vi.fn(() => Promise.resolve())
      await retryParked(db, handle, deadLetter, logger)
      expect(deadLetter).toHaveBeenCalledWith(
        expect.objectContaining({ routingKey: 'b2b.member.disabled' }),
        'member not known yet'
      )
      expect(await parked(message.messageId ?? '')).toHaveLength(0)
    })
  })

  describe('freshness', () => {
    it('applies the newer event of an object, refuses an older one, and orders nothing without a time', async () => {
      const object = `test:${randomUUID()}`
      objects.push(object)
      await asSystem(db, async tx => {
        expect(
          await isFresh(tx, new Date('2026-12-09T10:00:00Z'), object)
        ).toBe(true)
        expect(
          await isFresh(tx, new Date('2026-12-09T09:00:00Z'), object)
        ).toBe(false)
        expect(
          await isFresh(tx, new Date('2026-12-09T10:00:00Z'), object)
        ).toBe(true)
        expect(await isFresh(tx, undefined, object)).toBe(true)
      })
    })

    it('holds back the events older than a deletion only', async () => {
      const marker = `test:${randomUUID()}:deleted`
      objects.push(marker)
      await asSystem(db, async tx => {
        await markDeleted(tx, new Date('2026-12-09T10:00:00Z'), [marker])
        expect(
          await deletedSince(tx, new Date('2026-12-09T09:59:00Z'), [marker])
        ).toBe(true)
        expect(
          await deletedSince(tx, new Date('2026-12-09T10:01:00Z'), [marker])
        ).toBe(false)
        expect(await deletedSince(tx, undefined, [marker])).toBe(false)
      })
    })
  })

  describe('platform events', () => {
    const deps = { bbb: {}, logger } as unknown as Deps
    const handle = createMessageHandler({
      db,
      routes: platformRoutes(deps),
      park: parkIn(db),
      logger
    })
    const role = (organizationId: string, userId: string) =>
      asSystem(db, tx =>
        tx.execute<{ role: string }>(sql`select role from org_members
          where org_id = ${organizationId} and user_id = ${userId}`)
      )

    it('keeps the newer role when an older change comes late', async () => {
      const organizationId = `org-${randomUUID()}`
      organizations.push(organizationId)
      const uuid = randomUUID()
      const change = (newRole: string, timestamp: string) =>
        newMessage('b2b.member.role.changed', {
          organizationId,
          uuid,
          internalEmail: 'late@a.test',
          newRole,
          timestamp
        })
      expect(await handle(change('admin', '2026-12-09T10:00:00Z'))).toBe(
        'handled'
      )
      expect(await handle(change('member', '2026-12-09T09:00:00Z'))).toBe(
        'handled'
      )
      expect(await role(organizationId, uuid)).toEqual([{ role: 'admin' }])
    })

    it('does not bring back a person deleted after the change', async () => {
      const organizationId = `org-${randomUUID()}`
      organizations.push(organizationId)
      const uuid = randomUUID()
      const person = { organizationId, uuid, internalEmail: 'gone@a.test' }
      expect(
        await handle(
          newMessage('domain.user.deleted', {
            ...person,
            timestamp: '2026-12-09T10:00:00Z'
          })
        )
      ).toBe('handled')
      expect(
        await handle(
          newMessage('b2b.member.role.changed', {
            ...person,
            newRole: 'admin',
            timestamp: '2026-12-09T09:00:00Z'
          })
        )
      ).toBe('handled')
      expect(await role(organizationId, uuid)).toEqual([])
    })

    it('drops a member event that names nobody', async () => {
      expect(
        await handle(
          newMessage('b2b.member.disabled', { organizationId: 'org-x' })
        )
      ).toBe('dropped')
    })
  })

  describe('outbox relay', () => {
    const queued = async (count: number) => {
      const events: OutgoingEvent[] = Array.from({ length: count }, () => ({
        specversion: '1.0',
        id: randomUUID(),
        source: 'twake://bbb',
        type: 'com.twake.bbb.test.v1',
        time: new Date().toISOString(),
        data: {}
      }))
      await asSystem(db, async tx => {
        // Rows left by another case would go first: mark them sent.
        await tx.execute(
          sql`update outbox set sent_at = now() where sent_at is null`
        )
        for (const event of events) {
          await tx.insert(outbox).values({ orgId: null, event })
        }
      })
      return events.map(event => event.id)
    }
    const sent = (ids: string[]) =>
      asSystem(db, tx =>
        tx.execute<{ id: string }>(sql`select event->>'id' as id from outbox
          where event->>'id' in ${ids} and sent_at is not null`)
      )
    afterAll(() =>
      asSystem(db, tx =>
        tx.execute(
          sql`delete from outbox where event->>'type' = 'com.twake.bbb.test.v1'`
        )
      )
    )

    it('publishes in order and stops at the first failure, for the next pass', async () => {
      const ids = await queued(3)
      const published: string[] = []
      await relayOutbox(
        db,
        event => {
          if (event.id === ids[1] && published.length === 1)
            return Promise.reject(new Error('broker down'))
          published.push(event.id)
          return Promise.resolve()
        },
        logger
      )
      expect(published).toEqual([ids[0]])
      expect((await sent(ids)).map(row => row.id)).toEqual([ids[0]])

      await relayOutbox(
        db,
        event => {
          published.push(event.id)
          return Promise.resolve()
        },
        logger
      )
      expect(published).toEqual(ids)
    })

    it('lets one replica relay at a time', async () => {
      const ids = await queued(1)
      const published: string[] = []
      await db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(${0x6262726c})`)
        await relayOutbox(
          db,
          event => {
            published.push(event.id)
            return Promise.resolve()
          },
          logger
        )
      })
      expect(published).toEqual([])
      await relayOutbox(
        db,
        event => {
          published.push(event.id)
          return Promise.resolve()
        },
        logger
      )
      expect(published).toEqual(ids)
    })
  })
})
