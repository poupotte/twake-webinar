import {
  Copy,
  Cross,
  FileTypePdf,
  Icon,
  Pen,
  Refresh,
  Share,
  Trash,
  Upload
} from '@linagora/twake-icons'
import {
  Alert,
  Avatar,
  AvatarGroup,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Switch,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import { type ReactElement, type ReactNode, useState } from 'react'
import { useNavigate } from 'react-router'

import { ApiError } from '@/application/api'
import {
  initials,
  isAccessCode,
  isForced,
  isHidden,
  isSettingOn,
  ROOM_SETTING_NAMES,
  type RoomDetails,
  sharedWith,
  switchedSetting
} from '@/domain/room'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { RowMenu, type RowMenuItem } from '@/ds/RowMenu/RowMenu'
import { formatDate, useLang, useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { useResyncRecordings, useRoomRecordings } from '@/ui/queries/recordings'
import {
  useChangeSetting,
  useDeleteRoom,
  useGenerateAccessCode,
  useRemovePresentation,
  useRenameRoom,
  useStartMeeting,
  useUploadPresentation
} from '@/ui/queries/rooms'
import { RecordingList } from '@/ui/recordings/RecordingList'
import { RenameDialog } from '@/ui/rooms/RenameDialog'
import { ShareDialog } from '@/ui/rooms/ShareDialog'
import { joinLink, useCopyLink } from '@/ui/rooms/roomLink'

/** A part of the room panel: its heading, an action, then its content */
function DetailSection({
  title,
  action,
  children
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}): ReactElement {
  return (
    <section className="u-mt-2">
      <div className="u-flex u-flex-items-center u-flex-justify-between u-mb-half">
        <Typography variant="subtitle1" component="h3">
          {title}
        </Typography>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Who the room is shared with, and the button of the sharing dialog */
function RoomSharing({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const [open, setOpen] = useState(false)
  if (!me.data?.organizationId) {
    return (
      <DetailSection title={t('share.section')}>
        <Typography variant="body2" color="text.secondary">
          {t('share.b2c')}
        </Typography>
      </DetailSection>
    )
  }
  if (!me.data.limits.shareRooms) {
    return (
      <DetailSection title={t('share.section')}>
        <Typography variant="body2" color="text.secondary">
          {t('share.disabled')}
        </Typography>
      </DetailSection>
    )
  }
  const people = sharedWith(room)
  return (
    <DetailSection
      title={t('share.section')}
      action={
        <Button
          size="small"
          startIcon={<Icon icon={Share} />}
          onClick={() => {
            setOpen(true)
          }}
        >
          {t('share.open')}
        </Button>
      }
    >
      {people.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t('share.none')}
        </Typography>
      ) : (
        <div className="u-flex u-flex-items-center">
          <AvatarGroup max={5}>
            {people.map(person => (
              <Avatar key={person.email} alt={person.name ?? person.email}>
                {initials(person)}
              </Avatar>
            ))}
          </AvatarGroup>
          <Typography variant="body2" className="u-ml-1 u-ellipsis">
            {people.map(person => person.name ?? person.email).join(', ')}
          </Typography>
        </div>
      )}
      <ShareDialog
        room={room}
        open={open}
        onClose={() => {
          setOpen(false)
        }}
      />
    </DetailSection>
  )
}

/** The document the meeting opens with, to upload, replace or remove */
function RoomPresentation({
  room,
  manage
}: {
  room: RoomDetails
  manage: boolean
}): ReactElement {
  const t = useT()
  const me = useMe()
  const upload = useUploadPresentation(room.friendlyId)
  const remove = useRemovePresentation(room.friendlyId)
  const allowed = me.data?.limits.presentationUpload !== false
  return (
    <DetailSection
      title={t('presentation.title')}
      action={
        allowed && (
          <Button
            size="small"
            component="label"
            startIcon={<Icon icon={Upload} />}
            disabled={upload.isPending}
          >
            {room.presentation
              ? t('presentation.replace')
              : t('presentation.upload')}
            <input
              hidden
              type="file"
              data-testid="presentation-input"
              accept=".pdf,.ppt,.pptx,.odp,.png,.jpg,.jpeg"
              onChange={event => {
                const file = event.target.files?.[0]
                if (file) upload.mutate(file)
                event.target.value = ''
              }}
            />
          </Button>
        )
      }
    >
      {!allowed ? (
        <Typography variant="body2" color="text.secondary">
          {t('presentation.disabled')}
        </Typography>
      ) : room.presentation ? (
        <List disablePadding>
          <ListItem
            disableGutters
            secondaryAction={
              manage || room.access === 'shared' ? (
                <Tooltip title={t('presentation.remove')}>
                  <IconButton
                    aria-label={t('presentation.remove')}
                    onClick={() => {
                      remove.mutate()
                    }}
                  >
                    <Icon icon={Trash} />
                  </IconButton>
                </Tooltip>
              ) : null
            }
          >
            <ListItemIcon>
              <Icon icon={FileTypePdf} />
            </ListItemIcon>
            <ListItemText
              primary={room.presentation.filename}
              slotProps={{
                primary: { 'data-testid': 'presentation-name' } as object
              }}
            />
          </ListItem>
        </List>
      ) : (
        <Typography variant="body2" color="text.secondary">
          {t('presentation.none')}
        </Typography>
      )}
      {upload.isPending && (
        <CircularProgress size={20} aria-label={t('app.loading')} />
      )}
      {upload.isError && (
        <Alert severity="error" role="alert" className="u-mt-half">
          {t('app.error')}
        </Alert>
      )}
    </DetailSection>
  )
}

/** The recordings of the room, and those BBB still processes */
function RoomRecordings({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const recordings = useRoomRecordings(room.friendlyId)
  const resync = useResyncRecordings(room.friendlyId)
  return (
    <DetailSection
      title={t('recordings.title')}
      action={
        <Tooltip title={t('recordings.resync')}>
          <IconButton
            aria-label={t('recordings.resync')}
            onClick={() => {
              resync.mutate()
            }}
            disabled={resync.isPending}
          >
            <Icon icon={Refresh} />
          </IconButton>
        </Tooltip>
      }
    >
      {room.recordingsProcessing > 0 && (
        <Chip
          className="u-mb-half"
          icon={<CircularProgress size={14} />}
          label={t('room.processing', {
            smart_count: room.recordingsProcessing
          })}
        />
      )}
      {recordings.data?.length === 0 && room.recordingsProcessing === 0 && (
        <Typography variant="body2" color="text.secondary">
          {t('recordings.empty')}
        </Typography>
      )}
      {recordings.data && (
        <RecordingList
          recordings={recordings.data}
          editable
          saveToDrive
          allowed={
            me.data?.limits.allowedVisibilities ?? ['Published', 'Unpublished']
          }
        />
      )}
    </DetailSection>
  )
}

/** The settings of the room the organization leaves to its owner */
function RoomSettingsList({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const configuration = me.data?.configuration ?? null
  const canRecord = me.data?.limits.canRecord !== false
  const update = useChangeSetting(room.friendlyId)
  const generate = useGenerateAccessCode(room.friendlyId)
  const forcedNote = (forced: boolean) =>
    forced ? t('settings.forced') : undefined
  return (
    <DetailSection title={t('settings.title')}>
      <List disablePadding data-testid="room-settings">
        {ROOM_SETTING_NAMES.filter(
          name => !isHidden(name, configuration, canRecord)
        ).map(name => {
          const forced = isForced(name, configuration)
          const value = room.settings[name]
          const labelId = `setting-${name}`
          if (isAccessCode(name)) {
            return (
              <ListItem
                key={name}
                disableGutters
                divider
                className="u-flex-wrap"
              >
                <ListItemText
                  id={labelId}
                  primary={t(`settings.${name}`)}
                  secondary={forcedNote(forced)}
                />
                <div className="u-flex u-flex-items-center">
                  {value && (
                    <Chip
                      label={value}
                      data-testid={`code-${name}`}
                      className="u-mr-half"
                    />
                  )}
                  <Button
                    size="small"
                    onClick={() => {
                      generate.mutate(name)
                    }}
                    aria-describedby={labelId}
                  >
                    {t('settings.regenerate')}
                  </Button>
                  {value && !forced && (
                    <Button
                      size="small"
                      color="error"
                      onClick={() => {
                        update.mutate({ name, value: '' })
                      }}
                      aria-describedby={labelId}
                    >
                      {t('common.remove')}
                    </Button>
                  )}
                </div>
              </ListItem>
            )
          }
          return (
            <ListItem key={name} disableGutters divider>
              <ListItemText
                id={labelId}
                primary={t(`settings.${name}`)}
                secondary={forcedNote(forced)}
              />
              <Switch
                edge="end"
                checked={isSettingOn(name, value)}
                disabled={forced || update.isPending}
                slotProps={{ input: { 'aria-labelledby': labelId } }}
                onChange={(_event, on) => {
                  update.mutate({ name, value: switchedSetting(name, on) })
                }}
              />
            </ListItem>
          )
        })}
      </List>
      {update.isError && (
        <Alert severity="error" role="alert" className="u-mt-half">
          {t('app.error')}
        </Alert>
      )}
    </DetailSection>
  )
}

/** The room as the panel next to the list shows it. */
export function RoomDetail({
  room,
  closeTo
}: {
  room: RoomDetails
  closeTo: string
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const navigate = useNavigate()
  const copyLink = useCopyLink()
  const start = useStartMeeting()
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const manage = room.access !== 'shared'
  const rename = useRenameRoom(room.friendlyId, () => {
    setRenaming(false)
  })
  const remove = useDeleteRoom(() => void navigate(closeTo))
  const blocked =
    start.error instanceof ApiError &&
    start.error.code === 'organization_blocked'
  const menu: RowMenuItem[] = manage
    ? [
        {
          label: t('common.rename'),
          icon: Pen,
          onClick: () => {
            setRenaming(true)
          }
        },
        {
          label: t('room.delete'),
          icon: Trash,
          danger: true,
          onClick: () => {
            setDeleting(true)
          }
        }
      ]
    : []
  return (
    <article data-testid="room-detail">
      <div className="u-flex u-flex-items-start">
        <Typography
          variant="h4"
          component="h2"
          className="u-flex-grow-1 u-breakword"
          data-testid="room-title"
        >
          {room.name}
        </Typography>
        <RowMenu
          label={t('common.moreActions', { name: room.name })}
          items={menu}
          data-testid="room-menu"
        />
        <Tooltip title={t('common.close')}>
          <IconButton
            aria-label={t('common.close')}
            onClick={() => void navigate(closeTo)}
          >
            <Icon icon={Cross} />
          </IconButton>
        </Tooltip>
      </div>
      <div className="u-flex u-flex-items-center u-flex-wrap u-mt-half">
        {room.online ? (
          <Chip
            color="success"
            size="small"
            className="u-mr-half"
            label={
              room.participants !== null
                ? `${t('rooms.online')} · ${t('room.participants', { smart_count: room.participants })}`
                : t('rooms.online')
            }
          />
        ) : (
          <Typography
            variant="body2"
            color="text.secondary"
            className="u-mr-half"
          >
            {room.lastSession
              ? t('rooms.lastSession', {
                  date: formatDate(room.lastSession, lang)
                })
              : t('rooms.noSession')}
          </Typography>
        )}
        {room.access !== 'owner' && (
          <Typography variant="body2" color="text.secondary">
            {t('room.owner', { name: room.owner.name ?? room.owner.email })}
          </Typography>
        )}
      </div>
      <div className="u-flex u-flex-items-center u-flex-wrap u-mt-1">
        <Button
          variant="contained"
          size="large"
          className="u-mr-half"
          disabled={start.isPending}
          onClick={() => {
            start.mutate(room.friendlyId)
          }}
          data-testid="start-meeting"
        >
          {start.isPending
            ? t('room.starting')
            : room.online
              ? t('room.join')
              : t('room.start')}
        </Button>
        <Button
          variant="outlined"
          size="large"
          startIcon={<Icon icon={Copy} />}
          onClick={() => {
            copyLink(room.friendlyId)
          }}
        >
          {t('rooms.copy')}
        </Button>
      </div>
      <Typography
        variant="caption"
        color="text.secondary"
        component="p"
        className="u-mt-half u-breakword"
        data-testid="join-link"
      >
        {joinLink(room.friendlyId)}
      </Typography>
      {blocked && (
        <Alert severity="error" role="alert" className="u-mt-1">
          {t('room.blocked')}
        </Alert>
      )}
      {start.isError && !blocked && (
        <Alert severity="error" role="alert" className="u-mt-1">
          {t('app.error')}
        </Alert>
      )}
      {manage && <RoomSharing room={room} />}
      <RoomPresentation room={room} manage={manage} />
      <RoomRecordings room={room} />
      {manage && <RoomSettingsList room={room} />}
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
        onClose={() => {
          setRenaming(false)
        }}
      />
      <ConfirmDialog
        open={deleting}
        danger
        title={t('room.delete')}
        text={t('room.deleteConfirm', { name: room.name })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          remove.mutate(room.friendlyId)
        }}
        onClose={() => {
          setDeleting(false)
        }}
      />
    </article>
  )
}
