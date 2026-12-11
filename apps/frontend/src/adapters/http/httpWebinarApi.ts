import type * as wire from '@twake-webinar/api-contract'
import type { z } from 'zod'

import * as schemas from '@/adapters/http/schemas'
import { ApiError, type WebinarApi } from '@/application/api'
import type { Reporting } from '@/application/reporting'
import { VISIBILITIES } from '@/domain/recording'
import { CONFIGURATION_VALUES, ROOM_SETTING_NAMES } from '@/domain/room'

export type Send = (request: Request) => Promise<Response>

// tsc fails when the values the app offers drift from the ones the backend
// takes.
ROOM_SETTING_NAMES satisfies typeof wire.roomSettingNames
CONFIGURATION_VALUES satisfies typeof wire.configurationValues
VISIBILITIES satisfies typeof wire.visibilities

// What the backend's schema accepts, so tsc fails when a request drifts.
type Body<K extends keyof typeof wire> = (typeof wire)[K] extends z.ZodType
  ? z.input<(typeof wire)[K]>
  : never

async function errorCode(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json()
    return typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
      ? body.error
      : null
  } catch {
    return null
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// Ids come from the address bar. Encoding keeps "..%2F" from reaching another
// API path; "." and ".." are refused (isRoutable) because URLs resolve them
// even encoded.
const route = (strings: TemplateStringsArray, ...ids: string[]) =>
  String.raw({ raw: strings }, ...ids.map(id => encodeURIComponent(id)))

/** No empty, "." or ".." segment, which would reach another path */
const isRoutable = (path: string) =>
  (path.split('?')[0] ?? '')
    .split('/')
    .slice(1)
    .every(segment => segment !== '' && segment !== '.' && segment !== '..')

const search = (query: string) => `?q=${encodeURIComponent(query)}`

/**
 * The backend, on `/api` of `baseUrl`. The only place that knows its wire
 * format: it parses each answer with its schema and gives the app its own
 * types.
 */
export function httpWebinarApi(
  baseUrl: string,
  send: Send,
  reportApiMismatch: Reporting['reportApiMismatch']
): WebinarApi {
  const url = (path: string) => new URL(`/api${path}`, baseUrl)

  async function respond(
    method: string,
    path: string,
    body?: object
  ): Promise<Response> {
    if (!isRoutable(path)) throw new ApiError(404, 'not_found')
    const response = await send(
      new Request(url(path), {
        method,
        ...(body instanceof Blob
          ? {
              headers: {
                'content-type': body.type || 'application/octet-stream'
              },
              body
            }
          : body && {
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(body)
            })
      })
    )
    if (!response.ok) {
      throw new ApiError(response.status, await errorCode(response))
    }
    return response
  }

  async function call(
    method: string,
    path: string,
    body?: object
  ): Promise<void> {
    await respond(method, path, body)
  }

  const reported = new Set<string>()

  // The backend is released apart from this app: an answer that drifts from
  // the contract is reported, once, and still used as it came.
  async function parsed<S extends z.ZodType>(
    name: string,
    schema: S,
    method: string,
    path: string,
    body?: object
  ): Promise<z.output<S>> {
    const answer: unknown = await (
      await respond(method, path, body)
    )
      .json()
      .catch(() => {
        throw new ApiError(502, null)
      })
    const result = schema.safeParse(answer)
    if (result.success) return result.data
    // Array indexes become `*` so a field drifted in many rows reports once.
    const paths = [
      ...new Set(
        result.error.issues.map(issue =>
          issue.path
            .map(key => (typeof key === 'number' ? '*' : String(key)))
            .join('.')
        )
      )
    ]
    const mismatch = `${name} ${paths.join(' ')}`
    if (!reported.has(mismatch)) {
      reported.add(mismatch)
      reportApiMismatch(name, paths)
    }
    // The one place a body is typed without passing its schema.
    const usableAsIs = (value: unknown): value is z.output<S> =>
      typeof value === 'object' && value !== null
    if (usableAsIs(answer)) return answer
    throw new ApiError(502, null)
  }

  return {
    me: () => parsed('me', schemas.me, 'GET', '/me'),
    searchPeople: async query =>
      (await parsed('people', schemas.people, 'GET', `/people${search(query)}`))
        .people,

    rooms: async () =>
      (await parsed('rooms', schemas.rooms, 'GET', '/rooms')).rooms,
    room: friendlyId =>
      parsed('room', schemas.roomDetails, 'GET', route`/rooms/${friendlyId}`),
    publicRoom: friendlyId =>
      parsed(
        'public room',
        schemas.publicRoom,
        'GET',
        route`/rooms/${friendlyId}/public`
      ),
    createRoom: name =>
      parsed('new room', schemas.room, 'POST', '/rooms', {
        name
      } satisfies Body<'createRoomBody'>),
    renameRoom: (friendlyId, name) =>
      call('PATCH', route`/rooms/${friendlyId}`, {
        name
      } satisfies Body<'renameBody'>),
    deleteRoom: friendlyId => call('DELETE', route`/rooms/${friendlyId}`),
    startMeeting: friendlyId =>
      parsed(
        'start',
        schemas.joinOutcome,
        'POST',
        route`/rooms/${friendlyId}/start`
      ),
    joinMeeting: (friendlyId, request) =>
      parsed(
        'join',
        schemas.joinOutcome,
        'POST',
        route`/rooms/${friendlyId}/join`,
        request satisfies Body<'joinBody'>
      ),
    watchRoomStatus: (friendlyId, onStatus) => {
      const stream = new EventSource(url(route`/rooms/${friendlyId}/stream`))
      stream.addEventListener('status', event => {
        if (!(event instanceof MessageEvent)) return
        const data: unknown = event.data
        if (typeof data !== 'string') return
        const status = schemas.roomStatus.safeParse(parseJson(data))
        if (status.success) onStatus(status.data.online)
      })
      return () => {
        stream.close()
      }
    },
    changeSetting: (friendlyId, name, value) =>
      call('PUT', route`/rooms/${friendlyId}/settings`, {
        name,
        value
      } satisfies Body<'updateSettingBody'>),
    generateAccessCode: (friendlyId, name) =>
      call('POST', route`/rooms/${friendlyId}/access-codes/${name}`),
    uploadPresentation: (friendlyId, file) =>
      call(
        'PUT',
        `${route`/rooms/${friendlyId}/presentation`}?filename=${encodeURIComponent(file.name)}`,
        file
      ),
    removePresentation: friendlyId =>
      call('DELETE', route`/rooms/${friendlyId}/presentation`),
    downloadPresentation: async friendlyId =>
      (await respond('GET', route`/rooms/${friendlyId}/presentation`)).blob(),
    shareRoom: (friendlyId, emails) =>
      call('POST', route`/rooms/${friendlyId}/members`, {
        emails
      } satisfies Body<'shareBody'>),
    unshareRoom: (friendlyId, userId) =>
      call('DELETE', route`/rooms/${friendlyId}/members/${userId}`),
    removeInvite: (friendlyId, email) =>
      call('DELETE', route`/rooms/${friendlyId}/invites/${email}`),

    myRecordings: async query =>
      (
        await parsed(
          'recordings',
          schemas.recordings,
          'GET',
          `/recordings${search(query)}`
        )
      ).recordings,
    roomRecordings: async friendlyId =>
      (
        await parsed(
          'room recordings',
          schemas.recordings,
          'GET',
          route`/rooms/${friendlyId}/recordings`
        )
      ).recordings,
    publicRecordings: async friendlyId =>
      (
        await parsed(
          'public recordings',
          schemas.recordings,
          'GET',
          route`/rooms/${friendlyId}/public-recordings`
        )
      ).recordings,
    changeRecording: (recordId, changes) =>
      call(
        'PATCH',
        route`/recordings/${recordId}`,
        changes satisfies Body<'recordingUpdateBody'>
      ),
    deleteRecording: recordId => call('DELETE', route`/recordings/${recordId}`),
    recordingFile: recordId =>
      parsed(
        'recording file',
        schemas.recordingFile,
        'GET',
        route`/recordings/${recordId}/file`
      ),

    adminRooms: async query =>
      (
        await parsed(
          'admin rooms',
          schemas.rooms,
          'GET',
          `/admin/rooms${search(query)}`
        )
      ).rooms,
    adminRecordings: async query =>
      (
        await parsed(
          'admin recordings',
          schemas.recordings,
          'GET',
          `/admin/recordings${search(query)}`
        )
      ).recordings,
    organizationSettings: () =>
      parsed(
        'organization settings',
        schemas.organizationSettings,
        'GET',
        '/admin/settings'
      ),
    saveOrganizationSettings: settings =>
      call(
        'PUT',
        '/admin/settings',
        settings satisfies Body<'organizationSettingsSchema'>
      ),
    roomConfiguration: () =>
      parsed(
        'room configuration',
        schemas.roomConfiguration,
        'GET',
        '/admin/room-configuration'
      ),
    configureRoomSetting: (name, value) =>
      call('PUT', '/admin/room-configuration', {
        name,
        value
      } satisfies Body<'roomConfigurationBody'>)
  }
}
