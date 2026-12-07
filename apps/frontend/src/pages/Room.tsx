import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import { Pen, Refresh, Trash, Upload } from '@linagora/twake-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  roomSettingNames,
  type Person,
  type Recording,
  type RoomDetails,
  type RoomSettingName,
  type RoomSettings
} from '@twake-bbb/api-contract'
import { useState, type ReactElement } from 'react'
import { useNavigate, useParams } from 'react-router'

import { useMe, useT } from '@/App'
import { RecordingsTable } from '@/components/RecordingsTable'
import { CopyLinkButton, useStartMeeting } from '@/pages/Rooms'
import { api, ApiError } from '@/session'

function useRoom(friendlyId: string) {
  return useQuery({
    queryKey: ['room', friendlyId],
    queryFn: () => api<RoomDetails>(`/api/rooms/${friendlyId}`),
    refetchInterval: 10_000
  })
}

function Header({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const navigate = useNavigate()
  const client = useQueryClient()
  const start = useStartMeeting()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(room.name)
  const manage = room.access !== 'shared'
  const rename = useMutation({
    mutationFn: () => api(`/api/rooms/${room.friendlyId}`, { method: 'PATCH', json: { name } }),
    onSuccess: () => {
      setEditing(false)
      void client.invalidateQueries({ queryKey: ['room', room.friendlyId] })
    }
  })
  const remove = useMutation({
    mutationFn: () => api(`/api/rooms/${room.friendlyId}`, { method: 'DELETE' }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['rooms'] })
      void navigate('/')
    }
  })
  const blocked = start.error instanceof ApiError && start.error.code === 'organization_blocked'
  return (
    <Box sx={{ mb: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        {editing ? (
          <Box
            component="form"
            sx={{ display: 'flex', gap: 1 }}
            onSubmit={event => {
              event.preventDefault()
              if (name.trim()) rename.mutate()
            }}
          >
            <TextField size="small" value={name} onChange={event => setName(event.target.value)} autoFocus label={t('rooms.name')} />
            <Button type="submit">OK</Button>
          </Box>
        ) : (
          <Typography variant="h4" component="h1">
            {room.name}
          </Typography>
        )}
        {manage && !editing && (
          <Tooltip title={t('room.rename')}>
            <IconButton aria-label={t('room.rename')} onClick={() => setEditing(true)}>
              <Pen width={16} height={16} />
            </IconButton>
          </Tooltip>
        )}
        {room.online && (
          <Chip
            color="success"
            label={`${t('rooms.online')}${room.participants !== null ? ` · ${t('room.participants', { smart_count: room.participants })}` : ''}`}
          />
        )}
      </Box>
      <Typography color="text.secondary" sx={{ mt: 0.5 }}>
        {t('room.owner', { name: room.owner.name ?? room.owner.email })}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1, mt: 2, flexWrap: 'wrap', alignItems: 'center' }}>
        <Button
          variant="contained"
          size="large"
          disabled={start.isPending}
          onClick={() => start.mutate(room.friendlyId)}
          data-testid="start-meeting"
        >
          {start.isPending ? t('room.starting') : room.online ? t('room.join') : t('room.start')}
        </Button>
        <CopyLinkButton friendlyId={room.friendlyId} />
        <Typography variant="body2" color="text.secondary" data-testid="join-link">
          {`${window.location.origin}/rooms/${room.friendlyId}/join`}
        </Typography>
        <Box sx={{ flex: 1 }} />
        {manage && (
          <Button
            color="error"
            startIcon={<Trash width={16} height={16} />}
            onClick={() => {
              if (window.confirm(t('room.deleteConfirm', { name: room.name }))) remove.mutate()
            }}
          >
            {t('room.delete')}
          </Button>
        )}
      </Box>
      {blocked && <Alert severity="error" sx={{ mt: 2 }}>{t('room.blocked')}</Alert>}
      {start.isError && !blocked && <Alert severity="error" sx={{ mt: 2 }}>{t('app.error')}</Alert>}
    </Box>
  )
}

function RecordingsTab({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const client = useQueryClient()
  const recordings = useQuery({
    queryKey: ['recordings', room.friendlyId],
    queryFn: () => api<{ recordings: Recording[] }>(`/api/rooms/${room.friendlyId}/recordings`)
  })
  const resync = useMutation({
    mutationFn: () => api(`/api/rooms/${room.friendlyId}/recordings/resync`, { method: 'POST' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['recordings'] })
  })
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 2 }}>
        {room.recordingsProcessing > 0 && (
          <Chip icon={<CircularProgress size={14} />} label={t('room.processing', { smart_count: room.recordingsProcessing })} />
        )}
        <Box sx={{ flex: 1 }} />
        <Button startIcon={<Refresh width={16} height={16} />} onClick={() => resync.mutate()} disabled={resync.isPending}>
          {t('recordings.resync')}
        </Button>
      </Box>
      {recordings.data && (
        <RecordingsTable
          recordings={recordings.data.recordings}
          editable
          allowed={me.data?.limits.allowedVisibilities ?? ['Published', 'Unpublished']}
        />
      )}
    </Box>
  )
}

