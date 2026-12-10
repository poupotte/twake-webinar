import {
  Alert,
  AlertProvider,
  CircularProgress,
  FixedDialog
} from '@linagora/twake-mui'
import { useCallback, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { ApiError } from '@/application/api'
import { useT } from '@/ui/i18n/useI18n'
import { useRoom } from '@/ui/queries/rooms'
import { RoomPresentation } from '@/ui/rooms/RoomPresentation'
import { RoomRecordings } from '@/ui/rooms/RoomRecordings'
import { RoomSettingsList } from '@/ui/rooms/RoomSettingsList'

/**
 * The room opened from its "Edit" action, in a modal as Twake Drive edits a
 * folder: its settings, presentation and recordings, each saved as soon as it
 * changes. Its address is the room's, so that it can be linked to.
 */
export function RoomEditDialog({
  friendlyId,
  closeTo
}: {
  friendlyId: string
  closeTo: string
}): ReactElement {
  const t = useT()
  const navigate = useNavigate()
  const room = useRoom(friendlyId)
  const close = useCallback(() => void navigate(closeTo), [navigate, closeTo])
  // A member of a shared room manages its presentation and recordings only
  const manage = room.data?.access !== 'shared'
  return (
    <FixedDialog
      open
      size="medium"
      onClose={close}
      data-testid="room-detail"
      componentsProps={{
        dialogTitle: { 'data-testid': 'room-title' } as object
      }}
      title={room.data?.name ?? t('room.detail')}
      content={
        room.isSuccess ? (
          // The modal hides the rest of the page from screen readers, the
          // alerts of the app included: its own show inside it
          <AlertProvider>
            {manage && <RoomSettingsList room={room.data} />}
            <RoomPresentation room={room.data} manage={manage} />
            <RoomRecordings room={room.data} />
          </AlertProvider>
        ) : room.isPending ? (
          <CircularProgress aria-label={t('app.loading')} />
        ) : (
          <Alert severity="error" role="alert">
            {room.error instanceof ApiError && room.error.status === 404
              ? t('app.notFound')
              : t('app.error')}
          </Alert>
        )
      }
    />
  )
}
