import { describe, expect, it } from 'vitest'

import {
  initials,
  isHidden,
  isInScope,
  isSettingOn,
  matchingRooms,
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
