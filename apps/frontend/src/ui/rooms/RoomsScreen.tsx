import {
  Copy,
  Home,
  Icon,
  Magnifier,
  Online,
  Plus,
  Sharings
} from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Empty,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  ListSkeleton,
  ListSubheader,
  Tooltip,
  Typography,
  useAlert
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'
import { Navigate, useParams } from 'react-router'

import {
  isInScope,
  matchingRooms,
  type Room,
  type RoomScope
} from '@/domain/room'
import { ApiError } from '@/application/api'
import { ListPane } from '@/ds/AppFrame/AppFrame'
import { formatDate, useLang, useT } from '@/ui/i18n/useI18n'
import { useRoom, useRooms, useStartMeeting } from '@/ui/queries/rooms'
import { RoomEditDialog } from '@/ui/rooms/RoomEditDialog'
import { useCopyLink } from '@/ui/rooms/roomLink'
import { RoomMenu } from '@/ui/rooms/RoomMenu'
import { ListSearch } from '@/ui/shell/ListSearch'
import { useNewRoom } from '@/ui/shell/Shell'
import { useDocumentTitle } from '@/ui/useDocumentTitle'
const BASE: Record<RoomScope, string> = { mine: '/rooms', shared: '/shared' }
const HOME: Record<RoomScope, string> = { mine: '/', shared: '/shared' }

/** A room of the list: what it is, and its actions. The row itself is inert. */
function RoomRow({
  room,
  scope
}: {
  room: Room
  scope: RoomScope
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const start = useStartMeeting()
  const copyLink = useCopyLink()
  const { showAlert } = useAlert()
  const details = [
    room.online && room.participants !== null
      ? t('room.participants', { smart_count: room.participants })
      : room.lastSession
        ? t('rooms.lastSession', { date: formatDate(room.lastSession, lang) })
        : t('rooms.noSession'),
    room.access === 'shared'
      ? t('rooms.sharedBy', { name: room.owner.name ?? room.owner.email })
      : null
  ].filter(Boolean)
  return (
    <ListItem divider data-testid="room-row">
      <ListItemIcon>
        <Icon
          icon={
            room.online ? Online : room.access === 'shared' ? Sharings : Home
          }
        />
      </ListItemIcon>
      {/* A room in progress sits under the "In progress" heading */}
      <ListItemText
        primary={room.name}
        secondary={details.join(' · ')}
        slotProps={{ primary: { noWrap: true } }}
      />
      <div className="u-flex u-flex-items-center u-flex-shrink-0 u-pl-half">
        <Tooltip title={t('rooms.copy')}>
          <IconButton
            size="small"
            aria-label={`${t('rooms.copy')} ${room.name}`}
            onClick={() => {
              copyLink(room.friendlyId)
            }}
          >
            <Icon icon={Copy} />
          </IconButton>
        </Tooltip>
        <Button
          variant={room.online ? 'contained' : 'outlined'}
          size="small"
          className="u-ml-half"
          data-testid="start-meeting"
          disabled={start.isPending}
          onClick={() => {
            start.mutate(room.friendlyId, {
              onError: error => {
                const blocked =
                  error instanceof ApiError &&
                  error.code === 'organization_blocked'
                showAlert({
                  message: blocked ? t('room.blocked') : t('app.error'),
                  severity: 'error'
                })
              }
            })
          }}
          aria-label={`${room.online ? t('rooms.join') : t('rooms.start')} ${room.name}`}
        >
          {room.online ? t('rooms.join') : t('rooms.start')}
        </Button>
        <RoomMenu room={room} editTo={`${BASE[scope]}/${room.friendlyId}`} />
      </div>
    </ListItem>
  )
}

function RoomList({ scope }: { scope: RoomScope }): ReactElement {
  const t = useT()
  const newRoom = useNewRoom()
  const [search, setSearch] = useState('')
  const title = scope === 'mine' ? t('rooms.title') : t('rooms.sharedTitle')
  const rooms = useRooms()
  const inScope = (rooms.data ?? []).filter(room => isInScope(room, scope))
  const shown = matchingRooms(inScope, search)
  const online = shown.filter(room => room.online)
  const others = shown.filter(room => !room.online)
  const renderRows = (list: Room[]) =>
    list.map(room => <RoomRow key={room.id} room={room} scope={scope} />)
  return (
    <>
      <ListSearch
        label={t('rooms.search')}
        value={search}
        onChange={setSearch}
      />
      <div className="u-flex u-flex-items-center u-flex-wrap u-mb-1">
        <Typography
          variant="h3"
          component="h1"
          className="u-flex-grow-1 u-mr-1"
        >
          {title}
        </Typography>
      </div>
      {rooms.isPending && <ListSkeleton count={4} />}
      {rooms.isError && (
        <Alert severity="error" role="alert">
          {t('app.error')}
        </Alert>
      )}
      {rooms.data && inScope.length === 0 && (
        <Empty
          iconLook="tile"
          icon={scope === 'mine' ? Home : Sharings}
          title={
            scope === 'mine'
              ? t('rooms.emptyTitle')
              : t('rooms.sharedEmptyTitle')
          }
          text={scope === 'mine' ? t('rooms.empty') : t('rooms.sharedEmpty')}
        >
          {scope === 'mine' && (
            <Button
              variant="contained"
              className="u-mt-1"
              startIcon={<Icon icon={Plus} />}
              onClick={newRoom}
            >
              {t('rooms.new')}
            </Button>
          )}
        </Empty>
      )}
      {rooms.data && inScope.length > 0 && shown.length === 0 && (
        <Empty iconLook="tile" icon={Magnifier} title={t('rooms.noMatch')} />
      )}
      {online.length > 0 && (
        <List
          disablePadding
          subheader={
            <ListSubheader disableSticky>{t('rooms.inProgress')}</ListSubheader>
          }
        >
          {renderRows(online)}
        </List>
      )}
      {others.length > 0 && (
        <List
          disablePadding
          subheader={
            online.length > 0 ? (
              <ListSubheader disableSticky>{t('rooms.others')}</ListSubheader>
            ) : undefined
          }
        >
          {renderRows(others)}
        </List>
      )}
    </>
  )
}

export function RoomsScreen({ scope }: { scope: RoomScope }): ReactElement {
  const t = useT()
  const { friendlyId } = useParams()
  const room = useRoom(friendlyId)
  useDocumentTitle(
    room.data?.name ??
      (scope === 'mine' ? t('rooms.title') : t('rooms.sharedTitle'))
  )
  // A room shared with the user opens under "Shared with me"
  if (friendlyId && scope === 'mine' && room.data?.access === 'shared') {
    return <Navigate to={`/shared/${friendlyId}`} replace />
  }
  return (
    <ListPane>
      <RoomList scope={scope} />
      {friendlyId && (
        <RoomEditDialog
          key={friendlyId}
          friendlyId={friendlyId}
          closeTo={HOME[scope]}
        />
      )}
    </ListPane>
  )
}
