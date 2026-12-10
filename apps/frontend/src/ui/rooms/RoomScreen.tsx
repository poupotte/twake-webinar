import { Icon, Link as LinkIcon, Previous } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Tab,
  Tabs,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import { useId, type ReactElement } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'

import { PlayIcon } from '@/ds/PlayIcon/PlayIcon'
import { ApiError } from '@/application/api'
import type { RoomDetails, RoomScope } from '@/domain/room'
import { ListPane } from '@/ds/AppFrame/AppFrame'
import { useT } from '@/ui/i18n/useI18n'
import { useRoom } from '@/ui/queries/rooms'
import { RoomRecordings } from '@/ui/recordings/RecordingsScreen'
import { RoomGeneral } from '@/ui/rooms/RoomGeneral'
import { RoomSettingsList } from '@/ui/rooms/RoomSettingsList'
import {
  ROOM_TAB_ICONS,
  ROOMS_HOME,
  isRoomTab,
  roomPath,
  roomTabs,
  type RoomTab
} from '@/ui/rooms/sections'
import { RoomMenu } from '@/ui/rooms/RoomMenu'
import { useCopyLink } from '@/ui/rooms/roomLink'
import { useStartRoom } from '@/ui/rooms/useStartRoom'
import { useDocumentTitle } from '@/ui/useDocumentTitle'

function TabContent({
  tab,
  room,
  scope
}: {
  tab: RoomTab
  room: RoomDetails
  scope: RoomScope
}): ReactElement {
  const t = useT()
  switch (tab) {
    case 'general':
      return <RoomGeneral room={room} manage={scope === 'mine'} />
    case 'settings':
      return <RoomSettingsList room={room} />
    case 'recordings':
      return (
        <>
          {room.recordingsProcessing > 0 && (
            <Chip
              className="u-mb-1"
              variant="outlined"
              icon={<CircularProgress size={14} />}
              label={t('room.processing', {
                smart_count: room.recordingsProcessing
              })}
            />
          )}
          <RoomRecordings
            friendlyId={room.friendlyId}
            q=""
            processing={room.recordingsProcessing}
          />
        </>
      )
  }
}

/** That a meeting is in progress in the room, and with how many people */
function RoomOnline({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  return (
    <div
      className="u-flex u-flex-items-center u-mr-1"
      data-testid="room-online"
    >
      <Chip
        size="small"
        color="success"
        label={t('rooms.online')}
        className="u-mr-half"
      />
      {room.participants !== null && (
        <Typography variant="body2" color="textSecondary" noWrap>
          {t('room.participants', { smart_count: room.participants })}
        </Typography>
      )}
    </div>
  )
}

/**
 * Starts or joins the meeting of the room and copies its link; its owner
 * shares and deletes it from the menu beside them.
 */
function RoomActions({
  room,
  scope
}: {
  room: RoomDetails
  scope: RoomScope
}): ReactElement {
  const t = useT()
  const navigate = useNavigate()
  const { start, pending } = useStartRoom()
  const copyLink = useCopyLink()
  return (
    <div className="u-flex u-flex-items-center u-flex-shrink-0 u-ml-auto">
      <Button
        variant="outlined"
        className="u-mr-half"
        startIcon={<Icon icon={LinkIcon} />}
        onClick={() => {
          copyLink(room.friendlyId)
        }}
      >
        {t('rooms.copy')}
      </Button>
      <Button
        variant="contained"
        startIcon={<Icon icon={PlayIcon} />}
        disabled={pending}
        onClick={() => {
          start(room.friendlyId)
        }}
        data-testid="room-start"
      >
        {room.online ? t('rooms.join') : t('rooms.start')}
      </Button>
      {room.access !== 'shared' && (
        <div className="u-ml-half">
          <RoomMenu
            room={room}
            onDeleted={() =>
              void navigate(ROOMS_HOME[scope], { replace: true })
            }
            data-testid="room-page-menu"
          />
        </div>
      )}
    </div>
  )
}

/** The tabs of a loaded room, and the content of the one in the address */
function RoomTabs({
  room,
  scope,
  tab
}: {
  room: RoomDetails
  scope: RoomScope
  tab: string | undefined
}): ReactElement {
  const t = useT()
  const id = useId()
  const tabs = roomTabs(scope)
  const current = tab ?? 'general'
  // A tab the user cannot see, or none of the page: its general tab
  if (!isRoomTab(current) || !tabs.includes(current)) {
    return <Navigate to={roomPath(scope, room.friendlyId)} replace />
  }
  return (
    <>
      {/* As wide as its tabs, as the segmented tabs of Twake Mail */}
      <div className="u-flex u-mb-1">
        <Tabs
          segmented
          variant="scrollable"
          scrollButtons={false}
          value={current}
          aria-label={t('room.tabsLabel', { name: room.name })}
        >
          {tabs.map(each => (
            <Tab
              key={each}
              value={each}
              label={t(`room.tabs.${each}`)}
              icon={<Icon icon={ROOM_TAB_ICONS[each]} />}
              iconPosition="start"
              id={`${id}-${each}`}
              aria-controls={`${id}-panel`}
              component={Link}
              to={roomPath(scope, room.friendlyId, each)}
              replace
              data-testid={`room-tab-${each}`}
            />
          ))}
        </Tabs>
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${current}`}
        data-testid={`room-panel-${current}`}
      >
        <TabContent tab={current} room={room} scope={scope} />
      </div>
    </>
  )
}

/**
 * The page of a room, opened by a double click on its row or from its menu:
 * its general information, its settings and its recordings,
 * each in a tab with its own address. Each change is saved at once.
 */
export function RoomScreen({ scope }: { scope: RoomScope }): ReactElement {
  const t = useT()
  const navigate = useNavigate()
  const { friendlyId = '', tab } = useParams()
  const room = useRoom(friendlyId)
  const list = scope === 'mine' ? t('rooms.title') : t('rooms.sharedTitle')
  useDocumentTitle(room.data?.name ?? list)

  // A room shared with the user opens under "Shared with me"
  if (scope === 'mine' && room.data?.access === 'shared') {
    return <Navigate to={roomPath('shared', friendlyId)} replace />
  }
  const back = t('room.back', { list })
  return (
    <ListPane data-testid="room-detail">
      <div className="u-flex u-flex-items-center u-flex-wrap u-mb-1">
        <Tooltip title={back}>
          <IconButton
            className="u-mr-half"
            aria-label={back}
            onClick={() => void navigate(ROOMS_HOME[scope])}
          >
            <Icon icon={Previous} />
          </IconButton>
        </Tooltip>
        <Typography
          variant="h3"
          component="h1"
          noWrap
          className="u-mr-1"
          data-testid="room-title"
        >
          {room.data?.name ?? t('room.detail')}
        </Typography>
        {room.data?.online && <RoomOnline room={room.data} />}
        {room.isSuccess && <RoomActions room={room.data} scope={scope} />}
      </div>
      {room.isSuccess ? (
        <RoomTabs room={room.data} scope={scope} tab={tab} />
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
