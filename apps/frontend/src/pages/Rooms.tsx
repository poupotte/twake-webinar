import {
  Alert,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
  useAlert
} from '@linagora/twake-mui'
import { Copy, Plus } from '@linagora/twake-icons'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { JoinOutcome, Room } from '@twake-bbb/api-contract'
import { useState, type FormEvent, type ReactElement } from 'react'
import { Link as RouterLink, useNavigate } from 'react-router'

import { useLang, useMe, useT } from '@/App'
import { api, ApiError } from '@/session'

export const joinLink = (friendlyId: string) =>
  `${window.location.origin}/rooms/${friendlyId}/join`

export function formatDate(value: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value)
  )
}

export function useStartMeeting() {
  return useMutation({
    mutationFn: (friendlyId: string) =>
      api<JoinOutcome>(`/api/rooms/${friendlyId}/start`, { method: 'POST' }),
    onSuccess: outcome => {
      // The meeting opens on the BBB screen, in the same tab.
      if (outcome.status === 'joined') window.location.assign(outcome.url)
    }
  })
}

export function CopyLinkButton({ friendlyId }: { friendlyId: string }): ReactElement {
  const t = useT()
  const { showAlert } = useAlert()
  return (
    <Button
      variant="text"
      startIcon={<Copy width={16} height={16} />}
      onClick={() => {
        void navigator.clipboard?.writeText(joinLink(friendlyId))
        showAlert({ message: t('rooms.copied'), severity: 'success' })
      }}
    >
      {t('rooms.copy')}
    </Button>
  )
}

function RoomCard({ room }: { room: Room }): ReactElement {
  const t = useT()
  const lang = useLang()
  const start = useStartMeeting()
  return (
    <Card variant="outlined" data-testid="room-card" sx={{ display: 'flex', flexDirection: 'column' }}>
      <CardContent sx={{ flex: 1 }}>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 1, flexWrap: 'wrap' }}>
          <Typography
            variant="h6"
            component={RouterLink}
            to={`/rooms/${room.friendlyId}`}
            sx={{ color: 'text.primary', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
          >
            {room.name}
          </Typography>
          {room.online && <Chip size="small" color="success" label={t('rooms.online')} />}
          {room.access === 'shared' && <Chip size="small" label={t('rooms.shared')} />}
        </Box>
        <Typography variant="body2" color="text.secondary">
          {room.lastSession
            ? t('rooms.lastSession', { date: formatDate(room.lastSession, lang) })
            : t('rooms.noSession')}
        </Typography>
        {room.access === 'shared' && (
          <Typography variant="body2" color="text.secondary">
            {t('rooms.sharedBy', { name: room.owner.name ?? room.owner.email })}
          </Typography>
        )}
      </CardContent>
      <CardActions sx={{ justifyContent: 'space-between' }}>
        <CopyLinkButton friendlyId={room.friendlyId} />
        <Button
          variant="contained"
          disabled={start.isPending}
          onClick={() => start.mutate(room.friendlyId)}
        >
          {room.online ? t('rooms.join') : t('rooms.start')}
        </Button>
      </CardActions>
    </Card>
  )
}

function NewRoomDialog({ open, onClose }: { open: boolean; onClose: () => void }): ReactElement {
  const t = useT()
  const me = useMe()
  const navigate = useNavigate()
  const client = useQueryClient()
  const [name, setName] = useState('')
  const create = useMutation({
    mutationFn: () => api<Room>('/api/rooms', { method: 'POST', json: { name } }),
    onSuccess: room => {
      void client.invalidateQueries({ queryKey: ['rooms'] })
      setName('')
      onClose()
      void navigate(`/rooms/${room.friendlyId}`)
    }
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (name.trim()) create.mutate()
  }
  const limitReached = create.error instanceof ApiError && create.error.code === 'room_limit'
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <form onSubmit={submit}>
        <DialogTitle>{t('rooms.new')}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            label={t('rooms.name')}
            value={name}
            onChange={event => setName(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 255 } }}
            sx={{ mt: 1 }}
          />
          {limitReached && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              {t('rooms.limit', { count: me.data?.limits.roomLimit ?? 0 })}
            </Alert>
          )}
          {create.isError && !limitReached && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {t('app.error')}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{t('rooms.cancel')}</Button>
          <Button type="submit" variant="contained" disabled={!name.trim() || create.isPending}>
            {t('rooms.create')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}

export function RoomsPage(): ReactElement {
  const t = useT()
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const rooms = useQuery({
    queryKey: ['rooms'],
    queryFn: () => api<{ rooms: Room[] }>('/api/rooms'),
    refetchInterval: 15_000
  })
  const list = (rooms.data?.rooms ?? []).filter(room =>
    room.name.toLowerCase().includes(search.trim().toLowerCase())
  )
  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', mb: 3, flexWrap: 'wrap' }}>
        <Typography variant="h4" component="h1" sx={{ flex: 1 }}>
          {t('rooms.title')}
        </Typography>
        <TextField
          size="small"
          label={t('rooms.search')}
          value={search}
          onChange={event => setSearch(event.target.value)}
        />
        <Button variant="contained" startIcon={<Plus width={16} height={16} />} onClick={() => setCreating(true)}>
          {t('rooms.new')}
        </Button>
      </Box>
      {rooms.isError && <Alert severity="error">{t('app.error')}</Alert>}
      {rooms.data && rooms.data.rooms.length === 0 && (
        <Typography color="text.secondary">{t('rooms.empty')}</Typography>
      )}
      <Box
        sx={{
          display: 'grid',
          gap: 2,
          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))'
        }}
      >
        {list.map(room => (
          <RoomCard key={room.id} room={room} />
        ))}
      </Box>
      <NewRoomDialog open={creating} onClose={() => setCreating(false)} />
    </Box>
  )
}
