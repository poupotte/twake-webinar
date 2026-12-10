import { Link, Pen, Share, Trash } from '@linagora/twake-icons'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { PlayIcon } from '@/ds/PlayIcon/PlayIcon'
import type { Room, RoomScope } from '@/domain/room'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { RowMenu, type RowMenuItem } from '@/ds/RowMenu/RowMenu'
import { useT } from '@/ui/i18n/useI18n'
import { useDeleteRoom, useRenameRoom, useRoom } from '@/ui/queries/rooms'
import { RenameDialog } from '@/ui/rooms/RenameDialog'
import { useCopyLink } from '@/ui/rooms/roomLink'
import { ShareDialog } from '@/ui/rooms/ShareDialog'
import { useCanShare } from '@/ui/rooms/useCanShare'
import { ROOM_TAB_ICONS, roomPath, roomTabs } from '@/ui/rooms/sections'
import { useStartRoom } from '@/ui/rooms/useStartRoom'

type Opened = 'share' | 'rename' | 'delete' | null

/** The share dialog of a room of the list, once its members are read */
function RoomShareDialog({
  friendlyId,
  onClose
}: {
  friendlyId: string
  onClose: () => void
}): ReactElement | null {
  const room = useRoom(friendlyId)
  if (!room.data) return null
  return <ShareDialog room={room.data} open onClose={onClose} />
}

/**
 * The "more actions" of a room, ordered as its page. In its row: anyone
 * starts or joins its meeting and copies its link (the row shows both on
 * hover only), then opens each tab of its page; its owner also shares,
 * renames and deletes it. On its page, which has its own buttons for the
 * meeting, its tabs and its renaming: only the sharing and the deletion,
 * without dividers for so few actions.
 */
export function RoomMenu({
  room,
  scope,
  onDeleted,
  'data-testid': testId = 'room-menu'
}: {
  room: Room
  /** In a row: the list it is in, whose page its tabs open */
  scope?: RoomScope
  /** Once the room is deleted, as leaving its page */
  onDeleted?: () => void
  'data-testid'?: string
}): ReactElement {
  const t = useT()
  const navigate = useNavigate()
  const [opened, setOpened] = useState<Opened>(null)
  const close = () => {
    setOpened(null)
  }
  const rename = useRenameRoom(room.friendlyId, close)
  const remove = useDeleteRoom(() => {
    close()
    onDeleted?.()
  })
  const { start, pending } = useStartRoom()
  const copyLink = useCopyLink()
  const owner = room.access !== 'shared'
  const canShare = useCanShare(room)
  // As in Twake Drive: the meeting first, then the room, its sharing, and
  // its deletion apart at the end
  const inRow: RowMenuItem[][] = scope
    ? [
        [
          {
            label: room.online ? t('rooms.join') : t('rooms.start'),
            icon: PlayIcon,
            disabled: pending,
            onClick: () => {
              start(room.friendlyId)
            }
          },
          {
            label: t('rooms.copy'),
            icon: Link,
            onClick: () => {
              copyLink(room.friendlyId)
            }
          }
        ],
        roomTabs(scope).map(tab => ({
          label: t(`room.tabs.${tab}`),
          icon: ROOM_TAB_ICONS[tab],
          onClick: () => void navigate(roomPath(scope, room.friendlyId, tab))
        }))
      ]
    : []
  const sections: RowMenuItem[][] = [
    ...inRow,
    [
      ...(canShare
        ? [
            {
              label: t('share.open'),
              icon: Share,
              onClick: () => {
                setOpened('share')
              }
            }
          ]
        : []),
      // The page renames it from its general tab
      ...(owner && scope
        ? [
            {
              label: t('common.rename'),
              icon: Pen,
              onClick: () => {
                setOpened('rename')
              }
            }
          ]
        : [])
    ],
    owner
      ? [
          {
            label: t('room.delete'),
            icon: Trash,
            danger: true,
            onClick: () => {
              setOpened('delete')
            }
          }
        ]
      : []
  ]
  return (
    <>
      <RowMenu
        label={t('common.moreActions', { name: room.name })}
        sections={scope ? sections : [sections.flat()]}
        size={scope ? 'small' : 'medium'}
        data-testid={testId}
      />
      {opened === 'share' && (
        <RoomShareDialog friendlyId={room.friendlyId} onClose={close} />
      )}
      <RenameDialog
        open={opened === 'rename'}
        title={t('room.renameTitle')}
        label={t('rooms.name')}
        initial={room.name}
        pending={rename.isPending}
        failed={rename.isError}
        onSubmit={name => {
          rename.mutate(name)
        }}
        onClose={close}
      />
      <ConfirmDialog
        open={opened === 'delete'}
        danger
        title={t('room.delete')}
        text={t('room.deleteConfirm', { name: room.name })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          remove.mutate(room.friendlyId)
        }}
        onClose={close}
      />
    </>
  )
}
