import {
  Drive,
  Eye,
  FileTypeSlide,
  FileTypeVideo,
  Icon,
  LinkOut,
  Pen,
  Trash,
  Videos
} from '@linagora/twake-icons'
import { Button, IconButton, Tooltip, Typography } from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'

import {
  hasMp4,
  type Recording,
  type RecordingFormat,
  type Visibility
} from '@/domain/recording'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import {
  NAME_MAX_WIDTH,
  DataTable,
  DataTableCell,
  DataTableRow,
  MenuCell,
  type DataTableColumn
} from '@/ds/DataTable/DataTable'
import { RowMenu, type RowMenuItem } from '@/ds/RowMenu/RowMenu'
import { useT } from '@/ui/i18n/useI18n'
import { useChangeRecording, useDeleteRecording } from '@/ui/queries/recordings'
import {
  useSaveToDrive,
  type SaveToDrive
} from '@/ui/recordings/useSaveToDrive'
import { VisibilityDialog } from '@/ui/recordings/VisibilityDialog'
import { RenameDialog } from '@/ui/rooms/RenameDialog'
import { ShortDate } from '@/ui/shell/ShortDate'

type Column = 'name' | 'room' | 'date' | 'length' | 'visibility' | 'menu'

/**
 * Where the playbacks of a row are: icons on hover and in its menu, as the
 * actions of a Drive list, or always shown as buttons named by what they
 * play, for the visitors of the public page who come to play them.
 */
type Playbacks = 'hover' | 'buttons'

/** What a playback is called, and its icon */
function usePlayback(): (format: RecordingFormat) => {
  label: string
  icon: typeof Videos
} {
  const t = useT()
  return format =>
    format.type === 'video'
      ? { label: t('recordings.watchVideo'), icon: FileTypeVideo }
      : format.type === 'presentation'
        ? { label: t('recordings.viewPresentation'), icon: FileTypeSlide }
        : {
            label: t('recordings.openFormat', { format: format.type }),
            icon: LinkOut
          }
}

const open = (url: string) => {
  window.open(url, '_blank', 'noreferrer')
}

/** The playbacks of a row as icons, shown on hover */
function hoverPlaybacks(
  recording: Recording,
  playback: ReturnType<typeof usePlayback>
): ReactElement[] {
  return recording.formats.map(format => {
    const { label, icon } = playback(format)
    return (
      <Tooltip key={format.type} title={label}>
        <IconButton
          size="small"
          component="a"
          href={format.url}
          target="_blank"
          rel="noreferrer"
          aria-label={label}
        >
          <Icon icon={icon} />
        </IconButton>
      </Tooltip>
    )
  })
}

