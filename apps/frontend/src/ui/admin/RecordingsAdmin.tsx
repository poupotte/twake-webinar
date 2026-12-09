import { ListSkeleton, TextField, Typography } from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'

import { VISIBILITIES } from '@/domain/recording'
import { AdminView } from '@/ui/admin/AdminView'
import { useT } from '@/ui/i18n/useI18n'
import { useAdminRecordings } from '@/ui/queries/admin'
import { RecordingList } from '@/ui/recordings/RecordingList'

export function RecordingsAdmin(): ReactElement {
  const t = useT()
  const [q, setQ] = useState('')
  const recordings = useAdminRecordings(q)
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
      {recordings.data?.length === 0 && (
        <Typography color="text.secondary">{t('recordings.empty')}</Typography>
      )}
      {recordings.data && (
        <RecordingList
          recordings={recordings.data}
          editable
          showRoom
          allowed={VISIBILITIES}
        />
      )}
    </AdminView>
  )
}
