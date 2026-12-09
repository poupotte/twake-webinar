import { Videos } from '@linagora/twake-icons'
import {
  Alert,
  Empty,
  ListSkeleton,
  TextField,
  Typography
} from '@linagora/twake-mui'
import { useQuery } from '@tanstack/react-query'
import type { Recording } from '@twake-bbb/api-contract'
import { useState, type ReactElement } from 'react'

import { useDocumentTitle, useMe, useT } from '@/App'
import { api } from '@/session'
import { RecordingList } from '@/ui/recordings/RecordingList'

export function RecordingsPage(): ReactElement {
  const t = useT()
  const me = useMe()
  const [q, setQ] = useState('')
  useDocumentTitle(t('recordings.title'))
  const recordings = useQuery({
    queryKey: ['recordings', 'mine', q],
    queryFn: () =>
      api<{ recordings: Recording[] }>(
        `/api/recordings?q=${encodeURIComponent(q)}`
      )
  })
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
      {recordings.data?.recordings.length === 0 && (
        <Empty
          icon={Videos}
          title={t('recordings.emptyTitle')}
          text={q ? t('recordings.noMatch') : t('recordings.emptyText')}
        />
      )}
      {recordings.data && recordings.data.recordings.length > 0 && (
        <RecordingList
          recordings={recordings.data.recordings}
          editable
          showRoom
          saveToDrive
          allowed={me.data?.limits.allowedVisibilities ?? []}
        />
      )}
    </div>
  )
}
