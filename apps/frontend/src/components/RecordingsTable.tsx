import {
  Box,
  Button,
  IconButton,
  Link,
  MenuItem,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import { Pen, Trash } from '@linagora/twake-icons'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Recording, Visibility } from '@twake-bbb/api-contract'
import { useState, type ReactElement } from 'react'

import { useLang, useT } from '@/App'
import { formatDate } from '@/pages/Rooms'
import { api } from '@/session'

function NameCell({ recording, editable }: { recording: Recording; editable: boolean }): ReactElement {
  const t = useT()
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(recording.name)
  const rename = useMutation({
    mutationFn: () =>
      api(`/api/recordings/${encodeURIComponent(recording.recordId)}`, {
        method: 'PATCH',
        json: { name }
      }),
    onSuccess: () => {
      setEditing(false)
      void client.invalidateQueries({ queryKey: ['recordings'] })
    }
  })
  if (editing) {
    return (
      <Box
        component="form"
        onSubmit={event => {
          event.preventDefault()
          rename.mutate()
        }}
        sx={{ display: 'flex', gap: 1 }}
      >
        <TextField size="small" value={name} onChange={event => setName(event.target.value)} autoFocus />
        <Button type="submit" size="small" disabled={!name.trim()}>
          OK
        </Button>
      </Box>
    )
  }
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Typography variant="body2">{recording.name}</Typography>
      {editable && (
        <Tooltip title={t('room.rename')}>
          <IconButton size="small" aria-label={t('room.rename')} onClick={() => setEditing(true)}>
            <Pen width={14} height={14} />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  )
}

export function RecordingsTable({
  recordings,
  editable,
  allowed,
  showRoom = false
}: {
  recordings: Recording[]
  editable: boolean
  allowed: readonly Visibility[]
  showRoom?: boolean
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const client = useQueryClient()
  const update = useMutation({
    mutationFn: ({ recordId, visibility }: { recordId: string; visibility: Visibility }) =>
      api(`/api/recordings/${encodeURIComponent(recordId)}`, {
        method: 'PATCH',
        json: { visibility }
      }),
    onSettled: () => client.invalidateQueries({ queryKey: ['recordings'] })
  })
  const remove = useMutation({
    mutationFn: (recordId: string) =>
      api(`/api/recordings/${encodeURIComponent(recordId)}`, { method: 'DELETE' }),
    onSettled: () => client.invalidateQueries({ queryKey: ['recordings'] })
  })
  if (recordings.length === 0) {
    return <Typography color="text.secondary">{t('recordings.empty')}</Typography>
  }
  return (
    <Table size="small" data-testid="recordings-table">
      <TableHead>
        <TableRow>
          <TableCell>{t('recordings.name')}</TableCell>
          {showRoom && <TableCell>{t('recordings.room')}</TableCell>}
          <TableCell>{t('recordings.date')}</TableCell>
          <TableCell>{t('recordings.length')}</TableCell>
          <TableCell>{t('recordings.participants')}</TableCell>
          <TableCell>{t('recordings.visibility')}</TableCell>
          <TableCell>{t('recordings.formats')}</TableCell>
          {editable && <TableCell />}
        </TableRow>
      </TableHead>
      <TableBody>
        {recordings.map(recording => (
          <TableRow key={recording.recordId} data-testid="recording-row">
            <TableCell>
              <NameCell recording={recording} editable={editable} />
            </TableCell>
            {showRoom && <TableCell>{recording.room.name}</TableCell>}
            <TableCell>{formatDate(recording.recordedAt, lang)}</TableCell>
            <TableCell>{t('recordings.minutes', { count: recording.lengthMinutes })}</TableCell>
            <TableCell>{recording.participants}</TableCell>
            <TableCell>
              {editable ? (
                <Select
                  size="small"
                  value={recording.visibility}
                  SelectDisplayProps={{ 'aria-label': t('recordings.visibility') }}
                  onChange={event =>
                    update.mutate({
                      recordId: recording.recordId,
                      visibility: event.target.value as Visibility
                    })
                  }
                >
                  {[...new Set([...allowed, recording.visibility])].map(value => (
                    <MenuItem key={value} value={value} disabled={!allowed.includes(value)}>
                      {t(`recordings.${value}`)}
                    </MenuItem>
                  ))}
                </Select>
              ) : (
                t(`recordings.${recording.visibility}`)
              )}
            </TableCell>
            <TableCell>
              {recording.formats.map(format => (
                <Link key={format.type} href={format.url} target="_blank" rel="noreferrer" sx={{ mr: 1 }}>
                  {format.type}
                </Link>
              ))}
            </TableCell>
            {editable && (
              <TableCell>
                <Tooltip title={t('recordings.delete')}>
                  <IconButton
                    size="small"
                    aria-label={t('recordings.delete')}
                    onClick={() => {
                      if (window.confirm(t('recordings.deleteConfirm'))) remove.mutate(recording.recordId)
                    }}
                  >
                    <Trash width={16} height={16} />
                  </IconButton>
                </Tooltip>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
