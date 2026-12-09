import { Icon, Refresh } from '@linagora/twake-icons'
import {
  Chip,
  CircularProgress,
  IconButton,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import type { RoomDetails } from '@/domain/room'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { useResyncRecordings, useRoomRecordings } from '@/ui/queries/recordings'
import { RecordingList } from '@/ui/recordings/RecordingList'
import { DetailSection } from '@/ui/rooms/DetailSection'

/** The recordings of the room, and those BBB still processes */
export function RoomRecordings({ room }: { room: RoomDetails }): ReactElement {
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