function PresentationTab({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const client = useQueryClient()
  const upload = useMutation({
    mutationFn: (file: File) =>
      api(`/api/rooms/${room.friendlyId}/presentation?filename=${encodeURIComponent(file.name)}`, {
        method: 'PUT',
        body: file,
        headers: { 'content-type': file.type || 'application/octet-stream' }
      }),
    onSettled: () => client.invalidateQueries({ queryKey: ['room', room.friendlyId] })
  })
  const remove = useMutation({
    mutationFn: () => api(`/api/rooms/${room.friendlyId}/presentation`, { method: 'DELETE' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['room', room.friendlyId] })
  })
  if (me.data && !me.data.limits.presentationUpload) {
    return <Alert severity="info">{t('presentation.disabled')}</Alert>
  }
  return (
    <Box>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {t('presentation.help')}
      </Typography>
      {room.presentation ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Typography data-testid="presentation-name">{room.presentation.filename}</Typography>
          <Button color="error" onClick={() => remove.mutate()}>
            {t('presentation.remove')}
          </Button>
        </Box>
      ) : (
        <Typography sx={{ mb: 2 }}>{t('presentation.none')}</Typography>
      )}
      <Button component="label" variant="outlined" startIcon={<Upload width={16} height={16} />} sx={{ mt: 2 }} disabled={upload.isPending}>
        {t('presentation.upload')}
        <input
          hidden
          type="file"
          data-testid="presentation-input"
          accept=".pdf,.ppt,.pptx,.odp,.png,.jpg,.jpeg"
          onChange={event => {
            const file = event.target.files?.[0]
            if (file) upload.mutate(file)
          }}
        />
      </Button>
      {upload.isError && <Alert severity="error" sx={{ mt: 2 }}>{t('app.error')}</Alert>}
    </Box>
  )
}

