import { describe, expect, it } from 'vitest'
import { visibilities } from '@twake-webinar/api-contract'
import {
  actions,
  can,
  decideJoin,
  relationTo,
  type Actor,
  type RoomFacts
} from './permissions.ts'
import {
  bbbStateOf,
  checkSetting,
  DEFAULT_CONFIGURATION,
  DEFAULT_SETTINGS,
  effectiveSettings,
  FRIENDLY_ID,
  initialSettings,
  newFriendlyId,
  newMeetingId,
  videoFileUrl,
  visibilityOf
} from './rooms.ts'

const owner = '00000000-0000-4000-8000-000000000001'
const shared = '00000000-0000-4000-8000-000000000002'
const other = '00000000-0000-4000-8000-000000000003'

const user = (
  userId: string,
  organizationId: string | null,
  role: 'owner' | 'admin' | 'moderator' | 'member' | null = 'member'
): Actor => ({ kind: 'user', userId, organizationId, role })

const orgRoom: RoomFacts = {
  ownerId: owner,
  organizationId: 'acme',
  memberIds: [shared]
}
const b2cRoom: RoomFacts = {
  ownerId: owner,
  organizationId: null,
  memberIds: []
}

describe('identifiers', () => {
  it('makes links and meeting ids as Greenlight does', () => {
    expect(newFriendlyId()).toMatch(FRIENDLY_ID)
    expect(newMeetingId()).toMatch(/^[a-z0-9]{40}$/)
  })
})

describe('relations', () => {
  // The table of rights: one line per relation, one column per action.
  const table = Object.fromEntries(
    (
      [
        ['owner', user(owner, 'acme')],
        ['shared', user(shared, 'acme')],
        ['org admin', user(other, 'acme', 'admin')],
        ['org owner', user(other, 'acme', 'owner')],
        ['org member', user(other, 'acme', 'member')],
        ['org moderator', user(other, 'acme', 'moderator')],
        ['admin of another org', user(other, 'globex', 'admin')],
        ['B2C user', user(other, null, null)],
        ['guest', { kind: 'guest' } as Actor]
      ] as const
    ).map(([name, actor]) => [
      name,
      actions.filter(action => can(actor, orgRoom, action)).join(' ')
    ])
  )

  it('gives each relation its rights in an organization room', () => {
    expect(table).toMatchInlineSnapshot(`
      {
        "B2C user": "",
        "admin of another org": "",
        "guest": "",
        "org admin": "view rename delete configure share presentation start startAsModerator listRecordings manageRecordings",
        "org member": "",
        "org moderator": "",
        "org owner": "view rename delete configure share presentation start startAsModerator listRecordings manageRecordings",
        "owner": "view rename delete configure share presentation start startAsModerator listRecordings manageRecordings",
        "shared": "view presentation start startAsModerator listRecordings manageRecordings",
      }
    `)
  })

  it('never shares a B2C room, and gives it no admin', () => {
    expect(relationTo(user(owner, null), b2cRoom)).toBe('owner')
    expect(relationTo(user(other, null, 'admin'), b2cRoom)).toBe('none')
    expect(
      relationTo(user(shared, null), { ...b2cRoom, memberIds: [shared] })
    ).toBe('none')
  })
})

