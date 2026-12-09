import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import {
  recordingUpdateBody,
  type RecordingFile,
  type Visibility
} from '@twake-bbb/api-contract'
import {
  actorOf,
  requireUser,
  type Deps,
  type ResolveUser
} from '../../context.ts'
import type { BbbRecording } from '../../infra/bbb.ts'
import { inTenant, publicRoomTenant, type Tx } from '../../infra/db.ts'
import { can } from '../../domain/permissions.ts'
import {
  bbbStateOf,
  FRIENDLY_ID,
  isPublicVisibility,
  videoFileUrl,
  visibilityOf
} from '../../domain/rooms.ts'
import {
  findRoomById,
  organizationSettings,
  recordingOf,
  type RecordingRow,
  type RoomRow
} from '../../store.ts'
import { roomFacts, withRoom } from '../rooms/rooms.ts'

const visibilityOfBbb = (recording: BbbRecording): Visibility =>
  visibilityOf({
    published: recording.published,
    protected: recording.protected,
    listed: recording.metadata['gl-listed'] === 'true'
  })

/** Stores what BBB holds about one recording of the room. */
export async function keepRecording(
  tx: Tx,
  room: RoomRow,
  recording: BbbRecording
): Promise<Visibility> {
  const visibility = visibilityOfBbb(recording)
  const length = recording.formats.reduce(
    (longest, format) => Math.max(longest, format.lengthMinutes),
    0
  )
  const formats = recording.formats.map(({ type, url }) => ({ type, url }))
  await tx`
    insert into recordings (record_id, room_id, org_id, name, visibility,
                            length_minutes, participants, recorded_at, formats)
    values (${recording.recordId}, ${room.id}, ${room.org_id},
            ${recording.name || room.name}, ${visibility}, ${length},
            ${recording.participants}, ${recording.startTime},
            ${tx.json(formats)})
    on conflict (record_id) do update set
      name = excluded.name, visibility = excluded.visibility,
      length_minutes = excluded.length_minutes,
      participants = excluded.participants, formats = excluded.formats`
  return visibility
}

/** Reads the recordings of a room back from BBB, by its meeting id. */
export async function syncRecordings(
  deps: Pick<Deps, 'bbb'>,
  tx: Tx,
  room: RoomRow
): Promise<number> {
  const recordings = await deps.bbb.getRecordings({
    meetingId: room.meeting_id
  })
  const ids = recordings.map(recording => recording.recordId)
  for (const recording of recordings) await keepRecording(tx, room, recording)
  await tx`delete from recordings where room_id = ${room.id}
    and not (record_id = any(${ids}))`
  return recordings.length
}

export async function setVisibility(
  deps: Pick<Deps, 'bbb'>,
  recordId: string,
  visibility: Visibility
): Promise<void> {
  const state = bbbStateOf(visibility)
  await deps.bbb.publishRecordings(recordId, state.publish)
  await deps.bbb.updateRecordings(recordId, {
    protect: String(state.protect),
    'meta_gl-listed': String(state.listed)
  })
}

/** Deletes a room with its recordings in BBB. */
export async function deleteRoomEverywhere(
  deps: Pick<Deps, 'bbb' | 'logger'>,
  tx: Tx,
  room: RoomRow
): Promise<void> {
  const recordings = await deps.bbb
    .getRecordings({ meetingId: room.meeting_id })
    .catch((error: unknown) => {
      deps.logger.warn({ err: error, room: room.id }, 'recordings not listed')
      return []
    })
  for (const recording of recordings) {
    await deps.bbb.deleteRecordings(recording.recordId)
  }
  await tx`delete from rooms where id = ${room.id}`
}

const recordingParams = z.object({ recordId: z.string().min(1).max(100) })

async function recordingRoom(tx: Tx, recordId: string) {
  const [row] = await tx<{ room_id: string }[]>`
    select room_id from recordings where record_id = ${recordId}`
  return row ? findRoomById(tx, row.room_id) : null
}

