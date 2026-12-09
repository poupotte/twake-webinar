// A stand-in for BigBlueButton: its API as the backend calls it, checksums
// verified, meetings and recordings in memory. A join opens a page of this
// server in place of the BBB client, where a moderator records and ends the
// meeting; ending it calls the backend's meeting_ended. The suite makes a
// recording ready through /e2e/, which calls the backend's recording_ready.
import { createHash, createHmac, randomBytes } from 'node:crypto'
import {
  createServer,
  type IncomingMessage,
  type ServerResponse
} from 'node:http'

const SECRET = process.env.BBB_SECRET ?? 'e2e-bbb-secret-0123456789'
// Where the browser reaches this server: the join links point here
const PUBLIC_URL = process.env.PUBLIC_URL ?? 'http://bbb:8445'
const API = '/bigbluebutton/api/'

// The backend of the stack, the only host this server calls: the links it
// receives (presentation, meeting_ended, recording_ready) keep only their
// path and query.
function onBackend(url: string) {
  const { pathname, search } = new URL(url)
  return `http://backend:8080/${pathname.slice(1)}${search}`
}

interface Attendee {
  userId: string
  fullName: string
  role: 'MODERATOR' | 'VIEWER'
  guest: boolean
}

interface Meeting {
  meetingId: string
  internalId: string
  name: string
  createTime: string
  params: URLSearchParams
  metadata: Record<string, string>
  attendees: Map<string, Attendee>
  presentation: { filename: string; status: string; bytes: number } | null
  recording: boolean
  ended: boolean
}

interface Recording {
  recordId: string
  meetingId: string
  name: string
  published: boolean
  protected: boolean
  metadata: Record<string, string>
  startTime: number
  endTime: number
  participants: number
  readyUrl: string | null
}

const meetings = new Map<string, Meeting>()
// The join sessions, by the token of their page
const sessions = new Map<string, { meeting: Meeting; attendee: Attendee }>()
// Recorded meetings that ended, until the suite makes them ready
const processing: Recording[] = []
const recordings = new Map<string, Recording>()

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

