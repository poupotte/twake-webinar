import { Home, Icon, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  FormGroup,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  ListSkeleton,
  MenuItem,
  Select,
  Switch,
  TextField,
  Typography,
  useAlert
} from '@linagora/twake-mui'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  configurationValues,
  roomSettingNames,
  visibilities,
  type ConfigurationValue,
  type OrganizationSettings,
  type Recording,
  type Room,
  type RoomConfiguration,
  type RoomSettingName
} from '@twake-bbb/api-contract'
import { useState, type ReactElement, type ReactNode } from 'react'
import { Link as RouterLink, Navigate, Route, Routes } from 'react-router'

import { useDocumentTitle, useLang, useMe, useT } from '@/App'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { ListItemLink } from '@/ds/ListItemLink/ListItemLink'
import { RowMenu } from '@/ds/RowMenu/RowMenu'
import { api } from '@/session'
import { RecordingList } from '@/ui/recordings/RecordingList'
import { formatDate } from '@/ui/rooms/hooks'
import { type ADMIN_SECTIONS } from '@/ui/Shell'

function AdminView({
  section,
  search,
  children
}: {
  section: (typeof ADMIN_SECTIONS)[number]
  search?: ReactNode
  children: ReactNode
}): ReactElement {
  const t = useT()
  const title = t(`admin.tabs.${section}`)
  useDocumentTitle(`${title} - ${t('admin.title')}`)
  return (
    <div className="u-p-2 u-ov-auto">
      <Typography variant="body2" color="text.secondary">
        {t('admin.title')}
      </Typography>
      <div className="u-flex u-flex-items-center u-flex-wrap u-mb-1">
        <Typography
          variant="h3"
          component="h1"
          className="u-flex-grow-1 u-mr-1"
        >
          {title}
        </Typography>
        {search}
      </div>
      {children}
    </div>
  )
}

