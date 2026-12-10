import { Icon, Previous } from '@linagora/twake-icons'
import {
  Alert,
  CircularProgress,
  IconButton,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import type { ReactElement } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'

import { ApiError } from '@/application/api'
import type { RoomScope } from '@/domain/room'
import { ListPane } from '@/ds/AppFrame/AppFrame'
import { useT } from '@/ui/i18n/useI18n'
import { useRoom } from '@/ui/queries/rooms'
import { RoomPresentation } from '@/ui/rooms/RoomPresentation'
import { RoomSettingsList } from '@/ui/rooms/RoomSettingsList'
import { ROOMS_HOME, roomPath, roomSections } from '@/ui/rooms/sections'
import { useDocumentTitle } from '@/ui/useDocumentTitle'

/**
 * The page of a room, opened from its "Settings" action: its presentation,
 * then its settings, on one page. Each change is saved at once.
 */
export function RoomScreen({ scope }: { scope: RoomScope }): ReactElement {
  const t = useT()
  const navigate = useNavigate()
  const { friendlyId = '' } = useParams()
  const room = useRoom(friendlyId)
  const list = scope === 'mine' ? t('rooms.title') : t('rooms.sharedTitle')
  useDocumentTitle(room.data?.name ?? list)

  // A room shared with the user opens under "Shared with me"
  if (scope === 'mine' && room.data?.access === 'shared') {
    return <Navigate to={roomPath('shared', friendlyId)} replace />
  }
  const shown = roomSections(scope)
  const back = t('room.back', { list })
  return (
    <ListPane data-testid="room-detail">
      <div className="u-flex u-flex-items-center u-mb-1">
        <Tooltip title={back}>
          <IconButton
            className="u-mr-half"
            aria-label={back}
            onClick={() => void navigate(ROOMS_HOME[scope])}
          >
            <Icon icon={Previous} />
          </IconButton>
        </Tooltip>
        <Typography variant="h3" component="h1" noWrap data-testid="room-title">
          {room.data?.name ?? t('room.detail')}
        </Typography>
      </div>
      {room.isSuccess ? (
        shown.map(part =>
          part === 'presentation' ? (
            <RoomPresentation
              key={part}
              room={room.data}
              manage={scope === 'mine'}
            />
          ) : (
            <RoomSettingsList key={part} room={room.data} />
          )
        )
      ) : room.isPending ? (
        <CircularProgress aria-label={t('app.loading')} />
      ) : (
        <Alert severity="error" role="alert">
          {room.error instanceof ApiError && room.error.status === 404
            ? t('app.notFound')
            : t('app.error')}
        </Alert>
      )}
    </ListPane>
  )
}
