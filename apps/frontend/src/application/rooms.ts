import type { Room, RoomDetails, RoomSettingName } from '@/domain/room'

/** A room as its join page shows it, to anyone with the link */
export interface PublicRoom {
  friendlyId: string
  name: string
  ownerName: string | null
  online: boolean
  requireAuthentication: boolean
  viewerAccessCode: boolean
  moderatorAccessCode: boolean
  record: boolean
  anyoneCanStart: boolean
  /** The person is signed in and may manage the room */
  canStart: boolean
}

export type JoinRefusal =
  | 'authentication_required'
  | 'access_code'
  | 'recording_consent'
  | 'name_required'
  | 'organization_blocked'

/** `joined` gives the URL of the meeting on BBB */
export type JoinOutcome =
  | { status: 'joined'; url: string }
  | { status: 'waiting' }
  | { status: 'refused'; reason: JoinRefusal }

export interface JoinRequest {
  /** The name of a guest; the signed-in person joins under their own */
  name?: string
  accessCode?: string
  recordingConsent: boolean
}

/** Rejects with an ApiError when the backend refuses the request. */
export interface RoomsApi {
  /** The rooms of the person and the ones shared with them */
  rooms: () => Promise<Room[]>
  room: (friendlyId: string) => Promise<RoomDetails>
  publicRoom: (friendlyId: string) => Promise<PublicRoom>
  createRoom: (name: string) => Promise<Room>
  renameRoom: (friendlyId: string, name: string) => Promise<void>
  deleteRoom: (friendlyId: string) => Promise<void>
  startMeeting: (friendlyId: string) => Promise<JoinOutcome>
  joinMeeting: (
    friendlyId: string,
    request: JoinRequest
  ) => Promise<JoinOutcome>
  /**
   * Calls back each time the server tells whether the meeting is online, for
   * a guest who waits. Returns the function that stops listening.
   */
  watchRoomStatus: (
    friendlyId: string,
    onStatus: (online: boolean) => void
  ) => () => void
  changeSetting: (
    friendlyId: string,
    name: RoomSettingName,
    value: string
  ) => Promise<void>
  /** A new random access code, which replaces the one before */
  generateAccessCode: (
    friendlyId: string,
    name: RoomSettingName
  ) => Promise<void>
  uploadPresentation: (friendlyId: string, file: File) => Promise<void>
  removePresentation: (friendlyId: string) => Promise<void>
  /** The presentation's file, with the type it was uploaded with */
  downloadPresentation: (friendlyId: string) => Promise<Blob>
  /** Shares with the people, or invites the addresses nobody signed in with */
  shareRoom: (friendlyId: string, emails: string[]) => Promise<void>
  unshareRoom: (friendlyId: string, userId: string) => Promise<void>
  removeInvite: (friendlyId: string, email: string) => Promise<void>
}
