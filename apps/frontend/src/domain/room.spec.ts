import { describe, expect, it } from 'vitest'

import {
  sortedRooms,
  initials,
  isHidden,
  isInScope,
  isSettingOn,
  matchingRooms,
  presentationPreview,
  ROOM_SETTING_NAMES,
  sharedWith,
  switchedSetting,
  type RoomConfiguration,
  type RoomDetails
} from '@/domain/room'

const alice = { userId: 'u1', email: 'alice@example.com', name: 'Alice Martin' }

const room = (overrides: Partial<RoomDetails> = {}): RoomDetails => ({
  id: 'r1',
  friendlyId: 'abc-def-ghi-jkl',
  name: 'Weekly',
  owner: alice,
  access: 'owner',
  online: false,
  participants: null,
  lastSession: null,
  createdAt: '2026-12-01T09:00:00.000Z',
  recordingsProcessing: 0,
  presentation: null,
  settings: Object.fromEntries(
    ROOM_SETTING_NAMES.map(name => [name, 'false'])
  ) as RoomDetails['settings'],
  members: [],
  invites: [],
  ...overrides
})

const configuration = (
  overrides: Partial<RoomConfiguration> = {}
): RoomConfiguration => ({
  ...(Object.fromEntries(
    ROOM_SETTING_NAMES.map(name => [name, 'optional'])
  ) as RoomConfiguration),
  ...overrides
})

describe('isInScope', () => {
  it('lists the shared rooms apart from the others', () => {
    expect(isInScope(room({ access: 'shared' }), 'shared')).toBe(true)
    expect(isInScope(room({ access: 'shared' }), 'mine')).toBe(false)
    expect(isInScope(room({ access: 'admin' }), 'mine')).toBe(true)
  })
})

describe('matchingRooms', () => {
  it('keeps the rooms whose name holds the search, in any case', () => {
    const rooms = [room({ name: 'Weekly' }), room({ name: 'Board' })]
    expect(matchingRooms(rooms, ' week ').map(each => each.name)).toEqual([
      'Weekly'
    ])
    expect(matchingRooms(rooms, '')).toHaveLength(2)
  })
})

describe('room settings', () => {
  it('turns the guest policy on when it asks the moderator', () => {
    expect(isSettingOn('guestPolicy', 'ASK_MODERATOR')).toBe(true)
    expect(isSettingOn('guestPolicy', 'ALWAYS_ACCEPT')).toBe(false)
    expect(switchedSetting('guestPolicy', true)).toBe('ASK_MODERATOR')
    expect(switchedSetting('guestPolicy', false)).toBe('ALWAYS_ACCEPT')
  })

  it("stores the other switches as 'true' or 'false'", () => {
    expect(isSettingOn('record', 'true')).toBe(true)
    expect(switchedSetting('muteOnStart', false)).toBe('false')
  })

  it('hides what the organization forces off, and recording when it may not', () => {
    const forcedOff = configuration({ muteOnStart: 'false' })
    expect(isHidden('muteOnStart', forcedOff, true)).toBe(true)
    expect(isHidden('record', configuration(), false)).toBe(true)
    expect(isHidden('record', null, true)).toBe(false)
  })
})

describe('sharedWith', () => {
  it('lists the members, then the invited addresses', () => {
    expect(
      sharedWith(room({ members: [alice], invites: ['bob@example.com'] }))
    ).toEqual([alice, { userId: null, name: null, email: 'bob@example.com' }])
  })
})

describe('initials', () => {
  it('takes two letters of the name, else of the address', () => {
    expect(initials(alice)).toBe('AM')
    expect(initials({ name: ' ', email: 'bob.smith@example.com' })).toBe('BS')
  })
})

describe('sortedRooms', () => {
  const base = {
    id: '',
    friendlyId: '',
    owner: { userId: 'me', email: 'me@example.com', name: null },
    access: 'owner' as const,
    online: false,
    participants: null,
    recordingsProcessing: 0,
    presentation: null
  }
  const weekly = {
    ...base,
    name: 'weekly',
    lastSession: '2026-12-08T10:00:00Z',
    createdAt: '2026-01-01T10:00:00Z'
  }
  const retro = {
    ...base,
    name: 'Retro',
    lastSession: '2026-11-02T10:00:00Z',
    createdAt: '2026-01-01T10:00:00Z'
  }
  // Never started: sorts by the day it was created
  const fresh = {
    ...base,
    name: 'Atelier',
    lastSession: null,
    createdAt: '2026-12-01T10:00:00Z'
  }
  const rooms = [retro, weekly, fresh]
  const names = (list: { name: string }[]) => list.map(room => room.name)

  it('sorts by the last session, else the creation, latest first', () => {
    expect(
      names(sortedRooms(rooms, { by: 'lastSession', direction: 'desc' }, 'en'))
    ).toEqual(['weekly', 'Atelier', 'Retro'])
  })

  it('sorts by name in any case', () => {
    expect(
      names(sortedRooms(rooms, { by: 'name', direction: 'asc' }, 'en'))
    ).toEqual(['Atelier', 'Retro', 'weekly'])
    expect(
      names(sortedRooms(rooms, { by: 'name', direction: 'desc' }, 'en'))
    ).toEqual(['weekly', 'Retro', 'Atelier'])
  })

  it('keeps the rooms in progress at the top, whatever the sort', () => {
    const live = { ...retro, name: 'Live', online: true }
    for (const direction of ['asc', 'desc'] as const) {
      expect(
        names(sortedRooms([...rooms, live], { by: 'name', direction }, 'en'))[0]
      ).toBe('Live')
    }
  })
})

describe('presentationPreview', () => {
  it('shows only PDFs and images the browser draws safely', () => {
    expect(presentationPreview('application/pdf')).toBe('pdf')
    expect(presentationPreview('image/png')).toBe('image')
    expect(presentationPreview('image/jpeg')).toBe('image')
    expect(presentationPreview('image/svg+xml')).toBeNull()
    expect(presentationPreview('text/html')).toBeNull()
    expect(
      presentationPreview(
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      )
    ).toBeNull()
  })
})