const escapeXml = (value: string) =>
  value.replace(/[&<>"']/g, character => ENTITIES[character] ?? character)

const unescapeXml = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')

function xml(res: ServerResponse, fields: string) {
  res.writeHead(200, { 'content-type': 'text/xml; charset=utf-8' })
  res.end(`<response>${fields}</response>`)
}

const element = (name: string, value: string | number | boolean) =>
  `<${name}>${escapeXml(String(value))}</${name}>`

function success(res: ServerResponse, fields = '') {
  xml(res, element('returncode', 'SUCCESS') + fields)
}

function failure(res: ServerResponse, key: string, message: string) {
  xml(
    res,
    element('returncode', 'FAILED') +
      element('messageKey', key) +
      element('message', message)
  )
}

function html(
  res: ServerResponse,
  status: number,
  title: string,
  body: string
) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' })
  res.end(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeXml(title)}</title></head><body>${body}</body></html>`
  )
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage) {
  let body = ''
  for await (const chunk of req) body += String(chunk)
  return body
}

/** BBB's checksum: the call, the query string without the checksum, the secret. */
function checksumValid(call: string, rawQuery: string) {
  const parts = rawQuery.split('&')
  const given = parts
    .find(part => part.startsWith('checksum='))
    ?.slice('checksum='.length)
  if (!given) return false
  const query = parts.filter(part => !part.startsWith('checksum=')).join('&')
  return ['sha1', 'sha256', 'sha512'].some(
    algorithm =>
      createHash(algorithm)
        .update(call + query + SECRET)
        .digest('hex') === given
  )
}

/** The meta_ parameters of create, as BBB keeps them on its recordings. */
function metadataOf(params: URLSearchParams) {
  const metadata: Record<string, string> = {}
  for (const [key, value] of params) {
    if (key.startsWith('meta_')) metadata[key.slice(5).toLowerCase()] = value
  }
  return metadata
}

function recordingXml(recording: Recording) {
  const metadata = Object.entries(recording.metadata)
    .map(([key, value]) => element(key, value))
    .join('')
  const url = `${PUBLIC_URL}/playback/presentation/2.3/${recording.recordId}`
  return `<recording>${
    element('recordID', recording.recordId) +
    element('meetingID', recording.meetingId) +
    element('name', recording.name) +
    element('published', recording.published) +
    element('protected', recording.protected) +
    element('state', recording.published ? 'published' : 'unpublished') +
    element('startTime', recording.startTime) +
    element('endTime', recording.endTime) +
    element('participants', recording.participants)
  }<metadata>${metadata}</metadata><playback><format>${
    element('type', 'presentation') + element('url', url) + element('length', 1)
  }</format></playback></recording>`
}

/** What the backend learns from BBB when the meeting ends. */
async function endMeeting(meeting: Meeting) {
  if (meeting.ended) return
  meeting.ended = true
  meetings.delete(meeting.meetingId)
  if (meeting.recording) {
    const now = Date.now()
    processing.push({
      recordId: meeting.internalId,
      meetingId: meeting.meetingId,
      name: meeting.name,
      published: true,
      protected: false,
      metadata: meeting.metadata,
      startTime: Number(meeting.createTime),
      endTime: now,
      participants: meeting.attendees.size,
      readyUrl: meeting.metadata['bbb-recording-ready-url'] ?? null
    })
  }
  const ended = meeting.params.get('meetingEndedURL')
  if (ended) {
    const response = await fetch(onBackend(ended), {
      signal: AbortSignal.timeout(5000)
    }).catch((error: unknown) => {
      console.error('meeting_ended failed', error)
      return null
    })
    console.log(
      `meeting_ended of ${meeting.meetingId}: ${String(response?.status)}`
    )
  }
}

const b64url = (data: string | Buffer) =>
  Buffer.from(data).toString('base64url')

/** BBB signs recording_ready with its secret, in HS256. */
function signedParameters(claims: Record<string, string>) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify(claims))
  const signature = createHmac('sha256', SECRET)
    .update(`${header}.${body}`)
    .digest('base64url')
  return `${header}.${body}.${signature}`
}

/** Makes the recordings of a room ready, as BBB does once it processed them. */
async function makeReady(friendlyId: string) {
  const ready = processing.filter(
    recording => recording.metadata['bbb-context-id'] === friendlyId
  )
  const answers: { recordId: string; callback: number | null }[] = []
  for (const recording of ready) {
    processing.splice(processing.indexOf(recording), 1)
    recordings.set(recording.recordId, recording)
    let callback: number | null = null
    // The backend gives ${base}/recording_ready: call that route of it
    if (
      recording.readyUrl &&
      new URL(recording.readyUrl).pathname === '/recording_ready'
    ) {
      const response = await fetch('http://backend:8080/recording_ready', {
        method: 'POST',
        body: new URLSearchParams({
          signed_parameters: signedParameters({
            meeting_id: recording.meetingId,
            record_id: recording.recordId
          })
        }),
        signal: AbortSignal.timeout(5000)
      }).catch((error: unknown) => {
        console.error('recording_ready failed', error)
        return null
      })
      callback = response?.status ?? null
    }
    answers.push({ recordId: recording.recordId, callback })
  }
  return answers
}

/** BBB downloads the presentation from the link create gives it. */
async function fetchPresentation(body: string) {
  const document = /<document\s+([^>]*)\/?>/.exec(body)?.[1]
  if (!document) return null
  const attribute = (name: string) =>
    unescapeXml(new RegExp(`${name}="([^"]*)"`).exec(document)?.[1] ?? '')
  const filename = attribute('filename')
  const url = attribute('url')
  const response = url
    ? await fetch(onBackend(url), {
        signal: AbortSignal.timeout(5000)
      }).catch(() => null)
    : null
  const bytes = response?.ok ? (await response.arrayBuffer()).byteLength : 0
  return { filename, status: String(response?.status ?? 'unreachable'), bytes }
}

