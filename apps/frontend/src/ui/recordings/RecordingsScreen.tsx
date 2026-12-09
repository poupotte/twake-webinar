import { Videos } from '@linagora/twake-icons'
import {
  Alert,
  Empty,
  ListSkeleton,
  TextField,
  Typography
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'

import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { useMyRecordings } from '@/ui/queries/recordings'
import { RecordingList } from '@/ui/recordings/RecordingList'
import { useDocumentTitle } from '@/ui/useDocumentTitle'

export function RecordingsScreen(): ReactElement {
  const t = useT()
  const me = useMe()
  const [q, setQ] = useState('')
  useDocumentTitle(t('recordings.title'))
  const recordings = useMyRecordings(q)
  return (
    <div className="u-p-2 u-ov-auto">
      <div className="u-flex u-flex-items-center u-flex-wrap u-mb-1">
        <Typography
          variant="h3"
          component="h1"
          className="u-flex-grow-1 u-mr-1"
        >
          {t('recordings.title')}
        </Typography>
        <TextField
          size="small"
          type="search"
          label={t('recordings.search')}
          value={q}
          onChange={event => {
            setQ(event.target.value)
          }}
        />
      </div>
      {recordings.isPending && <ListSkeleton count={4} />}
      {recordings.isError && (
        <Alert severity="error" role="alert">
          {t('app.error')}
        </Alert>
      )}
      {recordings.data?.length === 0 && (
        <Empty
          icon={Videos}
          title={t('recordings.emptyTitle')}
          text={q ? t('recordings.noMatch') : t('recordings.emptyText')}
        />
      )}
      {recordings.data && recordings.data.length > 0 && (
        <RecordingList
          recordings={recordings.data}
          editable
          showRoom
          saveToDrive
          allowed={me.data?.limits.allowedVisibilities ?? []}
        />
      )}
    </div>
  )
}
