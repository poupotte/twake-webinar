import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { jwtVerify } from 'jose'
import { z } from 'zod'
import {
  joinBody,
  type JoinOutcome,
  type PublicRoom,
  type RoomSettings
} from '@twake-bbb/api-contract'
import {
  actorOf,
  optionalUser,
  requireUser,
  type Deps,
  type ResolveUser,
  type User
} from '../../context.ts'
import { BbbError } from '../../infra/bbb.ts'
import {
  asSystem,
  inTenant,
  meetingRoomTenant,
  publicRoomTenant,
  type Tenant,
  type Tx
} from '../../infra/db.ts'
import { can, decideJoin, relationTo } from '../../domain/permissions.ts'
import { effectiveSettings, FRIENDLY_ID } from '../../domain/rooms.ts'
import {
  emit,
  findRoom,
  findRoomById,
  organizationSettings,
  roomConfiguration,
  userSettings,
  type LoadedRoom,
  type RoomRow
} from '../../store.ts'
import {
  keepRecording,
  setVisibility,
  syncRecordings
} from '../recordings/recordings.ts'
import { roomFacts } from '../rooms/rooms.ts'

const friendlyParams = z.object({ friendlyId: z.string().regex(FRIENDLY_ID) })

function sign(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url')
}

function verify(secret: string, value: string, token: string): boolean {
  const expected = Buffer.from(sign(secret, value))
  const given = Buffer.from(token)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

const callbackBase = (deps: Deps) =>
  (deps.config.CALLBACK_URL ?? deps.config.APP_URL).replace(/\/+$/, '')

/**
 * The tenant of a public request on a room: the room's organization, the
 * one room, and the caller when signed in.
 */
async function publicTenant(
  deps: Deps,
  friendlyId: string,
  user: User | null
): Promise<Tenant | null> {
  const room = await publicRoomTenant(deps.sql, friendlyId)
  if (!room) return null
  return {
    organizationId: room.organizationId,
    userId: user?.identity.userId ?? null,
    email: user?.identity.email ?? null,
    roomId: room.id
  }
}

async function roomSettingsOf(tx: Tx, room: LoadedRoom) {
  const configuration = await roomConfiguration(tx, room.row.org_id)
  const settings = effectiveSettings(room.stored, configuration)
  if (room.row.org_id) {
    const organization = await organizationSettings(tx, room.row.org_id)
    if (!organization.canRecord) settings.record = 'false'
    return { settings, organization }
  }
  return { settings, organization: null }
}

/** Starts the meeting of a room in BBB, as Greenlight's MeetingStarter. */
async function startMeeting(
  deps: Deps,
  tx: Tx,
  room: LoadedRoom,
  settings: RoomSettings,
  starter: User | null
): Promise<string> {
  const { config } = deps
  const row = room.row
  const roomUrl = `${config.APP_URL}/rooms/${row.friendly_id}`
  const joinUrl = `${roomUrl}/join`
  const base = callbackBase(deps)
  const organization = row.org_id
    ? await organizationSettings(tx, row.org_id)
    : null
  const listed = organization?.defaultVisibility
    ? String(
        organization.defaultVisibility === 'Public' ||
          organization.defaultVisibility === 'Public/Protected'
      )
    : 'false'
  const codes = [
    settings.glViewerAccessCode &&
      `Access code: ${settings.glViewerAccessCode}`,
    settings.glModeratorAccessCode &&
      `Moderator access code: ${settings.glModeratorAccessCode}`
  ].filter(Boolean)
  const params: Record<string, string> = {
    name: row.name,
    meetingID: row.meeting_id,
    record: settings.record,
    autoStartRecording: 'false',
    allowStartStopRecording: 'true',
    muteOnStart: settings.muteOnStart,
    guestPolicy: settings.guestPolicy,
    moderatorOnlyMessage: [
      `To invite someone to the meeting, send them this link: ${joinUrl}`,
      ...codes
    ].join('<br>'),
    loginURL: joinUrl,
    logoutURL: joinUrl,
    meetingEndedURL: `${base}/meeting_ended?meeting_id=${encodeURIComponent(row.meeting_id)}&token=${sign(config.CALLBACK_SECRET, `ended:${row.meeting_id}`)}`,
    'meta_bbb-recording-ready-url': `${base}/recording_ready`,
    'meta_bbb-origin': config.ORIGIN_NAME,
    'meta_bbb-origin-version': '0.1.0',
    'meta_bbb-origin-server-name': new URL(config.APP_URL).host,
    'meta_bbb-context-id': row.friendly_id,
    'meta_bbb-context-name': row.name,
    'meta_gl-listed': listed,
    'meta_tenant-id': row.org_id ?? 'b2c'
  }
  const [presentation] = await tx<{ filename: string }[]>`
    select filename from room_presentations where room_id = ${row.id}`
  const expires = String(Date.now() + 15 * 60_000)
  const created = await deps.bbb.create(
    params,
    presentation
      ? {
          url: `${base}/api/presentations/${row.id}?expires=${expires}&token=${sign(config.CALLBACK_SECRET, `presentation:${row.id}:${expires}`)}`,
          filename: presentation.filename
        }
      : null
  )
  const wasOnline = row.online
  await tx`
    update rooms set online = true, last_session = now(),
      create_time = ${created.createTime}
    where id = ${row.id}`
  row.create_time = created.createTime
  if (!wasOnline) {
    await emit(tx, {
      type: 'com.twake.bbb.meeting.started.v1',
      organizationId: row.org_id,
      actorId: starter?.identity.userId ?? null,
      subject: row.id,
      data: {
        room: { id: row.id, friendlyId: row.friendly_id, name: row.name },
        url: joinUrl
      }
    })
  }
  row.online = true
  deps.status.notify(row.id, true)
  return created.createTime
}

async function joinUrlFor(
  deps: Deps,
  tx: Tx,
  room: LoadedRoom,
  settings: RoomSettings,
  person: { user: User | null; name: string; moderator: boolean }
): Promise<string> {
  const user = person.user
  const preferences = user ? await userSettings(tx, user.identity.email) : null
  const params: Record<string, string> = {
    fullName: person.name,
    meetingID: room.row.meeting_id,
    role: person.moderator ? 'MODERATOR' : 'VIEWER',
    userID: user ? user.identity.userId : `guest-${randomUUID()}`,
    redirect: 'true'
  }
  if (room.row.create_time) params.createTime = room.row.create_time
  if (!person.moderator && settings.guestPolicy === 'ASK_MODERATOR') {
    params.guest = 'true'
  }
  if (preferences?.avatar) params.avatarURL = preferences.avatar
  if (preferences?.language) {
    params['userdata-bbb_override_default_locale'] = preferences.language
  }
  if (preferences?.theme === 'dark') {
    params['userdata-bbb_prefer_dark_theme'] = 'true'
  }
  return deps.bbb.joinUrl(params)
}

/**
 * Whether BBB still has the meeting. Its `running` stays false until the first
 * user is in, a few seconds after create: the meeting is joinable already.
 */
async function isRunning(deps: Deps, room: RoomRow): Promise<boolean> {
  try {
    return (await deps.bbb.getMeetingInfo(room.meeting_id)) !== null
  } catch (error) {
    if (error instanceof BbbError) return false
    throw error
  }
}

async function markEnded(deps: Deps, tx: Tx, row: RoomRow, record: boolean) {
  const [ended] = await tx<{ id: string }[]>`
    update rooms set online = false,
      recordings_processing = recordings_processing + ${record ? 1 : 0}
    where id = ${row.id} and online returning id`
  if (!ended) return
  await emit(tx, {
    type: 'com.twake.bbb.meeting.ended.v1',
    organizationId: row.org_id,
    subject: row.id,
    data: { room: { id: row.id, friendlyId: row.friendly_id, name: row.name } }
  })
  deps.status.notify(row.id, false)
}

export function registerMeetings(
  app: FastifyInstance,
  deps: Deps,
  resolve: ResolveUser
) {
  // What the join page shows, for anyone with the link.
  app.get('/api/rooms/:friendlyId/public', async (request, reply) => {
    const params = friendlyParams.safeParse(request.params)
    if (!params.success) return reply.code(404).send({ error: 'not_found' })
    const user = await optionalUser(resolve, request)
    const tenant = await publicTenant(deps, params.data.friendlyId, user)
    if (!tenant) return reply.code(404).send({ error: 'not_found' })
    return inTenant(deps.sql, tenant, async tx => {
      const room = await findRoom(tx, params.data.friendlyId)
      if (!room) return reply.code(404).send({ error: 'not_found' })
      const { settings, organization } = await roomSettingsOf(tx, room)
      const answer: PublicRoom = {
        friendlyId: room.row.friendly_id,
        name: room.row.name,
        ownerName: room.row.owner_name,
        online: room.row.online,
        requireAuthentication: settings.glRequireAuthentication === 'true',
        viewerAccessCode: settings.glViewerAccessCode !== '',
        moderatorAccessCode: settings.glModeratorAccessCode !== '',
        record: settings.record === 'true',
        anyoneCanStart: settings.glAnyoneCanStart === 'true',
        maintenanceBanner: organization?.maintenanceBanner ?? null,
        canStart: can(actorOf(user), roomFacts(room), 'start')
      }
      return answer
    })
  })

  // Starts the meeting from the room page, for those who may.
  app.post('/api/rooms/:friendlyId/start', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const params = friendlyParams.safeParse(request.params)
    if (!params.success) return reply.code(404).send({ error: 'not_found' })
    const outcome = await inTenant(deps.sql, user.tenant, async tx => {
      const room = await findRoom(tx, params.data.friendlyId)
      if (!room || !can(user.actor, roomFacts(room), 'view')) return 404
      if (!can(user.actor, roomFacts(room), 'start')) return 403
      const { settings, organization } = await roomSettingsOf(tx, room)
      if (organization?.blocked) return 423
      if (!room.row.online || !(await isRunning(deps, room.row))) {
        await startMeeting(deps, tx, room, settings, user)
      }
      const preferences = await userSettings(tx, user.identity.email)
      return {
        status: 'joined' as const,
        url: await joinUrlFor(deps, tx, room, settings, {
          user,
          name: preferences?.name || user.identity.name || user.identity.email,
          moderator: true
        })
      }
    })
    if (outcome === 404) return reply.code(404).send({ error: 'not_found' })
    if (outcome === 403) return reply.code(403).send({ error: 'forbidden' })
    if (outcome === 423)
      return reply.code(423).send({ error: 'organization_blocked' })
    return outcome
  })

  // The join form of the room link, with or without a login.
  app.post(
    '/api/rooms/:friendlyId/join',
    {
      config: {
        rateLimit: {
          max: deps.config.JOIN_RATE_PER_MINUTE,
          timeWindow: 60_000,
          keyGenerator: (request: FastifyRequest) =>
            `join:${request.ip}:${(request.params as { friendlyId?: string }).friendlyId ?? ''}`
        }
      }
    },
    async (request, reply) => {
      const params = friendlyParams.safeParse(request.params)
      const body = joinBody.safeParse(request.body ?? {})
      if (!params.success) return reply.code(404).send({ error: 'not_found' })
      if (!body.success)
        return reply.code(400).send({ error: 'invalid_request' })
      const user = await optionalUser(resolve, request)
      const tenant = await publicTenant(deps, params.data.friendlyId, user)
      if (!tenant) return reply.code(404).send({ error: 'not_found' })
      const outcome: JoinOutcome | 404 = await inTenant(
        deps.sql,
        tenant,
        async tx => {
          const room = await findRoom(tx, params.data.friendlyId)
          if (!room) return 404
          const { settings, organization } = await roomSettingsOf(tx, room)
          const actor = actorOf(user)
          const decision = decideJoin(
            actor,
            roomFacts(room),
            settings,
            body.data.accessCode
          )
          if (!decision.allowed)
            return { status: 'refused', reason: decision.reason }
          const relation = relationTo(actor, roomFacts(room))
          if (
            settings.record === 'true' &&
            relation === 'none' &&
            !body.data.recordingConsent
          ) {
            return { status: 'refused', reason: 'recording_consent' }
          }
          const preferences = user
            ? await userSettings(tx, user.identity.email)
            : null
          const name = user
            ? preferences?.name || user.identity.name || user.identity.email
            : body.data.name
          if (!name) return { status: 'refused', reason: 'name_required' }
          // Asked even when the room looks offline: a meeting another instance
          // or BBB itself started is joined rather than created again
          const running = await isRunning(deps, room.row)
          if (!running) {
            if (room.row.online) await markEnded(deps, tx, room.row, false)
            if (!decision.mayStart) return { status: 'waiting' }
            if (organization?.blocked)
              return { status: 'refused', reason: 'organization_blocked' }
            await startMeeting(deps, tx, room, settings, user)
          }
          return {
            status: 'joined',
            url: await joinUrlFor(deps, tx, room, settings, {
              user,
              name,
              moderator: decision.moderator
            })
          }
        }
      )
      if (outcome === 404) return reply.code(404).send({ error: 'not_found' })
      return outcome
    }
  )

  // The waiting page listens here: one event when the meeting starts.
  app.get('/api/rooms/:friendlyId/stream', async (request, reply) => {
    const params = friendlyParams.safeParse(request.params)
    if (!params.success) return reply.code(404).send({ error: 'not_found' })
    const room = await publicRoomTenant(deps.sql, params.data.friendlyId)
    if (!room) return reply.code(404).send({ error: 'not_found' })
    reply.hijack()
    const out = reply.raw
    out.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      connection: 'keep-alive',
      'x-accel-buffering': 'no'
    })
    const send = (online: boolean) =>
      out.write(`event: status\ndata: ${JSON.stringify({ online })}\n\n`)
    const unsubscribe = deps.status.subscribe(room.id, send)
    const keepAlive = setInterval(() => out.write(': ping\n\n'), 25_000)
    request.raw.once('close', () => {
      clearInterval(keepAlive)
      unsubscribe()
    })
    out.write('retry: 5000\n\n')
  })

  // BBB fetches the presentation here, with a link signed for 15 minutes.
  app.get('/api/presentations/:roomId', async (request, reply) => {
    const params = z.object({ roomId: z.uuid() }).safeParse(request.params)
    const query = z
      .object({ expires: z.string().regex(/^\d+$/), token: z.string().min(1) })
      .safeParse(request.query)
    if (!params.success || !query.success) return reply.code(404).send()
    const { roomId } = params.data
    const { expires, token } = query.data
    if (
      Number(expires) < Date.now() ||
      !verify(
        deps.config.CALLBACK_SECRET,
        `presentation:${roomId}:${expires}`,
        token
      )
    ) {
      return reply.code(403).send()
    }
    const [file] = await asSystem(
      deps.sql,
      tx =>
        tx<{ filename: string; content_type: string; data: Buffer }[]>`
        select filename, content_type, data from room_presentations
        where room_id = ${roomId}`
    )
    if (!file) return reply.code(404).send()
    return reply
      .header('content-type', file.content_type)
      .header(
        'content-disposition',
        `attachment; filename="${encodeURIComponent(file.filename)}"`
      )
      .send(file.data)
  })

  // BBB calls this when the meeting ends: the path and scheme of Greenlight.
  app.get('/meeting_ended', async (request, reply) => {
    const query = z
      .object({
        meeting_id: z.string().min(1).max(100),
        token: z.string().min(1)
      })
      .safeParse(request.query)
    if (!query.success) return reply.code(400).send()
    const { meeting_id: meetingId, token } = query.data
    if (!verify(deps.config.CALLBACK_SECRET, `ended:${meetingId}`, token)) {
      return reply.code(403).send()
    }
    const tenant = await meetingRoomTenant(deps.sql, meetingId)
    if (!tenant) return reply.code(404).send()
    await inTenant(
      deps.sql,
      {
        organizationId: tenant.organizationId,
        userId: null,
        email: null,
        roomId: tenant.id
      },
      async tx => {
        const room = await findRoomById(tx, tenant.id)
        if (!room) return
        const { settings } = await roomSettingsOf(tx, room)
        await markEnded(deps, tx, room.row, settings.record === 'true')
      }
    )
    return reply.code(200).send()
  })

  // BBB posts here once a recording is processed, with a JWT signed with
  // its secret, as Greenlight receives it.
  app.post('/recording_ready', async (request, reply) => {
    const body = (typeof request.body === 'object' && request.body) || {}
    const signed = (body as { signed_parameters?: unknown }).signed_parameters
    if (typeof signed !== 'string') return reply.code(400).send()
    let claims: Record<string, unknown>
    try {
      const { payload } = await jwtVerify(
        signed,
        new TextEncoder().encode(deps.config.BBB_SECRET),
        { algorithms: ['HS256', 'HS512'] }
      )
      claims = payload
    } catch (error) {
      request.log.warn({ err: error }, 'recording_ready refused')
      return reply.code(401).send()
    }
    if (
      typeof claims.meeting_id !== 'string' ||
      typeof claims.record_id !== 'string'
    ) {
      return reply.code(400).send()
    }
    const recordId = claims.record_id
    const tenant = await meetingRoomTenant(deps.sql, claims.meeting_id)
    if (!tenant) return reply.code(404).send()
    await inTenant(
      deps.sql,
      {
        organizationId: tenant.organizationId,
        userId: null,
        email: null,
        roomId: tenant.id
      },
      async tx => {
        const room = await findRoomById(tx, tenant.id)
        if (!room) return
        const [recording] = await deps.bbb.getRecordings({ recordId })
        if (!recording) return
        const [known] = await tx<{ record_id: string }[]>`
          select record_id from recordings where record_id = ${recordId}`
        await keepRecording(tx, room.row, recording)
        await tx`update rooms set recordings_processing =
          greatest(recordings_processing - 1, 0) where id = ${room.row.id}`
        if (known) return
        // A new recording takes the organization's default visibility.
        if (room.row.org_id) {
          const organization = await organizationSettings(tx, room.row.org_id)
          if (organization.defaultVisibility !== 'Published') {
            await setVisibility(deps, recordId, organization.defaultVisibility)
            await tx`update recordings set visibility = ${organization.defaultVisibility}
              where record_id = ${recordId}`
          }
        }
        await emit(tx, {
          type: 'com.twake.bbb.recording.ready.v1',
          organizationId: room.row.org_id,
          subject: recordId,
          data: {
            recording: { id: recordId, name: recording.name || room.row.name },
            room: {
              id: room.row.id,
              friendlyId: room.row.friendly_id,
              name: room.row.name
            },
            url: `${deps.config.APP_URL}/rooms/${room.row.friendly_id}`,
            recipients: [
              {
                uuid: room.row.owner_id,
                email: room.row.owner_email,
                reason: 'owner'
              }
            ]
          }
        })
      }
    )
    return reply.code(200).send()
  })
}

