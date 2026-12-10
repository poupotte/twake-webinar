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
  ListItemIcon,
  ListItemText,
  ListSkeleton,
  ListSubheader,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'
import { Link as RouterLink, Navigate, useParams } from 'react-router'

import {
  isInScope,
  matchingRooms,
  type Room,
  type RoomScope
} from '@/domain/room'
import { ActionListItem } from '@/ds/ActionListItem/ActionListItem'
import { ListPane } from '@/ds/AppFrame/AppFrame'
import { ListItemLink } from '@/ds/ListItemLink/ListItemLink'
import { formatDate, useLang, useT } from '@/ui/i18n/useI18n'
import { useRoom, useRooms, useStartMeeting } from '@/ui/queries/rooms'
import { RoomPanel } from '@/ui/rooms/RoomDetail'
import { useCopyLink } from '@/ui/rooms/roomLink'
import { ListSearch } from '@/ui/shell/ListSearch'
import { useNewRoom } from '@/ui/shell/Shell'
import { useDocumentTitle } from '@/ui/useDocumentTitle'
const BASE: Record<RoomScope, string> = { mine: '/rooms', shared: '/shared' }
const HOME: Record<RoomScope, string> = { mine: '/', shared: '/shared' }

function RoomRow({
  room,
  scope,
  selected
}: {
  room: Room
  scope: RoomScope
  selected: boolean
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const start = useStartMeeting()
  const copyLink = useCopyLink()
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
    <ActionListItem disablePadding divider data-testid="room-row">
      <ListItemLink
        component={RouterLink}
        to={`${BASE[scope]}/${room.friendlyId}`}
        selected={selected}
      >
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
      </ListItemLink>
      <div className="u-flex u-flex-items-center u-flex-shrink-0 u-ph-half">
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
          disabled={start.isPending}
          onClick={() => {
            start.mutate(room.friendlyId)
          }}
          aria-label={`${room.online ? t('rooms.join') : t('rooms.start')} ${room.name}`}
        >
          {room.online ? t('rooms.join') : t('rooms.start')}
        </Button>
      </div>
    </ActionListItem>
  )
}

function RoomList({
  scope,
  selected
}: {
  scope: RoomScope
  selected: string | undefined
}): ReactElement {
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
    list.map(room => (
      <RoomRow
        key={room.id}
        room={room}
        scope={scope}
        selected={room.friendlyId === selected}
      />
    ))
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
      <RoomList scope={scope} selected={friendlyId} />
      {friendlyId && (
        <RoomPanel
          key={friendlyId}
          friendlyId={friendlyId}
          closeTo={HOME[scope]}
        />
      )}
    </ListPane>
  )
}