function AdminRoomRow({
  room,
  onDelete
}: {
  room: Room
  onDelete: () => void
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const [deleting, setDeleting] = useState(false)
  const status = room.online
    ? null
    : room.lastSession
      ? formatDate(room.lastSession, lang)
      : t('rooms.noSession')
  return (
    <ListItem disablePadding divider data-testid="admin-room-row">
      <ListItemLink component={RouterLink} to={`/rooms/${room.friendlyId}`}>
        <ListItemIcon>
          <Icon icon={Home} />
        </ListItemIcon>
        <ListItemText
          primary={
            <span className="u-flex u-flex-items-center">
              <span className="u-ellipsis">{room.name}</span>
              {room.online && (
                <Chip
                  size="small"
                  color="success"
                  label={t('rooms.online')}
                  className="u-ml-half"
                />
              )}
            </span>
          }
          secondary={[
            room.owner.name ?? room.owner.email,
            room.friendlyId,
            status
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      </ListItemLink>
      <RowMenu
        label={t('common.moreActions', { name: room.name })}
        items={[
          {
            label: t('room.delete'),
            icon: Trash,
            danger: true,
            onClick: () => {
              setDeleting(true)
            }
          }
        ]}
      />
      <ConfirmDialog
        open={deleting}
        danger
        title={t('room.delete')}
        text={t('room.deleteConfirm', { name: room.name })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={onDelete}
        onClose={() => {
          setDeleting(false)
        }}
      />
    </ListItem>
  )
}

function RoomsAdmin(): ReactElement {
  const t = useT()
  const client = useQueryClient()
  const [q, setQ] = useState('')
  const rooms = useQuery({
    queryKey: ['admin', 'rooms', q],
    queryFn: () =>
      api<{ rooms: Room[] }>(`/api/admin/rooms?q=${encodeURIComponent(q)}`)
  })
  const remove = useMutation({
    mutationFn: (friendlyId: string) =>
      api(`/api/rooms/${friendlyId}`, { method: 'DELETE' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['admin'] })
  })
  return (
    <AdminView
      section="rooms"
      search={
        <TextField
          size="small"
          type="search"
          label={t('rooms.search')}
          value={q}
          onChange={event => {
            setQ(event.target.value)
          }}
        />
      }
    >
      {rooms.isPending && <ListSkeleton count={4} />}
      {rooms.data?.rooms.length === 0 && (
        <Typography color="text.secondary">{t('rooms.noMatch')}</Typography>
      )}
      {rooms.data && (
        <List disablePadding data-testid="admin-rooms">
          {rooms.data.rooms.map(room => (
            <AdminRoomRow
              key={room.id}
              room={room}
              onDelete={() => {
                remove.mutate(room.friendlyId)
              }}
            />
          ))}
        </List>
      )}
    </AdminView>
  )
}

function RecordingsAdmin(): ReactElement {
  const t = useT()
  const [q, setQ] = useState('')
  const recordings = useQuery({
    queryKey: ['recordings', 'admin', q],
    queryFn: () =>
      api<{ recordings: Recording[] }>(
        `/api/admin/recordings?q=${encodeURIComponent(q)}`
      )
  })
  return (
    <AdminView
      section="recordings"
      search={
        <TextField
          size="small"
          type="search"
          label={t('recordings.search')}
          value={q}
          onChange={event => {
            setQ(event.target.value)
          }}
        />
      }
    >
      {recordings.isPending && <ListSkeleton count={4} />}
      {recordings.data?.recordings.length === 0 && (
        <Typography color="text.secondary">{t('recordings.empty')}</Typography>
      )}
      {recordings.data && (
        <RecordingList
          recordings={recordings.data.recordings}
          editable
          showRoom
          allowed={visibilities}
        />
      )}
    </AdminView>
  )
}

function SettingsAdmin(): ReactElement {
  const t = useT()
  const client = useQueryClient()
  const { showAlert } = useAlert()
  const settings = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => api<OrganizationSettings>('/api/admin/settings')
  })
  // What the admin changed, else what the server holds
  const [edited, setEdited] = useState<OrganizationSettings | null>(null)
  const draft = edited ?? settings.data ?? null
  const save = useMutation({
    mutationFn: (value: OrganizationSettings) =>
      api('/api/admin/settings', { method: 'PUT', json: value }),
    onSuccess: () => {
      setEdited(null)
      showAlert({ message: t('admin.saved'), severity: 'success' })
      void client.invalidateQueries()
    }
  })
  if (!draft) {
    return (
      <AdminView section="settings">
        <CircularProgress aria-label={t('app.loading')} />
      </AdminView>
    )
  }
  const set = <K extends keyof OrganizationSettings>(
    key: K,
    value: OrganizationSettings[K]
  ) => {
    setEdited({ ...draft, [key]: value })
  }
  return (
    <AdminView section="settings">
      <form
        className="u-flex u-flex-column u-maw-7"
        onSubmit={event => {
          event.preventDefault()
          save.mutate(draft)
        }}
      >
        <TextField
          margin="normal"
          multiline
          label={t('admin.maintenanceBanner')}
          helperText={t('admin.maintenanceBannerHelp')}
          value={draft.maintenanceBanner ?? ''}
          onChange={event => {
            set(
              'maintenanceBanner',
              event.target.value.trim() === '' ? null : event.target.value
            )
          }}
        />
        <Typography variant="h5" component="h2" className="u-mt-2">
          {t('admin.features')}
        </Typography>
        <List disablePadding>
          {(['shareRooms', 'presentationUpload', 'canRecord'] as const).map(
            key => (
              <ListItem key={key} disableGutters divider>
                <ListItemText
                  id={`feature-${key}`}
                  primary={t(`admin.${key}`)}
                />
                <Switch
                  edge="end"
                  checked={draft[key]}
                  onChange={(_event, on) => {
                    set(key, on)
                  }}
                  slotProps={{ input: { 'aria-labelledby': `feature-${key}` } }}
                />
              </ListItem>
            )
          )}
        </List>
        <TextField
          type="number"
          margin="normal"
          label={t('admin.roomLimit')}
          value={draft.roomLimit ?? ''}
          onChange={event => {
            set(
              'roomLimit',
              event.target.value === '' ? null : Number(event.target.value)
            )
          }}
          slotProps={{ htmlInput: { min: 1 } }}
        />
        <Typography variant="h5" component="h2" className="u-mt-2">
          {t('admin.recordings')}
        </Typography>
        <Typography
          variant="subtitle1"
          component="h3"
          id="allowed-visibilities"
          className="u-mt-1"
        >
          {t('admin.allowedVisibilities')}
        </Typography>
        <FormGroup row aria-labelledby="allowed-visibilities">
          {visibilities.map(value => (
            <FormControlLabel
              key={value}
              control={
                <Checkbox
                  checked={draft.allowedVisibilities.includes(value)}
                  onChange={(_event, on) => {
                    set(
                      'allowedVisibilities',
                      on
                        ? [...draft.allowedVisibilities, value]
                        : draft.allowedVisibilities.filter(
                            item => item !== value
                          )
                    )
                  }}
                />
              }
              label={t(`recordings.${value}`)}
            />
          ))}
        </FormGroup>
        <Typography
          variant="subtitle1"
          component="h3"
          id="default-visibility"
          className="u-mt-1"
        >
          {t('admin.defaultVisibility')}
        </Typography>
        <Select
          className="u-flex-self-start"
          value={draft.defaultVisibility}
          onChange={event => {
            set('defaultVisibility', event.target.value)
          }}
          labelId="default-visibility"
        >
          {draft.allowedVisibilities.map(value => (
            <MenuItem key={value} value={value}>
              {t(`recordings.${value}`)}
            </MenuItem>
          ))}
        </Select>
        {save.isError && (
          <Alert severity="error" role="alert" className="u-mt-1">
            {t('app.error')}
          </Alert>
        )}
        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={save.isPending}
          className="u-mt-2 u-flex-self-start"
        >
          {t('admin.save')}
        </Button>
      </form>
    </AdminView>
  )
}

function ConfigurationAdmin(): ReactElement {
  const t = useT()
  const client = useQueryClient()
  const configuration = useQuery({
    queryKey: ['admin', 'configuration'],
    queryFn: () => api<RoomConfiguration>('/api/admin/room-configuration')
  })
  const update = useMutation({
    mutationFn: (body: { name: RoomSettingName; value: ConfigurationValue }) =>
      api('/api/admin/room-configuration', { method: 'PUT', json: body }),
    onSettled: () => client.invalidateQueries()
  })
  return (
    <AdminView section="configuration">
      <Typography color="text.secondary" className="u-mb-1">
        {t('admin.configurationHelp')}
      </Typography>
      {!configuration.data ? (
        <CircularProgress aria-label={t('app.loading')} />
      ) : (
        <List
          disablePadding
          className="u-maw-7"
          data-testid="room-configuration"
        >
          {roomSettingNames.map(name => (
            <ListItem key={name} disableGutters divider className="u-flex-wrap">
              <ListItemText
                id={`config-${name}`}
                primary={t(`settings.${name}`)}
                className="u-miw-4"
              />
              <Select
                size="small"
                value={configuration.data[name]}
                labelId={`config-${name}`}
                onChange={event => {
                  update.mutate({
                    name,
                    value: event.target.value
                  })
                }}
              >
                {configurationValues.map(value => (
                  <MenuItem key={value} value={value}>
                    {t(`admin.configuration.${value}`)}
                  </MenuItem>
                ))}
              </Select>
            </ListItem>
          ))}
        </List>
      )}
    </AdminView>
  )
}

export function AdminPage(): ReactElement {
  const me = useMe()
  if (!me.data?.isAdmin) return <Navigate to="/" replace />
  return (
    <Routes>
      <Route path="rooms" element={<RoomsAdmin />} />
      <Route path="recordings" element={<RecordingsAdmin />} />
      <Route path="settings" element={<SettingsAdmin />} />
      <Route path="configuration" element={<ConfigurationAdmin />} />
      <Route path="*" element={<Navigate to="rooms" replace />} />
    </Routes>
  )
}
