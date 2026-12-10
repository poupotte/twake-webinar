import { Drive, Icon, Pen, Trash, Videos } from '@linagora/twake-icons'
import {
  Button,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  MenuItem,
  Select
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'

import {
  hasMp4,
  visibilityChoices,
  type Recording,
  type Visibility
} from '@/domain/recording'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { RowMenu } from '@/ds/RowMenu/RowMenu'
import { formatDate, useLang, useT } from '@/ui/i18n/useI18n'
import { useChangeRecording, useDeleteRecording } from '@/ui/queries/recordings'
import {
  useSaveToDrive,
  type SaveToDrive
} from '@/ui/recordings/useSaveToDrive'
import { RenameDialog } from '@/ui/rooms/RenameDialog'

function RecordingRow({
  recording,
  editable,
  allowed,
  showRoom,
  drive
}: {
  recording: Recording
  editable: boolean
  allowed: readonly Visibility[]
  showRoom: boolean
  drive: SaveToDrive
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const update = useChangeRecording(recording.recordId, () => {
    setRenaming(false)
  })
  const remove = useDeleteRecording(recording.recordId)
  const details = [
    showRoom ? recording.room.name : null,
    formatDate(recording.recordedAt, lang),
    t('recordings.minutes', { count: recording.lengthMinutes }),
    t('recordings.users', { smart_count: recording.participants })
  ].filter(Boolean)
  const canSave = drive.isAvailable && hasMp4(recording)
  const driveStatus = drive.statusOf(recording.recordId)
  const menuItems = [
    ...(canSave
      ? [
          {
            label: t(
              `recordings.drive.${driveStatus === 'idle' ? 'save' : driveStatus}`
            ),
            icon: Drive,
            disabled: driveStatus !== 'idle',
            onClick: () => {
              drive.save(recording)
            }
          }
        ]
      : []),
    ...(editable
      ? [
          {
            label: t('common.rename'),
            icon: Pen,
            onClick: () => {
              setRenaming(true)
            }
          },
          {
            label: t('common.delete'),
            icon: Trash,
            danger: true,
            onClick: () => {
              setDeleting(true)
            }
          }
        ]
      : [])
  ]
  return (
    <ListItem divider data-testid="recording-row" className="u-flex-wrap">
      <ListItemIcon>
        <Icon icon={Videos} />
      </ListItemIcon>
      <ListItemText
        primary={recording.name}
        secondary={details.join(' · ')}
        className="u-miw-4"
      />
      <div className="u-flex u-flex-items-center u-flex-wrap">
        {recording.formats.map((format, index) => (
          <Button
            variant="outlined"
            key={format.type}
            className={index > 0 ? 'u-ml-half' : undefined}
            size="small"
            component="a"
            href={format.url}
            target="_blank"
            rel="noreferrer"
          >
            {format.type === 'video'
              ? t('recordings.watchVideo')
              : format.type === 'presentation'
                ? t('recordings.viewPresentation')
                : t('recordings.openFormat', { format: format.type })}
          </Button>
        ))}
        {editable ? (
          <Select
            size="small"
            className="u-ml-half"
            value={recording.visibility}
            SelectDisplayProps={{ 'aria-label': t('recordings.visibility') }}
            onChange={event => {
              update.mutate({ visibility: event.target.value })
            }}
          >
            {visibilityChoices(allowed, recording.visibility).map(value => (
              <MenuItem
                key={value}
                value={value}
                disabled={!allowed.includes(value)}
              >
                {t(`recordings.${value}`)}
              </MenuItem>
            ))}
          </Select>
        ) : null}
        {menuItems.length > 0 && (
          <RowMenu
            label={t('common.moreActions', { name: recording.name })}
            items={menuItems}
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
        onSubmit={name => {
          update.mutate({ name })
        }}
        onClose={() => {
          setRenaming(false)
        }}
      />
      <ConfirmDialog
        open={deleting}
        danger
        title={t('recordings.deleteTitle')}
        text={t('recordings.deleteConfirm')}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          remove.mutate()
        }}
        onClose={() => {
          setDeleting(false)
        }}
      />
    </ListItem>
  )
}

export function RecordingList({
  recordings,
  editable,
  allowed,
  showRoom = false,
  saveToDrive = false
}: {
  recordings: Recording[]
  editable: boolean
  allowed: readonly Visibility[]
  showRoom?: boolean
  /** Offers "Save to Drive", to the users who may list the recordings */
  saveToDrive?: boolean
}): ReactElement {
  const drive = useSaveToDrive(saveToDrive)
  return (
    <>
      <List disablePadding data-testid="recordings-list">
        {recordings.map(recording => (
          <RecordingRow
            key={recording.recordId}
            recording={recording}
            editable={editable}
            allowed={allowed}
            showRoom={showRoom}
            drive={drive}
          />
        ))}
      </List>
      {/* The frames of the UPLOAD intents of Drive: no interface */}
      {drive.frames}
    </>
  )
}
