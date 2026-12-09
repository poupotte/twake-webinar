import type {
  OrganizationRole,
  RoomSettings
} from '@twake-webinar/api-contract'

export type Actor =
  | { kind: 'guest' }
  | {
      kind: 'user'
      userId: string
      organizationId: string | null
      role: OrganizationRole | null
    }

export interface RoomFacts {
  ownerId: string
  organizationId: string | null
  memberIds: readonly string[]
}

export const actions = [
  'view',
  'rename',
  'delete',
  'configure',
  'share',
  'presentation',
  'start',
  'startAsModerator',
  'listRecordings',
  'manageRecordings'
] as const
export type Action = (typeof actions)[number]

export type Relation = 'owner' | 'shared' | 'admin' | 'none'

export const isAdminRole = (role: OrganizationRole | null) =>
  role === 'owner' || role === 'admin'

/** How the actor stands to the room. One function decides every right. */
export function relationTo(actor: Actor, room: RoomFacts): Relation {
  if (actor.kind === 'guest') return 'none'
  if (actor.userId === room.ownerId) return 'owner'
  // Rooms are shared within one organization only, never between B2C users.
  if (room.organizationId === null) return 'none'
  if (actor.organizationId !== room.organizationId) return 'none'
  if (room.memberIds.includes(actor.userId)) return 'shared'
  if (isAdminRole(actor.role)) return 'admin'
  return 'none'
}

const RIGHTS: Record<Relation, readonly Action[]> = {
  owner: actions,
  // As Greenlight's shared access: the room page, starting, the recordings.
  shared: [
    'view',
    'presentation',
    'start',
    'startAsModerator',
    'listRecordings',
    'manageRecordings'
  ],
  // The admin area of the organization.
  admin: actions,
  none: []
}

export function can(actor: Actor, room: RoomFacts, action: Action): boolean {
  return RIGHTS[relationTo(actor, room)].includes(action)
}

export type JoinDecision =
  | { allowed: true; moderator: boolean; mayStart: boolean }
  | {
      allowed: false
      reason: 'authentication_required' | 'access_code'
    }

/**
 * The join rules of Greenlight: who may enter a room and as what. A person
 * who may start the room is a moderator; else the access codes and the
 * room's switches decide.
 */
export function decideJoin(
  actor: Actor,
  room: RoomFacts,
  settings: RoomSettings,
  accessCode: string | undefined
): JoinDecision {
  if (can(actor, room, 'startAsModerator')) {
    return { allowed: true, moderator: true, mayStart: true }
  }
  if (settings.glRequireAuthentication === 'true' && actor.kind === 'guest') {
    return { allowed: false, reason: 'authentication_required' }
  }
  const code = accessCode?.trim().toLowerCase() ?? ''
  const moderatorCode = settings.glModeratorAccessCode
  const viewerCode = settings.glViewerAccessCode
  const byModeratorCode = moderatorCode !== '' && code === moderatorCode
  if (!byModeratorCode && viewerCode !== '' && code !== viewerCode) {
    return { allowed: false, reason: 'access_code' }
  }
  if (
    !byModeratorCode &&
    viewerCode === '' &&
    moderatorCode !== '' &&
    code !== '' &&
    code !== moderatorCode
  ) {
    return { allowed: false, reason: 'access_code' }
  }
  const moderator =
    byModeratorCode || settings.glAnyoneJoinAsModerator === 'true'
  const anyoneCanStart = settings.glAnyoneCanStart === 'true'
  return {
    allowed: true,
    moderator,
    mayStart: anyoneCanStart || byModeratorCode
  }
}
