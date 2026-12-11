import type * as wire from '@twake-webinar/api-contract'
import { describe, expect, it, vi } from 'vitest'

import { httpWebinarApi, type Send } from '@/adapters/http/httpWebinarApi'
import { ApiError } from '@/application/api'
import type { Reporting } from '@/application/reporting'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })

const person: wire.Person = {
  userId: 'alice',
  email: 'alice@example.com',
  name: 'Alice Martin'
}

const room: wire.Room = {
  id: 'r1',
  friendlyId: 'abc-def-ghi-jkl',
  name: 'Weekly',
  owner: person,
  access: 'owner',
  online: false,
  participants: null,
  lastSession: null,
  createdAt: '2026-12-01T09:00:00.000Z',
  recordingsProcessing: 0,
  presentation: null
}

function backend(answer: (request: Request) => Response) {
  const requests: Request[] = []
  const send = vi.fn<Send>(request => {
    requests.push(request)
    return Promise.resolve(answer(request))
  })
  const reportApiMismatch = vi.fn<Reporting['reportApiMismatch']>()
  return {
    api: httpWebinarApi('https://webinar.test', send, reportApiMismatch),
    requests,
    reportApiMismatch
  }
}

describe('httpWebinarApi', () => {
  it('reads the rooms from their list', async () => {
    const { api, requests } = backend(() => json({ rooms: [room] }))
    await expect(api.rooms()).resolves.toEqual([room])
    expect(requests[0]?.url).toBe('https://webinar.test/api/rooms')
    expect(requests[0]?.method).toBe('GET')
  })

  it('sends a request body as JSON', async () => {
    const { api, requests } = backend(() => new Response(null, { status: 204 }))
    await api.renameRoom('abc-def-ghi-jkl', 'Board')
    const [request] = requests
    expect(request?.method).toBe('PATCH')
    expect(request?.headers.get('content-type')).toBe('application/json')
    await expect(request?.json()).resolves.toEqual({ name: 'Board' })
  })

  it('uploads a presentation as its own type, with its name', async () => {
    const { api, requests } = backend(() => new Response(null, { status: 204 }))
    const file = new File(['%PDF'], 'slides 1.pdf', { type: 'application/pdf' })
    await api.uploadPresentation('abc-def-ghi-jkl', file)
    const [request] = requests
    expect(request?.url).toBe(
      'https://webinar.test/api/rooms/abc-def-ghi-jkl/presentation?filename=slides%201.pdf'
    )
    expect(request?.headers.get('content-type')).toBe('application/pdf')
  })

  it('downloads the presentation with its type', async () => {
    const { api, requests } = backend(
      () =>
        new Response('%PDF', { headers: { 'content-type': 'application/pdf' } })
    )
    const file = await api.downloadPresentation('abc-def-ghi-jkl')
    expect(requests[0]?.url).toBe(
      'https://webinar.test/api/rooms/abc-def-ghi-jkl/presentation'
    )
    expect(file.type).toBe('application/pdf')
    expect(await file.text()).toBe('%PDF')
  })

  it('encodes the ids it puts in a path, and refuses "." and ".."', async () => {
    const { api, requests } = backend(() => new Response(null, { status: 204 }))
    await api.removeInvite('abc-def-ghi-jkl', 'bob/../x@example.com')
    expect(requests[0]?.url).toBe(
      'https://webinar.test/api/rooms/abc-def-ghi-jkl/invites/bob%2F..%2Fx%40example.com'
    )
    await expect(api.room('..')).rejects.toEqual(new ApiError(404, 'not_found'))
  })

  it('rejects with the status and the error the backend gave', async () => {
    const { api } = backend(() => json({ error: 'room_limit' }, 403))
    const refusal = api.createRoom('Weekly')
    await expect(refusal).rejects.toBeInstanceOf(ApiError)
    await expect(refusal).rejects.toMatchObject({
      status: 403,
      code: 'room_limit'
    })
  })

  it('rejects without a code when the error has no body', async () => {
    const { api } = backend(() => new Response('oops', { status: 500 }))
    await expect(api.me()).rejects.toMatchObject({ status: 500, code: null })
  })

  it('uses an answer that drifts from the contract as it came, and says so once', async () => {
    const drifted = { ...room, online: 'yes' }
    const { api, reportApiMismatch } = backend(() =>
      json({ rooms: [drifted, drifted] })
    )
    await expect(api.rooms()).resolves.toEqual([drifted, drifted])
    await api.rooms()
    expect(reportApiMismatch).toHaveBeenCalledTimes(1)
    expect(reportApiMismatch).toHaveBeenCalledWith('rooms', ['rooms.*.online'])
  })

  it('refuses an answer that is no JSON object', async () => {
    const { api } = backend(() => json('nope'))
    await expect(api.me()).rejects.toMatchObject({ status: 502 })
  })

  it('reads the outcome of joining a meeting', async () => {
    const { api, requests } = backend(() =>
      json({ status: 'refused', reason: 'access_code' })
    )
    await expect(
      api.joinMeeting('abc-def-ghi-jkl', {
        name: 'Ada',
        recordingConsent: false
      })
    ).resolves.toEqual({ status: 'refused', reason: 'access_code' })
    await expect(requests[0]?.json()).resolves.toEqual({
      name: 'Ada',
      recordingConsent: false
    })
  })
})
