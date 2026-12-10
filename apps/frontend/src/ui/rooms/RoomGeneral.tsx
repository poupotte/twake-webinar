import { Button, Typography } from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'

import type { RoomDetails } from '@/domain/room'
import { useT } from '@/ui/i18n/useI18n'
import { useRenameRoom } from '@/ui/queries/rooms'
import { DetailSection } from '@/ui/rooms/DetailSection'
import { RenameDialog } from '@/ui/rooms/RenameDialog'
import { RoomPresentation } from '@/ui/rooms/RoomPresentation'

/**
 * The general tab of a room's page: its name, which its owner renames, and
 * its presentation.
 */
export function RoomGeneral({
  room,
  manage
}: {
  room: RoomDetails
  /** The owner renames the room and manages its presentation */
  manage: boolean
}): ReactElement {
  const t = useT()
  const [renaming, setRenaming] = useState(false)
  const close = () => {
    setRenaming(false)
  }
  const rename = useRenameRoom(room.friendlyId, close)
  return (
    <>
      <DetailSection title={t('rooms.name')}>
        <div className="u-flex u-flex-items-center u-mb-1">
          <Typography
            className="u-flex-grow-1 u-ellipsis u-mr-1"
            data-testid="room-name"
          >
            {room.name}
          </Typography>
          {manage && (
            <Button
              variant="outlined"
              size="small"
              onClick={() => {
                setRenaming(true)
              }}
            >
              {t('common.rename')}
            </Button>
          )}
        </div>
      </DetailSection>
      <RoomPresentation room={room} manage={manage} />
      <RenameDialog
        open={renaming}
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
    </>
  )
}