async function api(
  call: string,
  params: URLSearchParams,
  req: IncomingMessage,
  res: ServerResponse
) {
  const meetingId = params.get('meetingID') ?? ''
  switch (call) {
    case 'create': {
      const existing = meetings.get(meetingId)
      if (existing) {
        success(
          res,
          element('meetingID', meetingId) +
            element('internalMeetingID', existing.internalId) +
            element('createTime', existing.createTime) +
            element('messageKey', 'duplicateWarning')
        )
        return
      }
      const createTime = String(Date.now())
      const body = req.method === 'POST' ? await readBody(req) : ''
      const meeting: Meeting = {
        meetingId,
        internalId: `${createHash('sha1').update(meetingId).digest('hex')}-${createTime}`,
        name: params.get('name') ?? meetingId,
        createTime,
        params,
        metadata: metadataOf(params),
        attendees: new Map(),
        presentation: await fetchPresentation(body),
        recording: false,
        ended: false
      }
      meetings.set(meetingId, meeting)
      success(
        res,
        element('meetingID', meetingId) +
          element('internalMeetingID', meeting.internalId) +
          element('createTime', createTime)
      )
      return
    }
    case 'join': {
      const meeting = meetings.get(meetingId)
      if (!meeting) {
        failure(res, 'invalidMeetingIdentifier', 'The meeting does not exist')
        return
      }
      const createTime = params.get('createTime')
      if (createTime && createTime !== meeting.createTime) {
        failure(res, 'mismatchCreateTimeParam', 'Another meeting by this id')
        return
      }
      const attendee: Attendee = {
        userId: params.get('userID') ?? randomBytes(6).toString('hex'),
        fullName: params.get('fullName') ?? '',
        role: params.get('role') === 'MODERATOR' ? 'MODERATOR' : 'VIEWER',
        guest: params.get('guest') === 'true'
      }
      meeting.attendees.set(attendee.userId, attendee)
      const token = randomBytes(12).toString('hex')
      sessions.set(token, { meeting, attendee })
      const page = `${PUBLIC_URL}/client/${token}`
      if (params.get('redirect') === 'false') {
        success(res, element('url', page) + element('session_token', token))
        return
      }
      res.writeHead(302, { location: page })
      res.end()
      return
    }
    case 'isMeetingRunning': {
      const meeting = meetings.get(meetingId)
      success(res, element('running', (meeting?.attendees.size ?? 0) > 0))
      return
    }
    case 'getMeetingInfo': {
      const meeting = meetings.get(meetingId)
      if (!meeting) {
        failure(res, 'notFound', 'We could not find a meeting with that ID')
        return
      }
      success(
        res,
        element('meetingID', meetingId) +
          element('createTime', meeting.createTime) +
          element('running', meeting.attendees.size > 0) +
          element('participantCount', meeting.attendees.size) +
          element('recording', meeting.recording)
      )
      return
    }
    case 'end': {
      const meeting = meetings.get(meetingId)
      if (!meeting) {
        failure(res, 'notFound', 'We could not find a meeting with that ID')
        return
      }
      await endMeeting(meeting)
      success(res, element('messageKey', 'sentEndMeetingRequest'))
      return
    }
    case 'getRecordings': {
      const meetingIds = (params.get('meetingID') ?? '')
        .split(',')
        .filter(Boolean)
      const recordIds = (params.get('recordID') ?? '')
        .split(',')
        .filter(Boolean)
      const found = [...recordings.values()].filter(
        recording =>
          (meetingIds.length === 0 ||
            meetingIds.includes(recording.meetingId)) &&
          (recordIds.length === 0 || recordIds.includes(recording.recordId))
      )
      success(
        res,
        `<recordings>${found.map(recordingXml).join('')}</recordings>` +
          (found.length === 0 ? element('messageKey', 'noRecordings') : '')
      )
      return
    }
    case 'publishRecordings':
    case 'updateRecordings':
    case 'deleteRecordings': {
      const ids = (params.get('recordID') ?? '').split(',').filter(Boolean)
      const found = ids.map(id => recordings.get(id))
      if (ids.length === 0 || found.some(recording => !recording)) {
        failure(res, 'notFound', 'We could not find recordings')
        return
      }
      for (const recording of found) {
        if (!recording) continue
        if (call === 'deleteRecordings') recordings.delete(recording.recordId)
        if (call === 'publishRecordings')
          recording.published = params.get('publish') === 'true'
        if (call === 'updateRecordings') {
          const protect = params.get('protect')
          if (protect !== null) recording.protected = protect === 'true'
          Object.assign(recording.metadata, metadataOf(params))
        }
      }
      success(
        res,
        call === 'publishRecordings'
          ? element('published', params.get('publish') === 'true')
          : call === 'deleteRecordings'
            ? element('deleted', true)
            : element('updated', true)
      )
      return
    }
    default:
      failure(res, 'unsupportedRequest', `${call} is not supported here`)
  }
}

