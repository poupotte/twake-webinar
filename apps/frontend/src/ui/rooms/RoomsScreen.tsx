import {
  Icon,
  Link,
  Magnifier,
  Peoples,
  Plus,
  Sharings
} from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Chip,
  Empty,
  IconButton,
  ListSkeleton,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import {
  isInScope,
  matchingRooms,
  sortedRooms,
  type Room,
  type RoomScope,
  type RoomSortKey
} from '@/domain/room'
import { PlayIcon } from '@/ds/PlayIcon/PlayIcon'
import { ListPane } from '@/ds/AppFrame/AppFrame'
import {
  NAME_MAX_WIDTH,
  DataTable,
  DataTableCell,
  DataTableRow,
  MenuCell,
  type DataTableColumn,
  type DataTableSort
} from '@/ds/DataTable/DataTable'
import { useLang, useT } from '@/ui/i18n/useI18n'
import { useRooms } from '@/ui/queries/rooms'
import { roomPath } from '@/ui/rooms/sections'
import { useCopyLink } from '@/ui/rooms/roomLink'
import { ShortDate } from '@/ui/shell/ShortDate'
import { RoomMenu } from '@/ui/rooms/RoomMenu'
import { useStartRoom } from '@/ui/rooms/useStartRoom'
import { ListSearch } from '@/ui/shell/ListSearch'
import { useNewRoom } from '@/ui/shell/Shell'
import { useDocumentTitle } from '@/ui/useDocumentTitle'

/** A room of the list: its name, its last session, and its actions. */
function RoomRow({
  room,
  scope
}: {
  room: Room
  scope: RoomScope
}): ReactElement {
  const t = useT()
  const navigate = useNavigate()
  const { start, pending } = useStartRoom()
  const copyLink = useCopyLink()
  const participants =
    room.online && room.participants !== null
      ? t('room.participants', { smart_count: room.participants })
      : null
  const startLabel = room.online ? t('rooms.join') : t('rooms.start')
  return (
    <DataTableRow
      hover
      data-testid="room-row"
      onOpen={() => void navigate(roomPath(scope, room.friendlyId))}
    >
      <DataTableCell>
        <div className="u-flex u-flex-items-center">
          <Icon className="u-mr-1 u-flex-shrink-0" icon={Peoples} />
          <div className="u-ellipsis">
            <Typography variant="body1" noWrap>
              {room.name}
            </Typography>
            {room.access === 'shared' && (
              <Typography variant="caption" color="textSecondary" noWrap>
                {t('rooms.sharedBy', {
                  name: room.owner.name ?? room.owner.email
                })}
              </Typography>
            )}
          </div>
        </div>
      </DataTableCell>
      <DataTableCell>
        <div className="u-flex u-flex-items-center">
          {room.online && (
            <Chip
              size="small"
              color="success"
              label={t('rooms.online')}
              className="u-mr-half"
            />
          )}
          {participants && (
            <Typography variant="body2" color="textSecondary" noWrap>
              {participants}
            </Typography>
          )}
          {!room.online &&
            (room.lastSession ? (
              <ShortDate value={room.lastSession} />
            ) : (
              <ShortDate
                value={room.createdAt}
                format={date => t('rooms.created', { date })}
              />
            ))}
        </div>
      </DataTableCell>
      <MenuCell
        actions={
          <>
            <Tooltip title={startLabel}>
              <IconButton
                size="small"
                data-testid="start-meeting"
                disabled={pending}
                aria-label={`${startLabel} ${room.name}`}
                onClick={() => {
                  start(room.friendlyId)
                }}
              >
                <Icon icon={PlayIcon} />
              </IconButton>
            </Tooltip>
            <Tooltip title={t('rooms.copy')}>
              <IconButton
                size="small"
                aria-label={`${t('rooms.copy')} ${room.name}`}
                onClick={() => {
                  copyLink(room.friendlyId)
                }}
              >
                <Icon icon={Link} />
              </IconButton>
            </Tooltip>
          </>
        }
      >
        <RoomMenu room={room} scope={scope} />
      </MenuCell>
    </DataTableRow>
  )
}

function RoomList({ scope }: { scope: RoomScope }): ReactElement {
  const t = useT()
  const newRoom = useNewRoom()
  const lang = useLang()
  const [search, setSearch] = useState('')
  // As in Twake Drive, the latest first
  const [sort, setSort] = useState<DataTableSort<RoomSortKey>>({
    by: 'lastSession',
    direction: 'desc'
  })
  const columns: DataTableColumn<RoomSortKey | 'menu'>[] = [
    {
      id: 'name',
      label: t('rooms.columns.name'),
      sortable: true,
      maxWidth: NAME_MAX_WIDTH
    },
    {
      id: 'lastSession',
      narrowWidth: '9rem',
      label: t('rooms.columns.lastSession'),
      width: '16rem',
      sortable: true
    },
    // The menu, and the start and copy buttons on hover
    { id: 'menu', width: '8rem', narrowWidth: '3.5rem' }
  ]
  const title = scope === 'mine' ? t('rooms.title') : t('rooms.sharedTitle')
  const rooms = useRooms()
  const inScope = (rooms.data ?? []).filter(room => isInScope(room, scope))
  const shown = sortedRooms(matchingRooms(inScope, search), sort, lang)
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
          icon={scope === 'mine' ? Peoples : Sharings}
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
      {shown.length > 0 && (
        <DataTable
          columns={columns}
          sort={sort}
          onSortChange={next => {
            if (next.by !== 'menu') setSort({ ...next, by: next.by })
          }}
        >
          {renderRows(shown)}
        </DataTable>
      )}
    </>
  )
}

export function RoomsScreen({ scope }: { scope: RoomScope }): ReactElement {
  const t = useT()
  useDocumentTitle(scope === 'mine' ? t('rooms.title') : t('rooms.sharedTitle'))
  return (
    <ListPane>
      <RoomList scope={scope} />
    </ListPane>
  )
}
