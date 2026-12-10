import type { RoomScope } from '@/domain/room'

/** The sections of a room's page, one after the other */
export type RoomSection = 'presentation' | 'settings'

/**
 * Its presentation first, then its settings. A member of a shared room
 * manages its presentation only.
 */
export const roomSections = (scope: RoomScope): RoomSection[] =>
  scope === 'mine' ? ['presentation', 'settings'] : ['presentation']

/** The list a room belongs to, and where its page goes back to */
export const ROOMS_HOME: Record<RoomScope, string> = {
  mine: '/',
  shared: '/shared'
}

const BASE: Record<RoomScope, string> = { mine: '/rooms', shared: '/shared' }

export const roomPath = (scope: RoomScope, friendlyId: string): string =>
  `${BASE[scope]}/${friendlyId}`
