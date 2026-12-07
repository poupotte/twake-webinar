import { Icon, Pen, Trash, Videos } from '@linagora/twake-icons'
import {
  Button,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Select
} from '@linagora/twake-mui'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Recording, Visibility } from '@twake-bbb/api-contract'
import { useState, type ReactElement } from 'react'

import { useLang, useT } from '@/App'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { RowMenu } from '@/ds/RowMenu/RowMenu'
import { RenameDialog } from '@/ui/rooms/RenameDialog'
import { formatDate } from '@/ui/rooms/hooks'
import { api } from '@/session'

function RecordingRow({
  recording,
  editable,
  allowed,
  showRoom
}: {
  recording: Recording
  editable: boolean
  allowed: readonly Visibility[]
  showRoom: boolean
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const client = useQueryClient()
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const path = `/api/recordings/${encodeURIComponent(recording.recordId)}`
  const refresh = () => client.invalidateQueries({ queryKey: ['recordings'] })
  const update = useMutation({
    mutationFn: (body: { name?: string; visibility?: Visibility }) => api(path, { method: 'PATCH', json: body }),
    onSuccess: () => setRenaming(false),
    onSettled: refresh
  })
  const remove = useMutation({
    mutationFn: () => api(path, { method: 'DELETE' }),
    onSettled: refresh
  })
  const details = [
    showRoom ? recording.room.name : null,
    formatDate(recording.recordedAt, lang),
    t('recordings.minutes', { count: recording.lengthMinutes }),
    t('recordings.users', { smart_count: recording.participants })
  ].filter(Boolean)
  return (
    <ListItem divider data-testid="recording-row" className="u-flex-wrap">
      <ListItemIcon>
        <Icon icon={Videos} />
      </ListItemIcon>
      <ListItemText primary={recording.name} secondary={details.join(' · ')} className="u-miw-4" />
      <div className="u-flex u-flex-items-center u-flex-wrap">
        {recording.formats.map(format => (
          <Button key={format.type} size="small" component="a" href={format.url} target="_blank" rel="noreferrer">
            {format.type}
          </Button>
        ))}
        {editable ? (
          <Select
            size="small"
            className="u-ml-half"
            value={recording.visibility}
            SelectDisplayProps={{ 'aria-label': t('recordings.visibility') }}
            onChange={event => update.mutate({ visibility: event.target.value as Visibility })}
          >
            {[...new Set([...allowed, recording.visibility])].map(value => (
              <MenuItem key={value} value={value} disabled={!allowed.includes(value)}>
                {t(`recordings.${value}`)}
              </MenuItem>
            ))}
          </Select>
        ) : null}
        {editable && (
          <RowMenu
            label={t('common.moreActions', { name: recording.name })}
            items={[
              { label: t('common.rename'), icon: Pen, onClick: () => setRenaming(true) },
              { label: t('common.delete'), icon: Trash, danger: true, onClick: () => setDeleting(true) }
            ]}
          />
        )}
      </div>
      <RenameDialog
        open={renaming}
        title={t('recordings.rename')}
        label={t('recordings.name')}
        initial={recording.name}
        pending={update.isPending}
        failed={update.isError}
        onSubmit={name => update.mutate({ name })}
        onClose={() => setRenaming(false)}
      />
      <ConfirmDialog
        open={deleting}
        danger
        title={t('recordings.deleteTitle')}
        text={t('recordings.deleteConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => remove.mutate()}
        onClose={() => setDeleting(false)}
      />
    </ListItem>
  )
}

export function RecordingList({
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
  return (
    <List disablePadding data-testid="recordings-list">
      {recordings.map(recording => (
        <RecordingRow
          key={recording.recordId}
          recording={recording}
          editable={editable}
          allowed={allowed}
          showRoom={showRoom}
        />
      ))}
    </List>
  )
}
