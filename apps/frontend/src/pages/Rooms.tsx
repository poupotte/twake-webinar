import { Copy, Home, Icon, Online, Plus, Sharings } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  CircularProgress,
  Empty,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  ListSkeleton,
  ListSubheader,
  TextField,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import { useQuery } from '@tanstack/react-query'
import type { Room } from '@twake-bbb/api-contract'
import { useState, type ReactElement } from 'react'
import { Link as RouterLink, Navigate, useParams } from 'react-router'

import { useDocumentTitle, useLang, useT } from '@/App'
import { ListItemLink } from '@/ds/ListItemLink/ListItemLink'
import { SplitView } from '@/ds/SplitView/SplitView'
import { api, ApiError } from '@/session'
import {
  formatDate,
  useCopyLink,
  useRoom,
  useStartMeeting
} from '@/ui/rooms/hooks'
import { RoomDetail } from '@/ui/rooms/RoomDetail'
import { useNewRoom } from '@/ui/Shell'

type Scope = 'mine' | 'shared'
const BASE: Record<Scope, string> = { mine: '/rooms', shared: '/shared' }
const HOME: Record<Scope, string> = { mine: '/', shared: '/shared' }

function RoomRow({
  room,
  scope,
  selected
}: {
  room: Room
  scope: Scope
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
    <ListItem disablePadding divider data-testid="room-row">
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
        <Button
          variant={room.online ? 'contained' : 'outlined'}
          size="small"
          disabled={start.isPending}
          onClick={() => {
            start.mutate(room.friendlyId)
          }}
          aria-label={`${room.online ? t('rooms.join') : t('rooms.start')} ${room.name}`}
        >
          {room.online ? t('rooms.join') : t('rooms.start')}
        </Button>
        <Tooltip title={t('rooms.copy')}>
          <IconButton
            aria-label={`${t('rooms.copy')} ${room.name}`}
            onClick={() => {
              copyLink(room.friendlyId)
            }}
          >
            <Icon icon={Copy} />
          </IconButton>
        </Tooltip>
      </div>
    </ListItem>
  )
}

function RoomList({
  scope,
  selected
}: {
  scope: Scope
  selected: string | undefined
}): ReactElement {
  const t = useT()
  const newRoom = useNewRoom()
  const [search, setSearch] = useState('')
  const title = scope === 'mine' ? t('rooms.title') : t('rooms.sharedTitle')
  const rooms = useQuery({
    queryKey: ['rooms'],
    queryFn: () => api<{ rooms: Room[] }>('/api/rooms'),
    refetchInterval: 15_000
  })
  const inScope = (rooms.data?.rooms ?? []).filter(
    room => (room.access === 'shared') === (scope === 'shared')
  )
  const query = search.trim().toLowerCase()
  const shown = inScope.filter(room => room.name.toLowerCase().includes(query))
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
      <div className="u-flex u-flex-items-center u-flex-wrap u-mb-1">
        <Typography
          variant="h3"
          component="h1"
          className="u-flex-grow-1 u-mr-1"
        >
          {title}
        </Typography>
        {inScope.length > 0 && (
          <TextField
            size="small"
            type="search"
            label={t('rooms.search')}
            value={search}
            onChange={event => {
              setSearch(event.target.value)
            }}
          />
        )}
      </div>
      {rooms.isPending && <ListSkeleton count={4} />}
      {rooms.isError && (
        <Alert severity="error" role="alert">
          {t('app.error')}
        </Alert>
      )}
      {rooms.data && inScope.length === 0 && (
        <Empty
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
              startIcon={<Icon icon={Plus} />}
              onClick={newRoom}
            >
              {t('rooms.new')}
            </Button>
          )}
        </Empty>
      )}
      {rooms.data && inScope.length > 0 && shown.length === 0 && (
        <Typography color="text.secondary">{t('rooms.noMatch')}</Typography>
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

function Detail({
  friendlyId,
  scope
}: {
  friendlyId: string
  scope: Scope
}): ReactElement {
  const t = useT()
  const room = useRoom(friendlyId)
  if (room.isPending) return <CircularProgress aria-label={t('app.loading')} />
  if (room.isError) {
    return (
      <Alert severity="error" role="alert">
        {room.error instanceof ApiError && room.error.status === 404
          ? t('app.notFound')
          : t('app.error')}
      </Alert>
    )
  }
  return <RoomDetail room={room.data} closeTo={HOME[scope]} />
}

export function RoomsPage({ scope }: { scope: Scope }): ReactElement {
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
    <SplitView
      list={<RoomList scope={scope} selected={friendlyId} />}
      detail={
        friendlyId ? (
          <Detail friendlyId={friendlyId} scope={scope} />
        ) : undefined
      }
      detailLabel={room.data?.name ?? t('room.detail')}
    />
  )
}