export function registerRecordings(
  app: FastifyInstance,
  deps: Deps,
  resolve: ResolveUser
) {
  app.get('/api/rooms/:friendlyId/recordings', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    return withRoom(
      deps,
      user,
      request.params,
      'listRecordings',
      reply,
      async (tx, room) => {
        const rows = await tx<RecordingRow[]>`
        select g.*, r.friendly_id, r.name as room_name
        from recordings g join rooms r on r.id = g.room_id
        where g.room_id = ${room.row.id} order by g.recorded_at desc`
        return { recordings: rows.map(recordingOf) }
      }
    )
  })

  // Asks BBB again, as Greenlight's resync.
  app.post(
    '/api/rooms/:friendlyId/recordings/resync',
    async (request, reply) => {
      const user = await requireUser(resolve, request, reply)
      if (!user) return reply
      return withRoom(
        deps,
        user,
        request.params,
        'manageRecordings',
        reply,
        async (tx, room) => ({
          count: await syncRecordings(deps, tx, room.row)
        })
      )
    }
  )

  // Every recording of the rooms they own or share.
  app.get('/api/recordings', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const q = z
      .object({ q: z.string().max(100).default('') })
      .parse(request.query).q
    return inTenant(deps.sql, user.tenant, async tx => {
      const rows = await tx<RecordingRow[]>`
        select g.*, r.friendly_id, r.name as room_name
        from recordings g join rooms r on r.id = g.room_id
        where (r.owner_id = ${user.identity.userId}
               or exists (select 1 from room_members m where m.room_id = r.id
                          and m.user_id = ${user.identity.userId}))
          and (${q} = '' or g.name ilike ${'%' + q + '%'})
        order by g.recorded_at desc limit 500`
      return { recordings: rows.map(recordingOf) }
    })
  })

  app.patch('/api/recordings/:recordId', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const params = recordingParams.safeParse(request.params)
    const body = recordingUpdateBody.safeParse(request.body)
    if (!params.success || !body.success) {
      return reply.code(400).send({ error: 'invalid_request' })
    }
    const { recordId } = params.data
    const outcome = await inTenant(deps.sql, user.tenant, async tx => {
      const room = await recordingRoom(tx, recordId)
      if (!room || !can(actorOf(user), roomFacts(room), 'view')) return 404
      if (!can(actorOf(user), roomFacts(room), 'manageRecordings')) return 403
      if (body.data.visibility) {
        const allowed = room.row.org_id
          ? (await organizationSettings(tx, room.row.org_id))
              .allowedVisibilities
          : (['Published', 'Unpublished'] as Visibility[])
        if (!allowed.includes(body.data.visibility)) return 409
        await setVisibility(deps, recordId, body.data.visibility)
        await tx`update recordings set visibility = ${body.data.visibility}
          where record_id = ${recordId}`
      }
      if (body.data.name) {
        await deps.bbb.updateRecordings(recordId, { meta_name: body.data.name })
        await tx`update recordings set name = ${body.data.name}
          where record_id = ${recordId}`
      }
      const [row] = await tx<RecordingRow[]>`
        select g.*, r.friendly_id, r.name as room_name
        from recordings g join rooms r on r.id = g.room_id
        where g.record_id = ${recordId}`
      return row ? recordingOf(row) : 404
    })
    if (outcome === 404) return reply.code(404).send({ error: 'not_found' })
    if (outcome === 403) return reply.code(403).send({ error: 'forbidden' })
    if (outcome === 409)
      return reply.code(409).send({ error: 'visibility_not_allowed' })
    return outcome
  })

  // The mp4 of a recording, for the UPLOAD intent of Drive: the stack
  // downloads it from BBB, the bytes never go through the browser. BBB
  // serves it while the recording is published, as its playback.
  app.get('/api/recordings/:recordId/file', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const params = recordingParams.safeParse(request.params)
    if (!params.success) return reply.code(404).send({ error: 'not_found' })
    const url = await inTenant(deps.sql, user.tenant, async tx => {
      const room = await recordingRoom(tx, params.data.recordId)
      if (!room || !can(actorOf(user), roomFacts(room), 'listRecordings'))
        return 404
      const [row] = await tx<Pick<RecordingRow, 'formats'>[]>`
        select formats from recordings where record_id = ${params.data.recordId}`
      return (row && videoFileUrl(row.formats)) ?? 409
    })
    if (url === 404) return reply.code(404).send({ error: 'not_found' })
    const size = url === 409 ? null : await deps.bbb.fileSize(url)
    if (url === 409 || size === null)
      return reply.code(409).send({ error: 'no_file' })
    return { url, size } satisfies RecordingFile
  })

  app.delete('/api/recordings/:recordId', async (request, reply) => {
    const user = await requireUser(resolve, request, reply)
    if (!user) return reply
    const params = recordingParams.safeParse(request.params)
    if (!params.success) return reply.code(404).send({ error: 'not_found' })
    const outcome = await inTenant(deps.sql, user.tenant, async tx => {
      const room = await recordingRoom(tx, params.data.recordId)
      if (!room || !can(actorOf(user), roomFacts(room), 'view')) return 404
      if (!can(actorOf(user), roomFacts(room), 'manageRecordings')) return 403
      await deps.bbb.deleteRecordings(params.data.recordId)
      await tx`delete from recordings where record_id = ${params.data.recordId}`
      return 204
    })
    return reply
      .code(outcome)
      .send(
        outcome === 204
          ? undefined
          : { error: outcome === 404 ? 'not_found' : 'forbidden' }
      )
  })

  // The public recordings on a room's page, for anyone with its link.
  app.get(
    '/api/rooms/:friendlyId/public-recordings',
    async (request, reply) => {
      const params = z
        .object({ friendlyId: z.string().regex(FRIENDLY_ID) })
        .safeParse(request.params)
      if (!params.success) return reply.code(404).send({ error: 'not_found' })
      const tenant = await publicRoomTenant(deps.sql, params.data.friendlyId)
      if (!tenant) return reply.code(404).send({ error: 'not_found' })
      return inTenant(
        deps.sql,
        {
          organizationId: tenant.organizationId,
          userId: null,
          email: null,
          roomId: tenant.id
        },
        async tx => {
          const rows = await tx<RecordingRow[]>`
          select g.*, r.friendly_id, r.name as room_name
          from recordings g join rooms r on r.id = g.room_id
          where g.room_id = ${tenant.id}
          order by g.recorded_at desc`
          return {
            recordings: rows
              .filter(row => isPublicVisibility(row.visibility))
              .map(recordingOf)
          }
        }
      )
    }
  )
}
