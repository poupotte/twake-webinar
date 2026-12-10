import { Videos } from '@linagora/twake-icons'
import { Empty, ListSkeleton } from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'

import { VISIBILITIES } from '@/domain/recording'
import { AdminView } from '@/ui/admin/AdminView'
import { useT } from '@/ui/i18n/useI18n'
import { useAdminRecordings } from '@/ui/queries/admin'
import { RecordingList } from '@/ui/recordings/RecordingList'
import { ListSearch } from '@/ui/shell/ListSearch'

export function RecordingsAdmin(): ReactElement {
  const t = useT()
  const [q, setQ] = useState('')
  const recordings = useAdminRecordings(q)
  return (
    <AdminView
      section="recordings"
      search={
        <ListSearch label={t('recordings.search')} value={q} onChange={setQ} />
      }
    >
      {recordings.isPending && <ListSkeleton count={4} />}
      {recordings.data?.length === 0 && (
        <Empty
          iconLook="tile"
          icon={Videos}
          title={q ? t('recordings.noMatch') : t('recordings.emptyTitle')}
          text={q ? undefined : t('recordings.adminEmptyText')}
        />
      )}
      {recordings.data && recordings.data.length > 0 && (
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