function AccessTab({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const client = useQueryClient()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<(Person | string)[]>([])
  const people = useQuery({
    queryKey: ['people', query],
    queryFn: () => api<{ people: Person[] }>(`/api/people?q=${encodeURIComponent(query)}`),
    enabled: Boolean(me.data?.organizationId)
  })
  const refresh = () => client.invalidateQueries({ queryKey: ['room', room.friendlyId] })
  const share = useMutation({
    mutationFn: (emails: string[]) =>
      api(`/api/rooms/${room.friendlyId}/members`, { method: 'POST', json: { emails } }),
    onSuccess: () => setPicked([]),
    onSettled: refresh
  })
  const unshare = useMutation({
    mutationFn: (userId: string) => api(`/api/rooms/${room.friendlyId}/members/${userId}`, { method: 'DELETE' }),
    onSettled: refresh
  })
  const uninvite = useMutation({
    mutationFn: (email: string) =>
      api(`/api/rooms/${room.friendlyId}/invites/${encodeURIComponent(email)}`, { method: 'DELETE' }),
    onSettled: refresh
  })
  if (!me.data?.organizationId) return <Alert severity="info">{t('access.b2c')}</Alert>
  if (!me.data.limits.shareRooms) return <Alert severity="info">{t('access.disabled')}</Alert>
  const known = new Set([...room.members.map(member => member.email), ...room.invites])
  const options = (people.data?.people ?? []).filter(person => !known.has(person.email))
  const emailOf = (value: Person | string) => (typeof value === 'string' ? value.trim() : value.email)
  return (
    <Box sx={{ maxWidth: 640 }}>
      <Typography variant="h6" sx={{ mb: 1 }}>
        {t('access.title')}
      </Typography>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Autocomplete
          multiple
          freeSolo
          fullWidth
          options={options}
          value={picked}
          filterOptions={list => list}
          getOptionLabel={option => (typeof option === 'string' ? option : option.name ? `${option.name} <${option.email}>` : option.email)}
          onInputChange={(_event, value) => setQuery(value)}
          onChange={(_event, value) => setPicked(value)}
          renderInput={params => <TextField {...params} label={t('access.search')} />}
        />
        <Button
          variant="contained"
          disabled={picked.length === 0 || share.isPending}
          onClick={() => share.mutate(picked.map(emailOf).filter(Boolean))}
        >
          {t('access.add')}
        </Button>
      </Box>
      {share.isError && <Alert severity="error" sx={{ mt: 2 }}>{t('app.error')}</Alert>}
      <Typography variant="subtitle1" sx={{ mt: 3 }}>
        {t('access.members')}
      </Typography>
      {room.members.length === 0 && room.invites.length === 0 && (
        <Typography color="text.secondary">{t('access.none')}</Typography>
      )}
      <List dense data-testid="members">
        {room.members.map(member => (
          <ListItem
            key={member.email}
            secondaryAction={
              room.access !== 'shared' && member.userId ? (
                <Button size="small" onClick={() => unshare.mutate(member.userId ?? '')}>
                  {t('access.remove')}
                </Button>
              ) : null
            }
          >
            <ListItemText primary={member.name ?? member.email} secondary={member.email} />
          </ListItem>
        ))}
      </List>
      {room.invites.length > 0 && (
        <>
          <Typography variant="subtitle1" sx={{ mt: 2 }}>
            {t('access.invites')}
          </Typography>
          <List dense data-testid="invites">
            {room.invites.map(email => (
              <ListItem
                key={email}
                secondaryAction={
                  <Button size="small" onClick={() => uninvite.mutate(email)}>
                    {t('access.remove')}
                  </Button>
                }
              >
                <ListItemText primary={email} />
              </ListItem>
            ))}
          </List>
        </>
      )}
    </Box>
  )
}

const ACCESS_CODES: readonly RoomSettingName[] = ['glViewerAccessCode', 'glModeratorAccessCode']

function SettingsTab({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const client = useQueryClient()
  const configuration = me.data?.configuration
  const update = useMutation({
    mutationFn: ({ name, value }: { name: RoomSettingName; value: string }) =>
      api<RoomSettings>(`/api/rooms/${room.friendlyId}/settings`, { method: 'PUT', json: { name, value } }),
    onSettled: () => client.invalidateQueries({ queryKey: ['room', room.friendlyId] })
  })
  const generate = useMutation({
    mutationFn: (name: RoomSettingName) => api(`/api/rooms/${room.friendlyId}/access-codes/${name}`, { method: 'POST' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['room', room.friendlyId] })
  })
  const hidden = (name: RoomSettingName) =>
    configuration?.[name] === 'false' || (name === 'record' && me.data?.limits.canRecord === false)
  return (
    <Box sx={{ maxWidth: 720 }}>
      {roomSettingNames.filter(name => !hidden(name)).map(name => {
        const forced = configuration?.[name] === 'true'
        const value = room.settings[name]
        if (ACCESS_CODES.includes(name)) {
          return (
            <Box key={name} sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.5, borderBottom: 1, borderColor: 'divider' }}>
              <Typography sx={{ flex: 1 }}>{t(`settings.${name}`)}</Typography>
              {value && <Chip label={value} data-testid={`code-${name}`} sx={{ fontFamily: 'monospace' }} />}
              <Button size="small" onClick={() => generate.mutate(name)}>
                {t('settings.regenerate')}
              </Button>
              {value && !forced && (
                <Button size="small" color="error" onClick={() => update.mutate({ name, value: '' })}>
                  {t('settings.remove')}
                </Button>
              )}
              {forced && <Typography variant="caption">{t('settings.forced')}</Typography>}
            </Box>
          )
        }
        const checked = name === 'guestPolicy' ? value === 'ASK_MODERATOR' : value === 'true'
        return (
          <Box key={name} sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1, borderBottom: 1, borderColor: 'divider' }}>
            <Typography sx={{ flex: 1 }} id={`setting-${name}`}>
              {t(`settings.${name}`)}
            </Typography>
            {forced && <Typography variant="caption">{t('settings.forced')}</Typography>}
            <Switch
              checked={checked}
              disabled={forced || update.isPending}
              slotProps={{ input: { 'aria-labelledby': `setting-${name}` } }}
              onChange={(_event, on) =>
                update.mutate({
                  name,
                  value: name === 'guestPolicy' ? (on ? 'ASK_MODERATOR' : 'ALWAYS_ACCEPT') : String(on)
                })
              }
            />
          </Box>
        )
      })}
      {update.isError && <Alert severity="error" sx={{ mt: 2 }}>{t('app.error')}</Alert>}
    </Box>
  )
}

export function RoomPage(): ReactElement {
  const t = useT()
  const { friendlyId = '' } = useParams()
  const room = useRoom(friendlyId)
  const [tab, setTab] = useState(0)
  if (room.isPending) return <CircularProgress aria-label={t('app.loading')} />
  if (room.isError) {
    return <Alert severity="error">{room.error instanceof ApiError && room.error.status === 404 ? t('app.notFound') : t('app.error')}</Alert>
  }
  const details = room.data
  const manage = details.access !== 'shared'
  const tabs = [
    { key: 'recordings', render: () => <RecordingsTab room={details} /> },
    { key: 'presentation', render: () => <PresentationTab room={details} /> },
    ...(manage
      ? [
          { key: 'access', render: () => <AccessTab room={details} /> },
          { key: 'settings', render: () => <SettingsTab room={details} /> }
        ]
      : [])
  ]
  const current = tabs[Math.min(tab, tabs.length - 1)]
  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
      <Header room={details} />
      <Tabs value={Math.min(tab, tabs.length - 1)} onChange={(_event, value: number) => setTab(value)} sx={{ mb: 3, borderBottom: 1, borderColor: 'divider' }}>
        {tabs.map(item => (
          <Tab key={item.key} label={t(`room.tabs.${item.key}`)} />
        ))}
      </Tabs>
      {current?.render()}
    </Box>
  )
}
