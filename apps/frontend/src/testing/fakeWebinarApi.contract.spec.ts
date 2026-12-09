import { describe, expect, it } from 'vitest'

import * as schemas from '@/adapters/http/schemas'
import {
  aMe,
  aRecording,
  aRoom,
  fakeWebinarApi
} from '@/testing/fakeWebinarApi'

// The fake answers what the backend would: each answer passes the schema the
// HTTP adapter reads the backend's with.
describe('fakeWebinarApi', () => {
  const room = aRoom({ settings: { ...aRoom().settings, record: 'true' } })
  const api = fakeWebinarApi({
    me: aMe({ isAdmin: true }),
    rooms: [room, aRoom({ access: 'shared' })],
    recordings: [
      aRecording({
        visibility: 'Public',
        room: { friendlyId: room.friendlyId, name: room.name }
      })
    ]
  })

  it('answers the reads as the backend does', async () => {
    expect(schemas.me.safeParse(await api.me()).error).toBeUndefined()
    expect(
      schemas.rooms.safeParse({ rooms: await api.rooms() }).error
    ).toBeUndefined()
    expect(
      schemas.roomDetails.safeParse(await api.room(room.friendlyId)).error
    ).toBeUndefined()
    expect(
      schemas.publicRoom.safeParse(await api.publicRoom(room.friendlyId)).error
    ).toBeUndefined()
    expect(
      schemas.recordings.safeParse({
        recordings: await api.publicRecordings(room.friendlyId)
      }).error
    ).toBeUndefined()
    expect(
      schemas.organizationSettings.safeParse(await api.organizationSettings())
        .error
    ).toBeUndefined()
    expect(
      schemas.roomConfiguration.safeParse(await api.roomConfiguration()).error
    ).toBeUndefined()
  })

  it('answers the writes as the backend does', async () => {
    const created = await api.createRoom('Board')
    expect(schemas.room.safeParse(created).error).toBeUndefined()
    expect(
      schemas.joinOutcome.safeParse(await api.startMeeting(created.friendlyId))
        .error
    ).toBeUndefined()
  })

  it('refuses an unknown room with a 404', async () => {
    await expect(api.room('nope')).rejects.toMatchObject({ status: 404 })
  })
})
