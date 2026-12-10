import { Gear, InfoOutlined, Videos } from '@linagora/twake-icons'

import type { RoomScope } from '@/domain/room'

/** The tabs of a room's page, in their order */
export type RoomTab = 'general' | 'settings' | 'recordings'

/**
 * The owner sees every tab. A member of a shared room sees its name, its
 * presentation and its recordings.
 */
export const roomTabs = (scope: RoomScope): RoomTab[] =>
  scope === 'shared'
    ? ['general', 'recordings']
    : ['general', 'settings', 'recordings']

export const isRoomTab = (value: string | undefined): value is RoomTab =>
  value === 'general' || value === 'settings' || value === 'recordings'

/** The icon of each tab, in the tabs and in the menu of a room's row */
export const ROOM_TAB_ICONS = {
  general: InfoOutlined,
  settings: Gear,
  recordings: Videos
} as const

/** The list a room belongs to, and where its page goes back to */
export const ROOMS_HOME: Record<RoomScope, string> = {
  mine: '/',
  shared: '/shared'
}

const BASE: Record<RoomScope, string> = { mine: '/rooms', shared: '/shared' }

/** The page of a room, on its general tab unless another is given */
export const roomPath = (
  scope: RoomScope,
  friendlyId: string,
  tab: RoomTab = 'general'
): string =>
  tab === 'general'
    ? `${BASE[scope]}/${friendlyId}`
    : `${BASE[scope]}/${friendlyId}/${tab}`