/**
 * A missed meeting_ended leaves a room marked as running: every room marked
 * so is checked against BBB, as Greenlight's poller does, and the recordings
 * still processing are read again.
 */
export function startPoller(deps: Deps): () => void {
  const run = async () => {
    const rooms = await asSystem(
      deps.sql,
      tx =>
        tx<
          RoomRow[]
        >`select * from rooms where online or recordings_processing > 0`
    )
    for (const row of rooms) {
      const tenant: Tenant = {
        organizationId: row.org_id,
        userId: null,
        email: null,
        roomId: row.id
      }
      await inTenant(deps.sql, tenant, async tx => {
        if (row.online && !(await isRunning(deps, row))) {
          const room = await findRoomById(tx, row.id)
          if (room) {
            const { settings } = await roomSettingsOf(tx, room)
            await markEnded(deps, tx, row, settings.record === 'true')
          }
        }
        if (row.recordings_processing > 0) {
          await syncRecordings(deps, tx, row)
          // A meeting that recorded nothing never sends recording_ready.
          await tx`update rooms set recordings_processing = 0
            where id = ${row.id} and not online
              and last_session < now() - interval '3 hours'`
        }
      })
    }
  }
  const timer = setInterval(() => {
    run().catch((error: unknown) => {
      deps.logger.warn({ err: error }, 'meeting poll failed')
    })
  }, deps.config.POLL_SECONDS * 1000)
  timer.unref()
  return () => {
    clearInterval(timer)
  }
}
