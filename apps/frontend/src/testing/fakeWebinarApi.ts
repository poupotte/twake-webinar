import type { Me } from '@/application/account'
import type { OrganizationSettings } from '@/application/admin'
import { ApiError, type WebinarApi } from '@/application/api'
import type { JoinOutcome, JoinRequest, PublicRoom } from '@/application/rooms'
import type { Recording } from '@/domain/recording'
import {
  ROOM_SETTING_NAMES,
  type Person,
  type Room,
  type RoomConfiguration,
  type RoomDetails,
  type RoomSettings
} from '@/domain/room'

let counter = 0
const nextId = () => {
  counter += 1
  return String(counter).padStart(3, '0')
}

export const alice: Person = {
  userId: 'alice',
  email: 'alice@example.com',
  name: 'Alice Martin'
}

const everySetting = <T>(
  value: T
): Record<(typeof ROOM_SETTING_NAMES)[number], T> =>
  Object.fromEntries(ROOM_SETTING_NAMES.map(name => [name, value])) as Record<
    (typeof ROOM_SETTING_NAMES)[number],
    T
  >

export const aConfiguration = (
  overrides: Partial<RoomConfiguration> = {}
): RoomConfiguration => ({ ...everySetting('optional'), ...overrides })

const defaultSettings = (): RoomSettings => ({
  ...everySetting('false'),
  guestPolicy: 'ALWAYS_ACCEPT',
  glViewerAccessCode: '',
  glModeratorAccessCode: ''
})

export function aMe(overrides: Partial<Me> = {}): Me {
  return {
    userId: alice.userId ?? 'alice',
    email: alice.email,
    name: alice.name ?? '',
    organizationId: 'org-1',
    role: 'member',
    isAdmin: false,
    language: 'en',
    avatarUrl: null,
    theme: null,
    limits: {
      roomLimit: null,
      canRecord: true,
      shareRooms: true,
      presentationUpload: true,
      allowedVisibilities: ['Published', 'Unpublished']
    },
    configuration: aConfiguration(),
    ...overrides
  }
}

export function aRoom(overrides: Partial<RoomDetails> = {}): RoomDetails {
  const id = nextId()
  return {
    id: `room-${id}`,
    friendlyId: `abc-def-ghi-${id}`,
    name: `Room ${id}`,
    owner: alice,
    access: 'owner',
    online: false,
    participants: null,
    lastSession: null,
    createdAt: '2026-12-01T09:00:00.000Z',
    recordingsProcessing: 0,
    presentation: null,
    settings: defaultSettings(),
    members: [],
    invites: [],
    ...overrides
  }
}

export function aRecording(overrides: Partial<Recording> = {}): Recording {
  const id = nextId()
  return {
    recordId: `record-${id}`,
    name: `Recording ${id}`,
    visibility: 'Published',
    lengthMinutes: 12,
    participants: 3,
    recordedAt: '2026-12-07T09:05:00.000Z',
    formats: [
      { type: 'presentation', url: `https://bbb.test/playback/${id}` },
      { type: 'video', url: `https://bbb.test/video/${id}.mp4` }
    ],
    room: { friendlyId: 'abc-def-ghi-jkl', name: 'Weekly' },
    ...overrides
  }
}

const anOrganizationSettings = (): OrganizationSettings => ({
  shareRooms: true,
  presentationUpload: true,
  defaultVisibility: 'Published',
  roomLimit: null,
  canRecord: true,
  allowedVisibilities: ['Published', 'Unpublished']
})

export interface FakeData {
  me: Me
  rooms: RoomDetails[]
  recordings: Recording[]
  people: Person[]
  settings: OrganizationSettings
  configuration: RoomConfiguration
}

export interface FakeWebinarApi extends WebinarApi {
  /** What the fake holds; tests read and change it */
  data: FakeData
  /** Tells the guests who wait whether the meeting of the room is online */
  setOnline: (friendlyId: string, online: boolean) => void
}

const summary = (room: RoomDetails): Room => ({
  id: room.id,
  friendlyId: room.friendlyId,
  name: room.name,
  owner: room.owner,
  access: room.access,
  online: room.online,
  participants: room.participants,
  lastSession: room.lastSession,
  createdAt: room.createdAt,
  recordingsProcessing: room.recordingsProcessing,
  presentation: room.presentation
})

