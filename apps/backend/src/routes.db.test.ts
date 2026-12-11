// The routes against a real PostgreSQL, with the serving role and fakes of BBB
// and the SSO: RLS_DATABASE_URL=postgres://twake_webinar:...@host/db. The cases
// run in order, as one story, with organizations and people of their own, and
// remove their rows.
import { createHmac, randomUUID } from 'node:crypto'
import { SignJWT } from 'jose'
import { pino } from 'pino'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type {
  Me,
  OrganizationSettings,
  PublicRoom,
  Recording,
  Room,
  RoomDetails
} from '@twake-webinar/api-contract'
import { buildApp } from './app.ts'
import type { Identity } from './auth.ts'
import { loadConfig } from './config.ts'
import type { Deps } from './context.ts'
import { parkIn } from './events/parking.ts'
import { platformRoutes } from './events/platform.ts'
import { createMessageHandler } from './events/router.ts'
import type { Bbb, BbbRecording } from './infra/bbb.ts'
import { connect } from './infra/db.ts'
import { createStatusHub } from './status.ts'

const url = process.env.RLS_DATABASE_URL
// Vitest still collects a skipped suite: nothing connects to this one.
const database = url ?? 'postgres://localhost/skipped'
const logger = pino({ level: 'silent' })
const CALLBACK_SECRET = 'c'.repeat(32)
const BBB_SECRET = 'b'.repeat(32)

const sign = (value: string) =>
  createHmac('sha256', CALLBACK_SECRET).update(value).digest('base64url')

function person(
  name: string,
  organizationId: string | null,
  role: Identity['organizationRole'] = null
): Identity {
  return {
    subject: name,
    userId: randomUUID(),
    email: `${name}-${randomUUID().slice(0, 8)}@test.example`,
    name,
    sessionId: `sid-${randomUUID()}`,
    expiresAt: new Date(Date.now() + 3600_000),
    organizationId,
    organizationRole: role
  }
}

// BBB as far as the app sees it: meetings that run once created, and the
// recordings a test puts there.
function fakeBbb() {
  const running = new Set<string>()
  const recordings: BbbRecording[] = []
  const presentations: (string | null)[] = []
  const bbb: Bbb = {
    create: (params, presentation) => {
      running.add(params.meetingID ?? '')
      presentations.push(presentation?.filename ?? null)
      return Promise.resolve({ createTime: '1765270000000' })
    },
    joinUrl: params =>
      `https://bbb.test/join?${new URLSearchParams(params).toString()}`,
    isMeetingRunning: meetingId => Promise.resolve(running.has(meetingId)),
    getMeetingInfo: meetingId =>
      Promise.resolve(
        running.has(meetingId)
          ? { running: true, participantCount: 2, createTime: '1765270000000' }
          : null
      ),
    getRecordings: query =>
      Promise.resolve(
        recordings.filter(
          recording =>
            (!query.meetingId || recording.meetingId === query.meetingId) &&
            (!query.recordId || recording.recordId === query.recordId)
        )
      ),
    publishRecordings: () => Promise.resolve(),
    updateRecordings: () => Promise.resolve(),
    deleteRecordings: recordId => {
      const index = recordings.findIndex(r => r.recordId === recordId)
      if (index >= 0) recordings.splice(index, 1)
      return Promise.resolve()
    },
    fileSize: () => Promise.resolve(1234)
  }
  return { bbb, running, recordings, presentations }
}

