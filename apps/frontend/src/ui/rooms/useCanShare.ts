import type { Room } from '@/domain/room'
import { useMe } from '@/ui/queries/account'

/**
 * Whether the user may share the room: its owner, in an organization that
 * lets its members share rooms.
 */
export function useCanShare(room: Pick<Room, 'access'>): boolean {
  const me = useMe()
  if (room.access === 'shared') return false
  if (me.data === undefined) return false
  return Boolean(me.data.organizationId) && me.data.limits.shareRooms
}
