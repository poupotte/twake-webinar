import { Chip, CircularProgress, Typography } from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import type { RoomDetails } from '@/domain/room'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { useRoomRecordings } from '@/ui/queries/recordings'
import { RecordingList } from '@/ui/recordings/RecordingList'
import { DetailSection } from '@/ui/rooms/DetailSection'

/**
 * The recordings of the room, and those BBB still processes. They are read
 * again each time the modal opens: BBB reports a new one to the server.
 */
export function RoomRecordings({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const recordings = useRoomRecordings(room.friendlyId)
  return (
    <DetailSection title={t('recordings.title')}>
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