describe('join rules', () => {
  const settings = { ...DEFAULT_SETTINGS }

  it('lets the owner and shared users in as moderators who start', () => {
    for (const actor of [user(owner, 'acme'), user(shared, 'acme')]) {
      expect(decideJoin(actor, orgRoom, settings, undefined)).toEqual({
        allowed: true,
        moderator: true,
        mayStart: true
      })
    }
  })

  it('lets a guest in as a viewer who waits', () => {
    expect(decideJoin({ kind: 'guest' }, orgRoom, settings, undefined)).toEqual(
      {
        allowed: true,
        moderator: false,
        mayStart: false
      }
    )
  })

  it('refuses guests when the room requires a login', () => {
    const decision = decideJoin(
      { kind: 'guest' },
      orgRoom,
      { ...settings, glRequireAuthentication: 'true' },
      undefined
    )
    expect(decision).toEqual({
      allowed: false,
      reason: 'authentication_required'
    })
    expect(
      decideJoin(
        user(other, 'globex'),
        orgRoom,
        { ...settings, glRequireAuthentication: 'true' },
        undefined
      ).allowed
    ).toBe(true)
  })

  it('checks the access codes', () => {
    const coded = {
      ...settings,
      glViewerAccessCode: 'abc123',
      glModeratorAccessCode: 'mod456'
    }
    const guest: Actor = { kind: 'guest' }
    expect(decideJoin(guest, orgRoom, coded, undefined)).toEqual({
      allowed: false,
      reason: 'access_code'
    })
    expect(decideJoin(guest, orgRoom, coded, 'wrong!')).toEqual({
      allowed: false,
      reason: 'access_code'
    })
    expect(decideJoin(guest, orgRoom, coded, 'ABC123')).toEqual({
      allowed: true,
      moderator: false,
      mayStart: false
    })
    expect(decideJoin(guest, orgRoom, coded, 'mod456')).toEqual({
      allowed: true,
      moderator: true,
      mayStart: true
    })
  })

  it('follows anyone-can-start and anyone-joins-as-moderator', () => {
    expect(
      decideJoin(
        { kind: 'guest' },
        orgRoom,
        {
          ...settings,
          glAnyoneCanStart: 'true',
          glAnyoneJoinAsModerator: 'true'
        },
        undefined
      )
    ).toEqual({ allowed: true, moderator: true, mayStart: true })
  })
})

describe('room settings under the organization configuration', () => {
  it('forces a setting on or off', () => {
    const configuration = {
      ...DEFAULT_CONFIGURATION,
      record: 'true' as const,
      muteOnStart: 'false' as const,
      guestPolicy: 'true' as const,
      glViewerAccessCode: 'true' as const
    }
    const settings = effectiveSettings(
      { record: 'false', muteOnStart: 'true' },
      configuration
    )
    expect(settings.record).toBe('true')
    expect(settings.muteOnStart).toBe('false')
    expect(settings.guestPolicy).toBe('ASK_MODERATOR')
    expect(settings.glViewerAccessCode).toMatch(/^[a-z0-9]{6}$/)
    expect(checkSetting('record', 'false', configuration)).toBe('forced')
  })

  it('turns default_enabled settings on in a new room only', () => {
    const configuration = {
      ...DEFAULT_CONFIGURATION,
      muteOnStart: 'default_enabled' as const
    }
    expect(initialSettings(configuration).muteOnStart).toBe('true')
    expect(
      effectiveSettings({ muteOnStart: 'false' }, configuration).muteOnStart
    ).toBe('false')
  })

  it('checks values', () => {
    expect(
      checkSetting('guestPolicy', 'ASK_MODERATOR', DEFAULT_CONFIGURATION)
    ).toBe('ok')
    expect(checkSetting('guestPolicy', 'NOPE', DEFAULT_CONFIGURATION)).toBe(
      'invalid'
    )
    expect(checkSetting('record', 'yes', DEFAULT_CONFIGURATION)).toBe('invalid')
    expect(
      checkSetting('glViewerAccessCode', 'abc123', DEFAULT_CONFIGURATION)
    ).toBe('ok')
    expect(checkSetting('glViewerAccessCode', 'x', DEFAULT_CONFIGURATION)).toBe(
      'invalid'
    )
  })
})

describe('recording visibility', () => {
  it('maps each of the five states to BBB and back', () => {
    for (const visibility of visibilities) {
      const state = bbbStateOf(visibility)
      expect(
        visibilityOf({
          published: state.publish,
          protected: state.protect,
          listed: state.listed
        })
      ).toBe(visibility)
    }
  })
})

describe('recording file', () => {
  it('points at the mp4 of the video format, if BBB made one', () => {
    const presentation = {
      type: 'presentation',
      url: 'https://bbb.example/playback/presentation/2.3/r1'
    }
    expect(videoFileUrl([presentation])).toBe(null)
    expect(
      videoFileUrl([
        presentation,
        { type: 'video', url: 'https://bbb.example/playback/video/r1/' }
      ])
    ).toBe('https://bbb.example/playback/video/r1/video-0.m4v')
    expect(
      videoFileUrl([
        { type: 'video', url: 'https://bbb.example/playback/video/r1' }
      ])
    ).toBe('https://bbb.example/playback/video/r1/video-0.m4v')
  })
})