function participants(meeting: Meeting) {
  return [...meeting.attendees.values()].map(
    attendee =>
      `${attendee.fullName}${attendee.role === 'MODERATOR' ? ' (moderator)' : ''}`
  )
}

// The page a join opens, in place of the BBB client.
function clientPage(res: ServerResponse, token: string) {
  const session = sessions.get(token)
  if (!session) {
    html(res, 404, 'Not found', '<h1>This meeting link is not valid</h1>')
    return
  }
  const { meeting, attendee } = session
  const moderator = attendee.role === 'MODERATOR'
  const path = `/client/${encodeURIComponent(token)}`
  const presentation = meeting.presentation
    ? `Presentation: ${meeting.presentation.filename} (${meeting.presentation.status === '200' ? `${String(meeting.presentation.bytes)} bytes` : `not fetched: ${meeting.presentation.status}`})`
    : 'Default presentation'
  const items = participants(meeting)
    .map(name => `<li>${escapeXml(name)}</li>`)
    .join('')
  const record =
    moderator && meeting.params.get('record') === 'true'
      ? `<form method="post" action="${path}/record"><button type="submit">Start recording</button></form>`
      : ''
  const end = moderator
    ? `<form method="post" action="${path}/end"><button type="submit">End meeting</button></form>`
    : ''
  html(
    res,
    200,
    `${meeting.name} - BigBlueButton stand-in`,
    `<main data-testid="bbb-meeting">
<h1 data-testid="bbb-meeting-name">${escapeXml(meeting.name)}</h1>
<p data-testid="bbb-user">${escapeXml(attendee.fullName)}, ${moderator ? 'moderator' : 'viewer'}</p>
<p data-testid="bbb-microphone">${meeting.params.get('muteOnStart') === 'true' ? 'Muted on join' : 'Microphone on'}</p>
<p data-testid="bbb-presentation">${escapeXml(presentation)}</p>
<p data-testid="bbb-recording">${meeting.recording ? 'Recording' : 'Not recording'}</p>
<h2>Participants</h2>
<ul data-testid="bbb-participants">${items}</ul>
${record}${end}
</main>
<script>
// Follows the meeting: its participants, its end
setInterval(async () => {
  const state = await (await fetch('${path}/state')).json()
  if (state.ended) { location.href = state.logoutURL; return }
  const list = document.querySelector('[data-testid=bbb-participants]')
  list.replaceChildren(...state.participants.map(name => {
    const item = document.createElement('li'); item.textContent = name; return item
  }))
  document.querySelector('[data-testid=bbb-recording]').textContent = state.recording ? 'Recording' : 'Not recording'
}, 1000)
</script>`
  )
}