describe.skipIf(!url)('the routes against PostgreSQL', () => {
  const db = connect(database, 4)
  // Checks the rows the routes leave, as system work.
  const raw = postgres(database, { max: 1, onnotice: () => undefined })
  const asSystemRaw = <T>(work: (tx: postgres.TransactionSql) => Promise<T>) =>
    raw.begin(async tx => {
      await tx`select set_config('app.system', 'on', true)`
      return work(tx)
    }) as Promise<T>

  const orgA = `org-a-${randomUUID()}`
  const orgB = `org-b-${randomUUID()}`
  const alice = person('alice', orgA, 'admin')
  const bob = person('bob', orgA, 'member')
  const dan = person('dan', orgA, 'member')
  const erin = person('erin', orgA, 'member')
  const carol = person('carol', null)
  const people = [alice, bob, dan, erin, carol]
  const tokens = new Map(people.map(p => [`token-${p.subject}`, p]))
  const fake = fakeBbb()
  const config = loadConfig({
    APP_URL: 'https://bbb-app.test',
    DATABASE_URL: database,
    RABBITMQ_URL: 'amqp://unused',
    OIDC_ISSUER: 'https://sso.test',
    OIDC_CLIENT_ID: 'backend',
    OIDC_CLIENT_SECRET: 'secret',
    OIDC_AUDIENCE: 'frontend',
    BBB_URL: 'https://bbb.test/bigbluebutton',
    BBB_SECRET,
    CALLBACK_SECRET,
    B2C_ROOM_LIMIT: '1'
  })
  const status = createStatusHub({
    logger,
    check: () => Promise.resolve(false),
    intervalMs: 3600_000
  })
  const deps: Deps = {
    db,
    bbb: fake.bbb,
    config,
    logger,
    authenticate: token => Promise.resolve(tokens.get(token) ?? null),
    provider: {
      identify: () => Promise.resolve(null),
      verifyLogoutToken: token => Promise.resolve(`sid-${token}`)
    },
    contacts: null,
    status,
    isReady: () => Promise.resolve(true),
    isAlive: () => true
  }
  const handle = createMessageHandler({
    db,
    routes: platformRoutes(deps),
    park: parkIn(db),
    logger
  })
  let app: Awaited<ReturnType<typeof buildApp>>

  beforeAll(async () => {
    app = await buildApp(deps)
  })

  afterAll(async () => {
    await app.close()
    status.close()
    const organizations = [orgA, orgB]
    const emails = people.map(p => p.email)
    await asSystemRaw(async tx => {
      await tx`delete from rooms where org_id = any(${organizations})
        or owner_id = ${carol.userId}`
      await tx`delete from org_settings where org_id = any(${organizations})`
      await tx`delete from org_room_configuration where org_id = any(${organizations})`
      await tx`delete from org_members where org_id = any(${organizations})`
      await tx`delete from user_settings where email = any(${emails})`
      await tx`delete from imported_rooms where owner_email = any(${emails})`
      await tx`delete from outbox where org_id = any(${organizations})
        or event->>'twakeactorid' = ${carol.userId}`
      await tx`delete from last_changes where object like any(${[
        ...organizations.map(o => `organization:${o}:%`),
        ...people.map(p => `user:${p.userId}:%`),
        ...emails.map(email => `email:${email}:%`)
      ]})`
      await tx`delete from processed_events where id like 'routes-%'`
    })
    await raw`delete from revoked_sessions where session_id = 'sid-logout-test'`
    await raw.end()
    await db.$client.end()
  })

  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller names the body it expects
  const call = async <T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    who: Identity | null,
    body?: unknown,
    headers: Record<string, string> = {}
  ) => {
    const response = await app.inject({
      method,
      url: path,
      headers: {
        ...(who ? { authorization: `Bearer token-${who.subject}` } : {}),
        ...headers
      },
      ...(body === undefined
        ? {}
        : { payload: body as Record<string, unknown> | Buffer })
    })
    return {
      status: response.statusCode,
      body: (response.body ? response.json() : null) as T
    }
  }

  const events = (subject: string) =>
    asSystemRaw(
      tx => tx<{ type: string; org_id: string | null }[]>`
        select event->>'type' as type, org_id from outbox
        where event->>'subject' = ${subject} order by id`
    )

  let room: Room
  let path: string

  it('tells a person who they are, and records them as a member', async () => {
    const me = await call<Me>('GET', '/api/me', alice)
    expect(me.status).toBe(200)
    expect(me.body).toMatchObject({
      userId: alice.userId,
      email: alice.email,
      organizationId: orgA,
      role: 'admin',
      isAdmin: true,
      limits: { roomLimit: null, canRecord: true, shareRooms: true }
    })
    for (const member of [bob, dan]) {
      expect((await call('GET', '/api/me', member)).status).toBe(200)
    }
    const members = await asSystemRaw(
      tx => tx<{ email: string; role: string }[]>`
        select email, role from org_members where org_id = ${orgA} order by email`
    )
    expect(members).toEqual(
      [alice, bob, dan]
        .map(p => ({ email: p.email, role: p.organizationRole }))
        .sort((a, b) => a.email.localeCompare(b.email))
    )
  })

  it('creates, lists, renames and configures a room', async () => {
    const created = await call<Room>('POST', '/api/rooms', alice, {
      name: 'Weekly'
    })
    expect(created.status).toBe(201)
    room = created.body
    path = `/api/rooms/${room.friendlyId}`
    expect(room).toMatchObject({
      name: 'Weekly',
      access: 'owner',
      online: false,
      owner: { userId: alice.userId, email: alice.email, name: 'alice' },
      lastSession: null,
      recordingsProcessing: 0,
      presentation: null
    })

    expect((await call('PATCH', path, alice, { name: 'Daily' })).body).toEqual({
      ok: true
    })
    const settings = await call<RoomDetails['settings']>(
      'PUT',
      `${path}/settings`,
      alice,
      { name: 'muteOnStart', value: 'true' }
    )
    expect(settings.body.muteOnStart).toBe('true')
    const code = await call<{ code: string }>(
      'POST',
      `${path}/access-codes/glViewerAccessCode`,
      alice
    )
    expect(code.body.code).toMatch(/^[a-z0-9]{6}$/)

    const details = await call<RoomDetails>('GET', path, alice)
    expect(details.body).toMatchObject({
      name: 'Daily',
      access: 'owner',
      participants: null,
      members: [],
      invites: []
    })
    expect(details.body.settings).toMatchObject({
      muteOnStart: 'true',
      glViewerAccessCode: code.body.code,
      record: 'false'
    })
    const list = await call<{ rooms: Room[] }>('GET', '/api/rooms', alice)
    expect(list.body.rooms.map(r => [r.friendlyId, r.access])).toEqual([
      [room.friendlyId, 'owner']
    ])
  })

  it('hides a room from another organization and a person outside it', async () => {
    const stranger = person('stranger', orgB, 'admin')
    tokens.set('token-stranger', stranger)
    expect((await call('GET', path, stranger)).status).toBe(404)
    expect((await call('GET', path, bob)).status).toBe(404)
  })

  it('shares a room with a member, and with an email that signs in later', async () => {
    const shared = await call<{
      members: { email: string }[]
      invites: string[]
      added: string[]
    }>('POST', `${path}/members`, alice, {
      emails: [bob.email.toUpperCase(), erin.email, alice.email]
    })
    expect(shared.status).toBe(200)
    expect(shared.body.members.map(m => m.email)).toEqual([bob.email])
    expect(shared.body.invites).toEqual([erin.email])
    expect(shared.body.added).toEqual([bob.email, erin.email])
    expect(await events(room.id)).toEqual([
      { type: 'com.twake.bbb.room.shared.v1', org_id: orgA }
    ])

    const bobs = await call<{ rooms: Room[] }>('GET', '/api/rooms', bob)
    expect(bobs.body.rooms.map(r => [r.friendlyId, r.access])).toEqual([
      [room.friendlyId, 'shared']
    ])

    // erin's first request claims the invite
    const erins = await call<{ rooms: Room[] }>('GET', '/api/rooms', erin)
    expect(erins.body.rooms.map(r => r.friendlyId)).toEqual([room.friendlyId])
    const details = await call<RoomDetails>('GET', path, alice)
    expect(details.body.members.map(m => m.email).sort()).toEqual(
      [bob.email, erin.email].sort()
    )
    expect(details.body.invites).toEqual([])
    expect((await events(room.id)).map(e => e.type)).toEqual([
      'com.twake.bbb.room.shared.v1',
      'com.twake.bbb.room.shared.v1'
    ])
    // Both open the room where a member sees it
    expect(
      await asSystemRaw(
        tx => tx<{ url: string }[]>`
          select event->'data'->>'url' as url from outbox
          where event->>'subject' = ${room.id} order by id`
      )
    ).toEqual([
      { url: `https://bbb-app.test/shared/${room.friendlyId}` },
      { url: `https://bbb-app.test/shared/${room.friendlyId}` }
    ])

    const found = await call<{ people: { email: string }[] }>(
      'GET',
      // Not a prefix of the random hex suffix of the other addresses
      '/api/people?q=dan',
      alice
    )
    expect(found.body.people.map(p => p.email)).toEqual([dan.email])
  })

  it('stores a presentation and gives it to BBB with a signed link', async () => {
    const pdf = Buffer.from('%PDF-1.4 slides')
    const uploaded = await call<{ filename: string }>(
      'PUT',
      `${path}/presentation?filename=slides.pdf`,
      alice,
      pdf,
      { 'content-type': 'application/pdf' }
    )
    expect(uploaded.body).toEqual({ filename: 'slides.pdf' })
    expect((await call<RoomDetails>('GET', path, alice)).body).toMatchObject({
      presentation: {
        filename: 'slides.pdf',
        bytes: pdf.length,
        uploadedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) as string
      }
    })
    const expires = String(Date.now() + 60_000)
    const file = await app.inject({
      method: 'GET',
      url: `/api/presentations/${room.id}?expires=${expires}&token=${sign(`presentation:${room.id}:${expires}`)}`
    })
    expect(file.statusCode).toBe(200)
    expect(file.headers['content-type']).toBe('application/pdf')
    expect(file.rawPayload.equals(pdf)).toBe(true)
  })

  it('gives the presentation to those who can see the room', async () => {
    const own = await app.inject({
      method: 'GET',
      url: `${path}/presentation`,
      headers: { authorization: `Bearer token-${alice.subject}` }
    })
    expect(own.statusCode).toBe(200)
    expect(own.headers['content-type']).toBe('application/pdf')
    expect(own.headers['x-content-type-options']).toBe('nosniff')
    expect(own.rawPayload.toString()).toBe('%PDF-1.4 slides')
    expect((await call('GET', `${path}/presentation`, carol)).status).toBe(404)
    expect((await call('GET', `${path}/presentation`, null)).status).toBe(401)
  })

  it('starts the meeting and lets a guest with the code join', async () => {
    const started = await call<{ status: string; url: string }>(
      'POST',
      `${path}/start`,
      alice
    )
    expect(started.body.status).toBe('joined')
    expect(new URL(started.body.url).searchParams.get('role')).toBe('MODERATOR')
    expect(fake.presentations).toEqual(['slides.pdf'])
    expect((await events(room.id)).map(e => e.type)).toContain(
      'com.twake.bbb.meeting.started.v1'
    )

    const shown = await call<PublicRoom>('GET', `${path}/public`, null)
    expect(shown.body).toMatchObject({
      name: 'Daily',
      ownerName: 'alice',
      online: true,
      viewerAccessCode: true,
      canStart: false
    })
    const refused = await call('POST', `${path}/join`, null, { name: 'Guest' })
    expect(refused.body).toEqual({ status: 'refused', reason: 'access_code' })
    const details = await call<RoomDetails>('GET', path, alice)
    const joined = await call<{ status: string; url: string }>(
      'POST',
      `${path}/join`,
      null,
      { name: 'Guest', accessCode: details.body.settings.glViewerAccessCode }
    )
    expect(joined.body.status).toBe('joined')
    expect(new URL(joined.body.url).searchParams.get('fullName')).toBe('Guest')
    expect(details.body.online).toBe(true)
    expect(details.body.participants).toBe(2)
    const list = await call<{ rooms: Room[] }>('GET', '/api/rooms', alice)
    expect(
      list.body.rooms.find(listed => listed.friendlyId === room.friendlyId)
    ).toMatchObject({ online: true, participants: 2 })
  })

  it('ends the meeting on the callback of BBB', async () => {
    const [row] = await asSystemRaw(
      tx => tx<{ meeting_id: string }[]>`
        select meeting_id from rooms where id = ${room.id}`
    )
    const meetingId = row?.meeting_id ?? ''
    fake.running.delete(meetingId)
    const ended = await app.inject({
      method: 'GET',
      url: `/meeting_ended?meeting_id=${meetingId}&token=${sign(`ended:${meetingId}`)}`
    })
    expect(ended.statusCode).toBe(200)
    const after = await call<RoomDetails>('GET', path, alice)
    expect(after.body.online).toBe(false)
    expect(after.body.lastSession).not.toBeNull()
    expect((await events(room.id)).map(e => e.type)).toContain(
      'com.twake.bbb.meeting.ended.v1'
    )

    // A recording comes in.
    fake.recordings.push({
      recordId: `rec-${randomUUID()}`,
      meetingId,
      name: '',
      published: true,
      protected: false,
      metadata: {},
      startTime: new Date('2026-12-09T10:00:00Z'),
      endTime: new Date('2026-12-09T11:00:00Z'),
      participants: 3,
      formats: [
        {
          type: 'presentation',
          url: 'https://bbb.test/playback/presentation/2.3/x',
          lengthMinutes: 58
        },
        {
          type: 'video',
          url: 'https://bbb.test/playback/video/x/',
          lengthMinutes: 60
        }
      ]
    })
    const token = await new SignJWT({
      meeting_id: meetingId,
      record_id: fake.recordings[0]?.recordId
    })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(new TextEncoder().encode(BBB_SECRET))
    const ready = await call('POST', '/recording_ready', null, {
      signed_parameters: token
    })
    expect(ready.status).toBe(200)
  })

  it('lists, changes and serves the recordings', async () => {
    const recordId = fake.recordings[0]?.recordId ?? ''
    const listed = await call<{ recordings: Recording[] }>(
      'GET',
      `${path}/recordings`,
      bob
    )
    expect(listed.body.recordings).toEqual([
      {
        recordId,
        name: 'Daily',
        visibility: 'Published',
        lengthMinutes: 60,
        participants: 3,
        recordedAt: '2026-12-09T10:00:00.000Z',
        formats: [
          {
            type: 'presentation',
            url: 'https://bbb.test/playback/presentation/2.3/x'
          },
          { type: 'video', url: 'https://bbb.test/playback/video/x/' }
        ],
        room: { friendlyId: room.friendlyId, name: 'Daily' }
      }
    ])
    expect((await events(recordId)).map(e => e.type)).toEqual([
      'com.twake.bbb.recording.ready.v1'
    ])
    // Its link opens the recordings tab of the room's page
    expect(
      await asSystemRaw(
        tx => tx<{ url: string }[]>`
          select event->'data'->>'url' as url from outbox
          where event->>'subject' = ${recordId}`
      )
    ).toEqual([
      { url: `https://bbb-app.test/rooms/${room.friendlyId}/recordings` }
    ])

    const changed = await call<Recording>(
      'PATCH',
      `/api/recordings/${recordId}`,
      alice,
      { visibility: 'Public', name: 'Kickoff' }
    )
    expect(changed.body).toMatchObject({
      visibility: 'Public',
      name: 'Kickoff'
    })
    const publicOnes = await call<{ recordings: Recording[] }>(
      'GET',
      `${path}/public-recordings`,
      null
    )
    expect(publicOnes.body.recordings.map(r => r.recordId)).toEqual([recordId])
    const mine = await call<{ recordings: Recording[] }>(
      'GET',
      '/api/recordings?q=kick',
      erin
    )
    expect(mine.body.recordings.map(r => r.name)).toEqual(['Kickoff'])
    const file = await call('GET', `/api/recordings/${recordId}/file`, bob)
    expect(file.body).toEqual({
      url: 'https://bbb.test/playback/video/x/video-0.m4v',
      size: 1234
    })

    const resynced = await call<{ count: number }>(
      'POST',
      `${path}/recordings/resync`,
      alice
    )
    expect(resynced.body).toEqual({ count: 1 })
  })

  it('lets the admin see and configure the organization', async () => {
    const rooms = await call<{ rooms: Room[] }>(
      'GET',
      '/api/admin/rooms?q=dai',
      alice
    )
    expect(rooms.body.rooms.map(r => [r.friendlyId, r.access])).toEqual([
      [room.friendlyId, 'owner']
    ])
    const recordings = await call<{ recordings: Recording[] }>(
      'GET',
      '/api/admin/recordings?q=daily',
      alice
    )
    // The resync took the name and visibility of BBB back
    expect(recordings.body.recordings.map(r => [r.name, r.visibility])).toEqual(
      [['Daily', 'Published']]
    )
    expect((await call('GET', '/api/admin/rooms', bob)).status).toBe(403)

    const settings: OrganizationSettings = {
      shareRooms: false,
      presentationUpload: true,
      defaultVisibility: 'Unpublished',
      roomLimit: 1,
      canRecord: true,
      allowedVisibilities: ['Published', 'Unpublished']
    }
    expect(
      (await call('PUT', '/api/admin/settings', alice, settings)).body
    ).toEqual(settings)
    expect((await call('GET', '/api/admin/settings', alice)).body).toEqual(
      settings
    )
    const configuration = await call<Record<string, string>>(
      'PUT',
      '/api/admin/room-configuration',
      alice,
      { name: 'record', value: 'true' }
    )
    expect(configuration.body.record).toBe('true')
    // The organization allows one room per person, alice has hers
    expect(
      (await call('POST', '/api/rooms', alice, { name: 'Second' })).status
    ).toBe(409)
  })

  it('keeps a B2C room to its owner and limits their rooms', async () => {
    const created = await call<Room>('POST', '/api/rooms', carol, {
      name: 'Mine'
    })
    expect(created.status).toBe(201)
    expect(
      (await call('POST', '/api/rooms', carol, { name: 'Again' })).status
    ).toBe(409)
    expect(
      (await call('GET', `/api/rooms/${created.body.friendlyId}`, alice)).status
    ).toBe(404)
    const deleted = await call(
      'DELETE',
      `/api/rooms/${created.body.friendlyId}`,
      carol
    )
    expect(deleted.status).toBe(204)
  })

  it('gives an imported room to its owner at their first sign-in', async () => {
    const owner = person('frank', orgA, 'member')
    tokens.set('token-frank', owner)
    const friendlyId = 'imp-ort-edr-oom'
    await asSystemRaw(
      tx => tx`insert into imported_rooms (friendly_id, meeting_id, owner_email,
          name, created_at, settings, shared_emails, presentation_filename,
          presentation_content_type, presentation)
        values (${friendlyId}, ${`meeting-${randomUUID()}`}, ${owner.email},
          'Imported', '2025-01-02T03:04:05Z', ${tx.json({ muteOnStart: 'true' })},
          ${tx.json([bob.email])}, 'old.pdf', 'application/pdf',
          ${Buffer.from('old')})`
    )
    const rooms = await call<{ rooms: Room[] }>('GET', '/api/rooms', owner)
    expect(rooms.body.rooms).toMatchObject([
      {
        friendlyId,
        name: 'Imported',
        access: 'owner',
        createdAt: '2025-01-02T03:04:05.000Z',
        presentation: { filename: 'old.pdf' }
      }
    ])
    const details = await call<RoomDetails>(
      'GET',
      `/api/rooms/${friendlyId}`,
      owner
    )
    expect(details.body.settings.muteOnStart).toBe('true')
    expect(details.body.invites).toEqual([bob.email])
  })

  it('applies the platform events to the copy', async () => {
    const at = (minute: number) =>
      new Date(Date.UTC(2026, 11, 9, 10, minute)).toISOString()
    const message = (routingKey: string, body: Record<string, unknown>) => ({
      exchange: 'test',
      routingKey,
      messageId: `routes-${randomUUID()}`,
      body
    })
    expect(
      await handle(
        message('user.settings.updated', {
          version: 3,
          payload: {
            email: alice.email.toUpperCase(),
            language: 'fr',
            theme: 'dark',
            display_name: 'Alice A.'
          }
        })
      )
    ).toBe('handled')
    // An older version is ignored
    await handle(
      message('user.settings.updated', {
        version: 2,
        payload: { email: alice.email, language: 'de' }
      })
    )
    expect((await call<Me>('GET', '/api/me', alice)).body).toMatchObject({
      name: 'Alice A.',
      language: 'fr',
      theme: 'dark'
    })

    await handle(
      message('b2b.member.role.changed', {
        organizationId: orgA,
        uuid: bob.userId,
        newRole: 'admin',
        timestamp: at(1)
      })
    )
    expect((await call<Me>('GET', '/api/me', bob)).body.role).toBe('admin')
    await handle(
      message('b2b.member.disabled', {
        organizationId: orgA,
        internalEmail: dan.email,
        timestamp: at(2)
      })
    )
    expect((await call('GET', '/api/me', dan)).status).toBe(401)

    await handle(
      message('organization.blocked', {
        organizationId: orgA,
        timestamp: at(3)
      })
    )
    expect((await call('POST', `${path}/start`, alice)).status).toBe(423)
    await handle(
      message('organization.unblocked', {
        organizationId: orgA,
        timestamp: at(4)
      })
    )

    await handle(
      message('domain.user.deleted', {
        organizationId: orgA,
        uuid: erin.userId,
        internalEmail: erin.email,
        timestamp: at(5)
      })
    )
    const details = await call<RoomDetails>('GET', path, alice)
    expect(details.body.members.map(m => m.email)).toEqual([bob.email])
  })

  it('removes a member, the presentation, a recording, then the room', async () => {
    expect(
      (await call('DELETE', `${path}/members/${bob.userId}`, alice)).status
    ).toBe(204)
    expect((await call('DELETE', `${path}/presentation`, alice)).status).toBe(
      204
    )
    const recordId = fake.recordings[0]?.recordId ?? ''
    expect(
      (await call('DELETE', `/api/recordings/${recordId}`, alice)).status
    ).toBe(204)
    expect((await call('DELETE', path, alice)).status).toBe(204)
    expect((await call('GET', path, alice)).status).toBe(404)
    const left = await asSystemRaw(
      tx => tx`select 1 from room_settings where room_id = ${room.id}
        union all select 1 from recordings where room_id = ${room.id}`
    )
    expect(left).toHaveLength(0)
  })

  it('records a back-channel logout', async () => {
    const logout = await call('POST', '/api/auth/backchannel-logout', null, {
      logout_token: 'logout-test'
    })
    expect(logout.status).toBe(200)
    expect(
      await raw`select 1 from revoked_sessions where session_id = 'sid-logout-test'`
    ).toHaveLength(1)
  })

  it('deletes an organization with its rooms', async () => {
    await handle({
      exchange: 'test',
      routingKey: 'domain.organization.deleted',
      messageId: `routes-${randomUUID()}`,
      body: { organizationId: orgA }
    })
    const left = await asSystemRaw(
      tx => tx`select 1 from rooms where org_id = ${orgA}
        union all select 1 from org_members where org_id = ${orgA}
        union all select 1 from org_settings where org_id = ${orgA}`
    )
    expect(left).toHaveLength(0)
  })
})
