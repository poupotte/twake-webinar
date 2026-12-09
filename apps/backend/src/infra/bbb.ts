import { createHash } from 'node:crypto'
import { XMLParser } from 'fast-xml-parser'

export interface BbbRecording {
  recordId: string
  meetingId: string
  name: string
  published: boolean
  protected: boolean
  metadata: Record<string, string>
  startTime: Date
  endTime: Date
  participants: number
  formats: { type: string; url: string; lengthMinutes: number }[]
}

export interface MeetingInfo {
  running: boolean
  participantCount: number
  createTime: string
}

export interface Presentation {
  url: string
  filename: string
}

/** The calls the app makes to BBB, the same as Greenlight's. */
export interface Bbb {
  create(
    params: Record<string, string>,
    presentation?: Presentation | null
  ): Promise<{ createTime: string }>
  joinUrl(params: Record<string, string>): string
  isMeetingRunning(meetingId: string): Promise<boolean>
  getMeetingInfo(meetingId: string): Promise<MeetingInfo | null>
  getRecordings(query: {
    meetingId?: string
    recordId?: string
  }): Promise<BbbRecording[]>
  publishRecordings(recordId: string, publish: boolean): Promise<void>
  updateRecordings(
    recordId: string,
    params: Record<string, string>
  ): Promise<void>
  deleteRecordings(recordId: string): Promise<void>
  /** Bytes of a published file of BBB (a playback), null when it is not served */
  fileSize(url: string): Promise<number | null>
}

export class BbbError extends Error {
  readonly messageKey: string
  constructor(call: string, messageKey: string, message: string) {
    super(`BBB ${call}: ${messageKey} ${message}`)
    this.messageKey = messageKey
  }
}

const parser = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  isArray: name => ['recording', 'format', 'attendee'].includes(name)
})

type Xml = Record<string, unknown>

const text = (value: unknown): string =>
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'boolean'
    ? String(value)
    : ''

function recordingOf(node: Xml): BbbRecording {
  const metadata: Record<string, string> = {}
  for (const [key, value] of Object.entries(
    (node.metadata as Xml | undefined) ?? {}
  )) {
    metadata[key] = text(value)
  }
  const playback = (node.playback as Xml | undefined) ?? {}
  const formats = ((playback.format as Xml[] | undefined) ?? []).map(
    format => ({
      type: text(format.type),
      url: text(format.url),
      lengthMinutes: Number(text(format.length)) || 0
    })
  )
  return {
    recordId: text(node.recordID),
    meetingId: text(node.meetingID),
    name: metadata.name ?? text(node.name),
    published: text(node.published) === 'true',
    protected: text(node.protected) === 'true',
    metadata,
    startTime: new Date(Number(text(node.startTime))),
    endTime: new Date(Number(text(node.endTime))),
    participants: Number(text(node.participants)) || 0,
    formats
  }
}

/** A query string in BBB's encoding, where a space is `+`. */
export function queryOf(params: Record<string, string>): string {
  return new URLSearchParams(params).toString()
}

export function checksum(call: string, query: string, secret: string) {
  return createHash('sha256')
    .update(call + query + secret)
    .digest('hex')
}

export function httpBbb(options: {
  url: string
  secret: string
  fetch?: typeof fetch
  timeoutMs?: number
}): Bbb {
  const base = `${options.url.replace(/\/+$/, '')}/api/`
  const send = options.fetch ?? fetch

  function signed(call: string, params: Record<string, string>): string {
    const query = queryOf(params)
    const sum = checksum(call, query, options.secret)
    return `${base}${call}?${query ? `${query}&` : ''}checksum=${sum}`
  }

  async function call(
    name: string,
    params: Record<string, string>,
    body?: string
  ): Promise<Xml> {
    const response = await send(signed(name, params), {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/xml' } : {},
      ...(body ? { body } : {}),
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000)
    })
    if (!response.ok) {
      throw new BbbError(name, 'http', String(response.status))
    }
    const parsed = parser.parse(await response.text()) as {
      response?: Xml
    }
    const answer = parsed.response ?? {}
    if (text(answer.returncode) !== 'SUCCESS') {
      throw new BbbError(name, text(answer.messageKey), text(answer.message))
    }
    return answer
  }

  return {
    async create(params, presentation) {
      const body = presentation
        ? `<?xml version='1.0' encoding='UTF-8'?><modules><module name="presentation"><document url="${escapeXml(presentation.url)}" filename="${escapeXml(presentation.filename)}"/></module></modules>`
        : undefined
      const answer = await call('create', params, body)
      return { createTime: text(answer.createTime) }
    },
    joinUrl: params => signed('join', params),
    async isMeetingRunning(meetingId) {
      const answer = await call('isMeetingRunning', { meetingID: meetingId })
      return text(answer.running) === 'true'
    },
    async getMeetingInfo(meetingId) {
      try {
        const answer = await call('getMeetingInfo', { meetingID: meetingId })
        return {
          running: text(answer.running) === 'true',
          participantCount: Number(text(answer.participantCount)) || 0,
          createTime: text(answer.createTime)
        }
      } catch (error) {
        if (error instanceof BbbError && error.messageKey === 'notFound') {
          return null
        }
        throw error
      }
    },
    async getRecordings(query) {
      const params: Record<string, string> = {}
      if (query.meetingId) params.meetingID = query.meetingId
      if (query.recordId) params.recordID = query.recordId
      const answer = await call('getRecordings', params)
      const list = (answer.recordings as Xml | undefined)?.recording as
        Xml[] | undefined
      return (list ?? []).map(recordingOf)
    },
    async publishRecordings(recordId, publish) {
      await call('publishRecordings', {
        recordID: recordId,
        publish: String(publish)
      })
    },
    async updateRecordings(recordId, params) {
      await call('updateRecordings', { recordID: recordId, ...params })
    },
    async deleteRecordings(recordId) {
      await call('deleteRecordings', { recordID: recordId })
    },
    async fileSize(url) {
      const response = await send(url, {
        method: 'HEAD',
        signal: AbortSignal.timeout(options.timeoutMs ?? 10_000)
      })
      const length = response.headers.get('content-length')
      return response.ok && length !== null && /^\d+$/.test(length)
        ? Number(length)
        : null
    }
  }
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}