/** What `run` gives, or what it throws as a rejection, as the backend answers */
function answer<T>(run: () => T): Promise<T> {
  try {
    return Promise.resolve(run())
  } catch (error) {
    return Promise.reject(
      error instanceof Error ? error : new Error(String(error))
    )
  }
}

/** The type a seeded presentation is served with, from its extension */
function typeOf(filename: string): string {
  const extension = filename.split('.').pop()?.toLowerCase()
  if (extension === 'pdf') return 'application/pdf'
  if (extension === 'png') return 'image/png'
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg'
  return 'application/octet-stream'
}

const contains = (value: string, query: string) =>
  value.toLowerCase().includes(query.trim().toLowerCase())

/**
 * The backend in memory, with the rules the screens rely on. `join` decides
 * the outcome of joining a meeting; by default the guest waits.
 */
export function fakeWebinarApi(
  seed: Partial<FakeData> = {},
  join: (room: RoomDetails, request: JoinRequest) => JoinOutcome = () => ({
    status: 'waiting'
  })
): FakeWebinarApi {
  const data: FakeData = {
    me: aMe(),
    rooms: [],
    recordings: [],
    people: [],
    settings: anOrganizationSettings(),
    configuration: aConfiguration(),
    ...seed
  }
  // The files uploaded as presentations, by room
  const files = new Map<string, Blob>()
  const watchers = new Map<string, Set<(online: boolean) => void>>()

  const find = (friendlyId: string): RoomDetails => {
    const room = data.rooms.find(each => each.friendlyId === friendlyId)
    if (!room) throw new ApiError(404, 'not_found')
    return room
  }
  const change = (friendlyId: string, changes: Partial<RoomDetails>) => {
    const room = find(friendlyId)
    data.rooms = data.rooms.map(each =>
      each === room ? { ...room, ...changes } : each
    )
  }
  const findRecording = (recordId: string): Recording => {
    const recording = data.recordings.find(each => each.recordId === recordId)
    if (!recording) throw new ApiError(404, 'not_found')
    return recording
  }
  const publicRoom = (room: RoomDetails): PublicRoom => ({
    friendlyId: room.friendlyId,
    name: room.name,
    ownerName: room.owner.name,
    online: room.online,
    requireAuthentication: room.settings.glRequireAuthentication === 'true',
    viewerAccessCode: room.settings.glViewerAccessCode !== '',
    moderatorAccessCode: room.settings.glModeratorAccessCode !== '',
    record: room.settings.record === 'true',
    anyoneCanStart: room.settings.glAnyoneCanStart === 'true',
    canStart: room.access !== 'shared'
  })
  const ofRoom = (friendlyId: string) => {
    find(friendlyId)
    return data.recordings.filter(each => each.room.friendlyId === friendlyId)
  }
  const changeRecording = (recordId: string, changes: Partial<Recording>) => {
    const recording = findRecording(recordId)
    data.recordings = data.recordings.map(each =>
      each === recording ? { ...recording, ...changes } : each
    )
  }

  return {
    data,
    setOnline: (friendlyId, online) => {
      change(friendlyId, { online })
      watchers.get(friendlyId)?.forEach(watcher => {
        watcher(online)
      })
    },

    me: () => answer(() => data.me),
    searchPeople: query =>
      answer(() =>
        data.people.filter(
          person =>
            contains(person.email, query) || contains(person.name ?? '', query)
        )
      ),

    rooms: () => answer(() => data.rooms.map(summary)),
    room: friendlyId => answer(() => find(friendlyId)),
    publicRoom: friendlyId => answer(() => publicRoom(find(friendlyId))),
    createRoom: name =>
      answer(() => {
        const { roomLimit } = data.me.limits
        if (roomLimit !== null && data.rooms.length >= roomLimit) {
          throw new ApiError(403, 'room_limit')
        }
        const room = aRoom({ name, owner: alice })
        data.rooms = [...data.rooms, room]
        return summary(room)
      }),
    renameRoom: (friendlyId, name) =>
      answer(() => {
        change(friendlyId, { name })
      }),
    deleteRoom: friendlyId =>
      answer(() => {
        const room = find(friendlyId)
        data.rooms = data.rooms.filter(each => each !== room)
      }),
    startMeeting: friendlyId =>
      answer(() => {
        change(friendlyId, { online: true })
        return {
          status: 'joined',
          url: `https://bbb.test/join/${friendlyId}`
        }
      }),
    joinMeeting: (friendlyId, request) =>
      answer(() => join(find(friendlyId), request)),
    watchRoomStatus: (friendlyId, onStatus) => {
      const watching = watchers.get(friendlyId) ?? new Set()
      watching.add(onStatus)
      watchers.set(friendlyId, watching)
      return () => {
        watching.delete(onStatus)
      }
    },
    changeSetting: (friendlyId, name, value) =>
      answer(() => {
        const { settings } = find(friendlyId)
        change(friendlyId, { settings: { ...settings, [name]: value } })
      }),
    generateAccessCode: (friendlyId, name) =>
      answer(() => {
        const { settings } = find(friendlyId)
        change(friendlyId, {
          settings: { ...settings, [name]: `code-${nextId()}` }
        })
      }),
    uploadPresentation: (friendlyId, file) =>
      answer(() => {
        change(friendlyId, {
          presentation: {
            filename: file.name,
            bytes: file.size,
            uploadedAt: new Date().toISOString()
          }
        })
        files.set(friendlyId, file)
      }),
    removePresentation: friendlyId =>
      answer(() => {
        change(friendlyId, { presentation: null })
        files.delete(friendlyId)
      }),
    downloadPresentation: friendlyId =>
      answer(() => {
        const { presentation } = find(friendlyId)
        if (!presentation) throw new ApiError(404, 'not_found')
        return (
          files.get(friendlyId) ??
          new Blob(['%PDF-1.4'], { type: typeOf(presentation.filename) })
        )
      }),
    shareRoom: (friendlyId, emails) =>
      answer(() => {
        const room = find(friendlyId)
        const known = new Map(data.people.map(person => [person.email, person]))
        change(friendlyId, {
          members: [
            ...room.members,
            ...emails.flatMap(email => known.get(email) ?? [])
          ],
          invites: [
            ...room.invites,
            ...emails.filter(email => !known.has(email))
          ]
        })
      }),
    unshareRoom: (friendlyId, userId) =>
      answer(() => {
        const room = find(friendlyId)
        change(friendlyId, {
          members: room.members.filter(member => member.userId !== userId)
        })
      }),
    removeInvite: (friendlyId, email) =>
      answer(() => {
        const room = find(friendlyId)
        change(friendlyId, {
          invites: room.invites.filter(invite => invite !== email)
        })
      }),

    myRecordings: query =>
      answer(() =>
        data.recordings.filter(recording => contains(recording.name, query))
      ),
    roomRecordings: friendlyId => answer(() => ofRoom(friendlyId)),
    publicRecordings: friendlyId =>
      answer(() =>
        ofRoom(friendlyId).filter(
          recording =>
            recording.visibility === 'Public' ||
            recording.visibility === 'Public/Protected'
        )
      ),
    changeRecording: (recordId, changes) =>
      answer(() => {
        changeRecording(recordId, changes)
      }),
    deleteRecording: recordId =>
      answer(() => {
        const recording = findRecording(recordId)
        data.recordings = data.recordings.filter(each => each !== recording)
      }),
    recordingFile: recordId =>
      answer(() => {
        const video = findRecording(recordId).formats.find(
          format => format.type === 'video'
        )
        if (!video) throw new ApiError(409, 'no_mp4')
        return { url: video.url, size: 42 }
      }),

    adminRooms: query =>
      answer(() =>
        data.rooms
          .filter(room => contains(room.name, query))
          .map((room): Room => ({ ...summary(room), access: 'admin' }))
      ),
    adminRecordings: query =>
      answer(() =>
        data.recordings.filter(recording => contains(recording.name, query))
      ),
    organizationSettings: () => answer(() => data.settings),
    saveOrganizationSettings: settings =>
      answer(() => {
        data.settings = settings
      }),
    roomConfiguration: () => answer(() => data.configuration),
    configureRoomSetting: (name, value) =>
      answer(() => {
        data.configuration = { ...data.configuration, [name]: value }
      })
  }
}