function RecordingRow({
  recording,
  editable,
  allowed,
  showRoom,
  drive,
  playbacks
}: {
  recording: Recording
  editable: boolean
  allowed: readonly Visibility[]
  showRoom: boolean
  drive: SaveToDrive
  playbacks: Playbacks
}): ReactElement {
  const t = useT()
  const playback = usePlayback()
  const [opened, setOpened] = useState<
    'rename' | 'visibility' | 'delete' | null
  >(null)
  const close = () => {
    setOpened(null)
  }
  const update = useChangeRecording(recording.recordId, close)
  const remove = useDeleteRecording(recording.recordId)
  const canSave = drive.isAvailable && hasMp4(recording)
  const driveStatus = drive.statusOf(recording.recordId)
  // The playbacks (also shown on hover: a touch screen finds them here),
  // then Drive, then the recording, its deletion apart at the end
  const sections: RowMenuItem[][] = [
    playbacks === 'hover'
      ? recording.formats.map(format => ({
          ...playback(format),
          onClick: () => {
            open(format.url)
          }
        }))
      : [],
    canSave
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
      : [],
    editable
      ? [
          {
            label: t('recordings.changeVisibility'),
            icon: Eye,
            onClick: () => {
              setOpened('visibility')
            }
          },
          {
            label: t('common.rename'),
            icon: Pen,
            onClick: () => {
              setOpened('rename')
            }
          }
        ]
      : [],
    editable
      ? [
          {
            label: t('common.delete'),
            icon: Trash,
            danger: true,
            onClick: () => {
              setOpened('delete')
            }
          }
        ]
      : []
  ]
  return (
    <DataTableRow hover data-testid="recording-row">
      <DataTableCell>
        <div className="u-flex u-flex-items-center">
          <Icon className="u-mr-1 u-flex-shrink-0" icon={Videos} />
          <div className="u-ellipsis">
            <Typography variant="body1" noWrap>
              {recording.name}
            </Typography>
            <Typography variant="caption" color="textSecondary" noWrap>
              {t('recordings.users', { smart_count: recording.participants })}
            </Typography>
          </div>
        </div>
      </DataTableCell>
      {showRoom && (
        <DataTableCell>
          <Typography variant="body2" color="textSecondary" noWrap>
            {recording.room.name}
          </Typography>
        </DataTableCell>
      )}
      <DataTableCell>
        <ShortDate value={recording.recordedAt} />
      </DataTableCell>
      <DataTableCell>
        <Typography variant="body2" color="textSecondary" noWrap>
          {t('recordings.minutes', { count: recording.lengthMinutes })}
        </Typography>
      </DataTableCell>
      {editable && (
        <DataTableCell>
          <Typography
            variant="body2"
            color="textSecondary"
            noWrap
            data-testid="recording-visibility"
          >
            {t(`recordings.${recording.visibility}`)}
          </Typography>
        </DataTableCell>
      )}
      <MenuCell
        actions={
          playbacks === 'hover'
            ? hoverPlaybacks(recording, playback)
            : undefined
        }
      >
        {playbacks === 'buttons' && (
          <div className="u-flex u-flex-wrap u-flex-justify-end u-flex-items-center">
            {recording.formats.map((format, index) => (
              <Button
                key={format.type}
                variant="outlined"
                size="small"
                className={index > 0 ? 'u-ml-half' : undefined}
                component="a"
                href={format.url}
                target="_blank"
                rel="noreferrer"
              >
                {playback(format).label}
              </Button>
            ))}
          </div>
        )}
        {sections.some(section => section.length > 0) && (
          <RowMenu
            label={t('common.moreActions', { name: recording.name })}
            sections={sections}
          />
        )}
        <VisibilityDialog
          open={opened === 'visibility'}
          current={recording.visibility}
          allowed={allowed}
          pending={update.isPending}
          failed={update.isError}
          onSubmit={visibility => {
            update.mutate({ visibility })
          }}
          onClose={close}
        />
        <RenameDialog
          open={opened === 'rename'}
          title={t('recordings.rename')}
          label={t('recordings.name')}
          initial={recording.name}
          pending={update.isPending}
          failed={update.isError}
          onSubmit={name => {
            update.mutate({ name })
          }}
          onClose={close}
        />
        <ConfirmDialog
          open={opened === 'delete'}
          danger
          title={t('recordings.deleteTitle')}
          text={t('recordings.deleteConfirm')}
          confirmLabel={t('common.delete')}
          cancelLabel={t('common.cancel')}
          onConfirm={() => {
            remove.mutate()
          }}
          onClose={close}
        />
      </MenuCell>
    </DataTableRow>
  )
}

export function RecordingList({
  recordings,
  editable,
  allowed,
  showRoom = false,
  saveToDrive = false,
  playbacks = 'hover'
}: {
  recordings: Recording[]
  editable: boolean
  allowed: readonly Visibility[]
  showRoom?: boolean
  /** Offers "Save to Drive", to the users who may list the recordings */
  saveToDrive?: boolean
  playbacks?: Playbacks
}): ReactElement {
  const t = useT()
  const drive = useSaveToDrive(saveToDrive)
  const columns: DataTableColumn<Column>[] = [
    {
      id: 'name',
      label: t('recordings.columns.name'),
      maxWidth: NAME_MAX_WIDTH
    },
    ...(showRoom
      ? [
          {
            id: 'room' as const,
            label: t('recordings.room'),
            width: '12rem',
            wideOnly: true
          }
        ]
      : []),
    { id: 'date', label: t('recordings.columns.date'), width: '9rem' },
    {
      id: 'length',
      label: t('recordings.columns.length'),
      width: '6rem',
      wideOnly: true
    },
    ...(editable
      ? [
          {
            id: 'visibility' as const,
            wideOnly: true,
            label: t('recordings.visibility'),
            width: '10rem'
          }
        ]
      : []),
    // The menu, and the playbacks on hover; or the playback buttons
    playbacks === 'hover'
      ? { id: 'menu', width: '10rem', narrowWidth: '3.5rem' }
      : { id: 'menu', width: '22rem', narrowWidth: '11rem' }
  ]
  return (
    <div data-testid="recordings-list">
      <DataTable columns={columns}>
        {recordings.map(recording => (
          <RecordingRow
            key={recording.recordId}
            recording={recording}
            editable={editable}
            allowed={allowed}
            showRoom={showRoom}
            drive={drive}
            playbacks={playbacks}
          />
        ))}
      </DataTable>
      {/* The frames of the UPLOAD intents of Drive: no interface */}
      {drive.frames}
    </div>
  )
}
