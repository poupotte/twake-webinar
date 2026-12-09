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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  roomSettingNames,
  type Recording,
  type RoomDetails,
  type RoomSettingName,
  type RoomSettings
} from '@twake-bbb/api-contract'
import { useState, type ReactElement, type ReactNode } from 'react'
import { useNavigate } from 'react-router'

import { useLang, useMe, useT } from '@/App'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { RowMenu, type RowMenuItem } from '@/ds/RowMenu/RowMenu'
import { RecordingList } from '@/ui/recordings/RecordingList'
import {
  formatDate,
  joinLink,
  useCopyLink,
  useStartMeeting
} from '@/ui/rooms/hooks'
import { RenameDialog } from '@/ui/rooms/RenameDialog'
import { initials, ShareDialog } from '@/ui/rooms/ShareDialog'
import { api, ApiError } from '@/session'

function Section({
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

function Sharing({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const [open, setOpen] = useState(false)
  if (!me.data?.organizationId) {
    return (
      <Section title={t('share.section')}>
        <Typography variant="body2" color="text.secondary">
          {t('share.b2c')}
        </Typography>
      </Section>
    )
  }
  if (!me.data.limits.shareRooms) {
    return (
      <Section title={t('share.section')}>
        <Typography variant="body2" color="text.secondary">
          {t('share.disabled')}
        </Typography>
      </Section>
    )
  }
  const people = [
    ...room.members.map(member => ({ name: member.name, email: member.email })),
    ...room.invites.map(email => ({ name: null, email }))
  ]
  return (
    <Section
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
    </Section>
  )
}

function Presentation({
  room,
  manage
}: {
  room: RoomDetails
  manage: boolean
}): ReactElement {
  const t = useT()
  const me = useMe()
  const client = useQueryClient()
  const refresh = () =>
    client.invalidateQueries({ queryKey: ['room', room.friendlyId] })
  const upload = useMutation({
    mutationFn: (file: File) =>
      api(
        `/api/rooms/${room.friendlyId}/presentation?filename=${encodeURIComponent(file.name)}`,
        {
          method: 'PUT',
          body: file,
          headers: { 'content-type': file.type || 'application/octet-stream' }
        }
      ),
    onSettled: refresh
  })
  const remove = useMutation({
    mutationFn: () =>
      api(`/api/rooms/${room.friendlyId}/presentation`, { method: 'DELETE' }),
    onSettled: refresh
  })
  const allowed = me.data?.limits.presentationUpload !== false
  return (
    <Section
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
    </Section>
  )
}

function Recordings({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const client = useQueryClient()
  const recordings = useQuery({
    queryKey: ['recordings', room.friendlyId],
    queryFn: () =>
      api<{ recordings: Recording[] }>(
        `/api/rooms/${room.friendlyId}/recordings`
      )
  })
  const resync = useMutation({
    mutationFn: () =>
      api(`/api/rooms/${room.friendlyId}/recordings/resync`, {
        method: 'POST'
      }),
    onSettled: () => client.invalidateQueries({ queryKey: ['recordings'] })
  })
  return (
    <Section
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
      {recordings.data?.recordings.length === 0 &&
        room.recordingsProcessing === 0 && (
          <Typography variant="body2" color="text.secondary">
            {t('recordings.empty')}
          </Typography>
        )}
      {recordings.data && (
        <RecordingList
          recordings={recordings.data.recordings}
          editable
          saveToDrive
          allowed={
            me.data?.limits.allowedVisibilities ?? ['Published', 'Unpublished']
          }
        />
      )}
    </Section>
  )
}

const ACCESS_CODES: readonly RoomSettingName[] = [
  'glViewerAccessCode',
  'glModeratorAccessCode'
]

function Settings({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const client = useQueryClient()
  const configuration = me.data?.configuration
  const refresh = () =>
    client.invalidateQueries({ queryKey: ['room', room.friendlyId] })
  const update = useMutation({
    mutationFn: ({ name, value }: { name: RoomSettingName; value: string }) =>
      api<RoomSettings>(`/api/rooms/${room.friendlyId}/settings`, {
        method: 'PUT',
        json: { name, value }
      }),
    onSettled: refresh
  })
  const generate = useMutation({
    mutationFn: (name: RoomSettingName) =>
      api(`/api/rooms/${room.friendlyId}/access-codes/${name}`, {
        method: 'POST'
      }),
    onSettled: refresh
  })
  const hidden = (name: RoomSettingName) =>
    configuration?.[name] === 'false' ||
    (name === 'record' && me.data?.limits.canRecord === false)
  const forcedNote = (forced: boolean) =>
    forced ? t('settings.forced') : undefined
  return (
    <Section title={t('settings.title')}>
      <List disablePadding data-testid="room-settings">
        {roomSettingNames
          .filter(name => !hidden(name))
          .map(name => {
            const forced = configuration?.[name] === 'true'
            const value = room.settings[name]
            const labelId = `setting-${name}`
            if (ACCESS_CODES.includes(name)) {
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
            const checked =
              name === 'guestPolicy'
                ? value === 'ASK_MODERATOR'
                : value === 'true'
            return (
              <ListItem key={name} disableGutters divider>
                <ListItemText
                  id={labelId}
                  primary={t(`settings.${name}`)}
                  secondary={forcedNote(forced)}
                />
                <Switch
                  edge="end"
                  checked={checked}
                  disabled={forced || update.isPending}
                  slotProps={{ input: { 'aria-labelledby': labelId } }}
                  onChange={(_event, on) => {
                    update.mutate({
                      name,
                      value:
                        name === 'guestPolicy'
                          ? on
                            ? 'ASK_MODERATOR'
                            : 'ALWAYS_ACCEPT'
                          : String(on)
                    })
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
    </Section>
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
  const client = useQueryClient()
  const copyLink = useCopyLink()
  const start = useStartMeeting()
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const manage = room.access !== 'shared'
  const rename = useMutation({
    mutationFn: (name: string) =>
      api(`/api/rooms/${room.friendlyId}`, { method: 'PATCH', json: { name } }),
    onSuccess: () => {
      setRenaming(false)
    },
    onSettled: () =>
      client
        .invalidateQueries({ queryKey: ['room'] })
        .then(() => client.invalidateQueries({ queryKey: ['rooms'] }))
  })
  const remove = useMutation({
    mutationFn: () =>
      api(`/api/rooms/${room.friendlyId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['rooms'] })
      void client.invalidateQueries({ queryKey: ['admin'] })
      void navigate(closeTo)
    }
  })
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
      {manage && <Sharing room={room} />}
      <Presentation room={room} manage={manage} />
      <Recordings room={room} />
      {manage && <Settings room={room} />}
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
          remove.mutate()
        }}
        onClose={() => {
          setDeleting(false)
        }}
      />
    </article>
  )
}
