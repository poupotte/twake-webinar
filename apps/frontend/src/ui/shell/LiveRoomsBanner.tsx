import { Icon, Link, Videos } from '@linagora/twake-icons'
import { Button } from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import type { Room } from '@/domain/room'
import { LineBanner } from '@/ds/LineBanner/LineBanner'
import { PlayIcon } from '@/ds/PlayIcon/PlayIcon'
import { useT } from '@/ui/i18n/useI18n'
import { useRooms } from '@/ui/queries/rooms'
import { useCopyLink } from '@/ui/rooms/roomLink'
import { useStartRoom } from '@/ui/rooms/useStartRoom'

function LiveRoom({ room }: { room: Room }): ReactElement {
  const t = useT()
  const copyLink = useCopyLink()
  const { start, pending } = useStartRoom()
  const status = t('liveRooms.inProgress', { name: room.name })
  const text =
    room.participants === null
      ? status
      : `${status} · ${t('room.participants', { smart_count: room.participants })}`
  return (
    <LineBanner
      data-testid="live-room"
      icon={<Icon icon={Videos} size={20} />}
      text={text}
      actions={
        <>
          <Button
            variant="text"
            startIcon={<Icon icon={Link} />}
            aria-label={`${t('rooms.copy')} ${room.name}`}
            onClick={() => {
              copyLink(room.friendlyId)
            }}
          >
            {t('rooms.copy')}
          </Button>
          <Button
            variant="text"
            startIcon={<Icon icon={PlayIcon} />}
            disabled={pending}
            aria-label={`${t('rooms.join')} ${room.name}`}
            onClick={() => {
              start(room.friendlyId)
            }}
          >
            {t('rooms.join')}
          </Button>
        </>
      }
    />
  )
}

/**
 * The rooms in progress the user can join, their own and those shared with
 * them, above every view.
 */
export function LiveRoomsBanner(): ReactElement | null {
  const t = useT()
  const rooms = useRooms()
  const live = (rooms.data ?? []).filter(room => room.online)
  if (live.length === 0) return null
  return (
    <section aria-label={t('liveRooms.label')}>
      {live.map(room => (
        <LiveRoom key={room.id} room={room} />
      ))}
    </section>
  )
}
