import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  FormControlLabel,
  FormGroup,
  MenuItem,
  Select,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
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
  type RoomSettingName,
  type Visibility
} from '@twake-bbb/api-contract'
import { useEffect, useState, type ReactElement } from 'react'
import { Link as RouterLink, Navigate, Route, Routes, useLocation } from 'react-router'

import { useLang, useMe, useT } from '@/App'
import { RecordingsTable } from '@/components/RecordingsTable'
import { formatDate } from '@/pages/Rooms'
import { api } from '@/session'

function RoomsAdmin(): ReactElement {
  const t = useT()
  const lang = useLang()
  const client = useQueryClient()
  const [q, setQ] = useState('')
  const rooms = useQuery({
    queryKey: ['admin', 'rooms', q],
    queryFn: () => api<{ rooms: Room[] }>(`/api/admin/rooms?q=${encodeURIComponent(q)}`)
  })
  const remove = useMutation({
    mutationFn: (friendlyId: string) => api(`/api/rooms/${friendlyId}`, { method: 'DELETE' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['admin'] })
  })
  return (
    <Box>
      <TextField size="small" label={t('rooms.search')} value={q} onChange={event => setQ(event.target.value)} sx={{ mb: 2 }} />
      {rooms.data && (
        <Table size="small" data-testid="admin-rooms">
          <TableHead>
            <TableRow>
              <TableCell>{t('rooms.name')}</TableCell>
              <TableCell>{t('admin.owner')}</TableCell>
              <TableCell>{t('admin.status')}</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {rooms.data.rooms.map(room => (
              <TableRow key={room.id}>
                <TableCell>
                  <RouterLink to={`/rooms/${room.friendlyId}`}>{room.name}</RouterLink>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    {room.friendlyId}
                  </Typography>
                </TableCell>
                <TableCell>{room.owner.name ?? room.owner.email}</TableCell>
                <TableCell>
                  {room.online ? (
                    <Chip size="small" color="success" label={t('rooms.online')} />
                  ) : room.lastSession ? (
                    formatDate(room.lastSession, lang)
                  ) : (
                    t('rooms.noSession')
                  )}
                </TableCell>
                <TableCell>
                  <Button
                    size="small"
                    color="error"
                    onClick={() => {
                      if (window.confirm(t('room.deleteConfirm', { name: room.name }))) remove.mutate(room.friendlyId)
                    }}
                  >
                    {t('room.delete')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Box>
  )
}

function RecordingsAdmin(): ReactElement {
  const t = useT()
  const [q, setQ] = useState('')
  const recordings = useQuery({
    queryKey: ['recordings', 'admin', q],
    queryFn: () => api<{ recordings: Recording[] }>(`/api/admin/recordings?q=${encodeURIComponent(q)}`)
  })
  return (
    <Box>
      <TextField size="small" label={t('recordings.search')} value={q} onChange={event => setQ(event.target.value)} sx={{ mb: 2 }} />
      {recordings.data && (
        <RecordingsTable recordings={recordings.data.recordings} editable showRoom allowed={visibilities} />
      )}
    </Box>
  )
}

const TEXT_FIELDS = ['primaryColor', 'logoUrl', 'maintenanceBanner', 'helpUrl', 'termsUrl', 'privacyUrl'] as const

function SettingsAdmin(): ReactElement {
  const t = useT()
  const client = useQueryClient()
  const { showAlert } = useAlert()
  const settings = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: () => api<OrganizationSettings>('/api/admin/settings')
  })
  const [draft, setDraft] = useState<OrganizationSettings | null>(null)
  useEffect(() => {
    if (settings.data) setDraft(settings.data)
  }, [settings.data])
  const save = useMutation({
    mutationFn: (value: OrganizationSettings) => api('/api/admin/settings', { method: 'PUT', json: value }),
    onSuccess: () => {
      showAlert({ message: t('admin.saved'), severity: 'success' })
      void client.invalidateQueries()
    }
  })
  if (!draft) return <CircularProgress aria-label={t('app.loading')} />
  const set = <K extends keyof OrganizationSettings>(key: K, value: OrganizationSettings[K]) =>
    setDraft({ ...draft, [key]: value })
  return (
    <Box
      component="form"
      sx={{ maxWidth: 640, display: 'flex', flexDirection: 'column', gap: 2 }}
      onSubmit={event => {
        event.preventDefault()
        save.mutate(draft)
      }}
    >
      <Typography variant="h6">{t('admin.branding')}</Typography>
      {TEXT_FIELDS.map(key => (
        <TextField
          key={key}
          label={t(`admin.${key}`)}
          value={draft[key] ?? ''}
          onChange={event => set(key, event.target.value.trim() === '' ? null : event.target.value)}
          multiline={key === 'maintenanceBanner'}
          placeholder={key === 'primaryColor' ? '#0a84ff' : undefined}
        />
      ))}
      <Typography variant="h6">{t('admin.features')}</Typography>
      {(['shareRooms', 'presentationUpload', 'canRecord'] as const).map(key => (
        <FormControlLabel
          key={key}
          control={<Switch checked={draft[key]} onChange={(_event, on) => set(key, on)} />}
          label={t(`admin.${key}`)}
        />
      ))}
      <TextField
        type="number"
        label={t('admin.roomLimit')}
        value={draft.roomLimit ?? ''}
        onChange={event => set('roomLimit', event.target.value === '' ? null : Number(event.target.value))}
        slotProps={{ htmlInput: { min: 1 } }}
      />
      <Typography variant="subtitle1">{t('admin.allowedVisibilities')}</Typography>
      <FormGroup row>
        {visibilities.map(value => (
          <FormControlLabel
            key={value}
            control={
              <Checkbox
                checked={draft.allowedVisibilities.includes(value)}
                onChange={(_event, on) =>
                  set(
                    'allowedVisibilities',
                    on ? [...draft.allowedVisibilities, value] : draft.allowedVisibilities.filter(item => item !== value)
                  )
                }
              />
            }
            label={t(`recordings.${value}`)}
          />
        ))}
      </FormGroup>
      <Typography variant="subtitle1">{t('admin.defaultVisibility')}</Typography>
      <Select
        value={draft.defaultVisibility}
        onChange={event => set('defaultVisibility', event.target.value as Visibility)}
        SelectDisplayProps={{ 'aria-label': t('admin.defaultVisibility') }}
      >
        {draft.allowedVisibilities.map(value => (
          <MenuItem key={value} value={value}>
            {t(`recordings.${value}`)}
          </MenuItem>
        ))}
      </Select>
      {save.isError && <Alert severity="error">{t('app.error')}</Alert>}
      <Button type="submit" variant="contained" disabled={save.isPending} sx={{ alignSelf: 'flex-start' }}>
        {t('admin.save')}
      </Button>
    </Box>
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
  if (!configuration.data) return <CircularProgress aria-label={t('app.loading')} />
  return (
    <Table size="small" sx={{ maxWidth: 860 }} data-testid="room-configuration">
      <TableBody>
        {roomSettingNames.map(name => (
          <TableRow key={name}>
            <TableCell id={`config-${name}`}>{t(`settings.${name}`)}</TableCell>
            <TableCell>
              <Select
                size="small"
                value={configuration.data[name]}
                labelId={`config-${name}`}
                onChange={event => update.mutate({ name, value: event.target.value as ConfigurationValue })}
              >
                {configurationValues.map(value => (
                  <MenuItem key={value} value={value}>
                    {t(`admin.configuration.${value}`)}
                  </MenuItem>
                ))}
              </Select>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

const TABS = [
  { path: 'rooms', element: <RoomsAdmin /> },
  { path: 'recordings', element: <RecordingsAdmin /> },
  { path: 'settings', element: <SettingsAdmin /> },
  { path: 'configuration', element: <ConfigurationAdmin /> }
]

export function AdminPage(): ReactElement {
  const t = useT()
  const me = useMe()
  const { pathname } = useLocation()
  if (!me.data?.isAdmin) return <Navigate to="/" replace />
  const current = TABS.findIndex(tab => pathname.startsWith(`/admin/${tab.path}`))
  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
      <Typography variant="h4" component="h1" sx={{ mb: 2 }}>
        {t('admin.title')}
      </Typography>
      <Tabs value={current === -1 ? 0 : current} sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}>
        {TABS.map(tab => (
          <Tab key={tab.path} label={t(`admin.tabs.${tab.path}`)} component={RouterLink} to={`/admin/${tab.path}`} />
        ))}
      </Tabs>
      <Routes>
        {TABS.map(tab => (
          <Route key={tab.path} path={tab.path} element={tab.element} />
        ))}
        <Route path="*" element={<Navigate to="rooms" replace />} />
      </Routes>
    </Box>
  )
}