function playbackPage(res: ServerResponse, recordId: string) {
  const recording = recordings.get(recordId)
  if (!recording?.published) {
    html(res, 404, 'Not found', '<h1>This recording does not exist</h1>')
    return
  }
  html(
    res,
    200,
    `${recording.name} - Playback`,
    `<main><h1>${escapeXml(recording.name)}</h1><video data-testid="bbb-playback" controls width="640" height="360"></video></main>`
  )
}

async function route(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', PUBLIC_URL)
  const path = url.pathname

  if (path === API || path === API.slice(0, -1)) {
    success(res, element('version', '2.0'))
    return
  }
  if (path.startsWith(API)) {
    const call = path.slice(API.length)
    const rawQuery = (req.url ?? '').split('?')[1] ?? ''
    if (!checksumValid(call, rawQuery)) {
      failure(res, 'checksumError', 'Checksums do not match')
      return
    }
    await api(call, url.searchParams, req, res)
    return
  }

  const client = /^\/client\/([0-9a-f]+)(\/(state|record|end))?$/.exec(path)
  if (client) {
    const [, token = '', , action] = client
    const session = sessions.get(token)
    if (!action) {
      clientPage(res, token)
      return
    }
    if (!session) {
      json(res, 404, { error: 'not_found' })
      return
    }
    const { meeting, attendee } = session
    const logoutURL =
      meeting.params.get('logoutURL') ?? `${PUBLIC_URL}/bigbluebutton/api`
    if (action === 'state') {
      json(res, 200, {
        ended: meeting.ended,
        logoutURL,
        recording: meeting.recording,
        participants: participants(meeting)
      })
      return
    }
    if (req.method !== 'POST' || attendee.role !== 'MODERATOR') {
      json(res, 403, { error: 'forbidden' })
      return
    }
    if (action === 'record' && meeting.params.get('record') === 'true')
      meeting.recording = true
    if (action === 'end') {
      await endMeeting(meeting)
      res.writeHead(303, { location: logoutURL })
      res.end()
      return
    }
    res.writeHead(303, { location: `/client/${token}` })
    res.end()
    return
  }

  const playback = /^\/playback\/presentation\/2\.3\/([\w-]+)$/.exec(path)
  if (playback) {
    playbackPage(res, playback[1] ?? '')
    return
  }

  // The suite's controls
  const room = /^\/e2e\/rooms\/([\w-]+)(\/recordings\/ready)?$/.exec(path)
  if (room) {
    const [, friendlyId = '', ready] = room
    if (ready && req.method === 'POST') {
      json(res, 200, await makeReady(friendlyId))
      return
    }
    const ofRoom = (metadata: Record<string, string>) =>
      metadata['bbb-context-id'] === friendlyId
    json(res, 200, {
      meetings: [...meetings.values()]
        .filter(meeting => ofRoom(meeting.metadata))
        .map(meeting => ({
          meetingId: meeting.meetingId,
          participants: participants(meeting),
          recording: meeting.recording,
          muteOnStart: meeting.params.get('muteOnStart') === 'true',
          presentation: meeting.presentation
        })),
      processing: processing
        .filter(recording => ofRoom(recording.metadata))
        .map(recording => recording.recordId),
      recordings: [...recordings.values()]
        .filter(recording => ofRoom(recording.metadata))
        .map(recording => ({
          recordId: recording.recordId,
          published: recording.published,
          protected: recording.protected,
          listed: recording.metadata['gl-listed'] === 'true'
        }))
    })
    return
  }

  json(res, 404, { error: 'not_found' })
}

const server = createServer((req, res) => {
  route(req, res).catch((error: unknown) => {
    console.error(error)
    if (!res.headersSent) json(res, 500, { error: 'server_error' })
  })
})

server.listen(Number(process.env.PORT ?? 8445), () => {
  console.log(`BigBlueButton stand-in at ${PUBLIC_URL}${API}`)
})
