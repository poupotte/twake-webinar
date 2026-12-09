import { ListSkeleton, Typography } from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import { VISIBILITIES } from '@/domain/recording'
import { AdminView } from '@/ui/admin/AdminView'
import { useT } from '@/ui/i18n/useI18n'
import { useAdminRecordings } from '@/ui/queries/admin'
import { RecordingList } from '@/ui/recordings/RecordingList'
import { useBarSearch } from '@/ui/shell/BarSearch'

export function RecordingsAdmin(): ReactElement {
  const t = useT()
  const q = useBarSearch(t('recordings.search'))
  const recordings = useAdminRecordings(q)
  return (
    <AdminView section="recordings">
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
