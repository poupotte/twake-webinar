import { Gear, Pen, Share, Trash, Videos } from '@linagora/twake-icons'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import type { Room } from '@/domain/room'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { RowMenu, type RowMenuItem } from '@/ds/RowMenu/RowMenu'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { useDeleteRoom, useRenameRoom, useRoom } from '@/ui/queries/rooms'
import { RenameDialog } from '@/ui/rooms/RenameDialog'
import { ShareDialog } from '@/ui/rooms/ShareDialog'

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
 * The "more actions" of a room row: its owner edits it, lists its
 * recordings, shares, renames and deletes it; a member edits it and lists
 * its recordings.
 */
export function RoomMenu({
  room,
  editTo
}: {
  room: Room
  /** The address of the room's edit modal */
  editTo: string
}): ReactElement {
  const t = useT()
  const navigate = useNavigate()
  const me = useMe()
  const [opened, setOpened] = useState<Opened>(null)
  const close = () => {
    setOpened(null)
  }
  const rename = useRenameRoom(room.friendlyId, close)
  const remove = useDeleteRoom(close)
  const owner = room.access !== 'shared'
  const canShare =
    owner &&
    Boolean(me.data?.organizationId) &&
    me.data?.limits.shareRooms === true
  const items: RowMenuItem[] = [
    {
      label: t('room.edit'),
      icon: Gear,
      onClick: () => void navigate(editTo)
    },
    {
      label: t('recordings.title'),
      icon: Videos,
      onClick: () =>
        void navigate(
          `/recordings?${new URLSearchParams({ room: room.friendlyId }).toString()}`
        )
    },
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
    ...(owner
      ? [
          {
            label: t('common.rename'),
            icon: Pen,
            onClick: () => {
              setOpened('rename')
            }
          },
          {
            label: t('room.delete'),
            icon: Trash,
            danger: true,
            onClick: () => {
              setOpened('delete')
            }
          }
        ]
      : [])
  ]
  return (
    <>
      <RowMenu
        label={t('common.moreActions', { name: room.name })}
        items={items}
        data-testid="room-menu"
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
