import { Alert, Box, CircularProgress, TextField, Typography } from '@linagora/twake-mui'
import { useQuery } from '@tanstack/react-query'
import type { Recording } from '@twake-bbb/api-contract'
import { useState, type ReactElement } from 'react'

import { useMe, useT } from '@/App'
import { RecordingsTable } from '@/components/RecordingsTable'
import { api } from '@/session'

export function RecordingsPage(): ReactElement {
  const t = useT()
  const me = useMe()
  const [q, setQ] = useState('')
  const recordings = useQuery({
    queryKey: ['recordings', 'mine', q],
    queryFn: () => api<{ recordings: Recording[] }>(`/api/recordings?q=${encodeURIComponent(q)}`)
  })
  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 3 }}>
        <Typography variant="h4" component="h1" sx={{ flex: 1 }}>
          {t('recordings.title')}
        </Typography>
        <TextField size="small" label={t('recordings.search')} value={q} onChange={event => setQ(event.target.value)} />
      </Box>
      {recordings.isPending && <CircularProgress aria-label={t('app.loading')} />}
      {recordings.isError && <Alert severity="error">{t('app.error')}</Alert>}
      {recordings.data && (
        <RecordingsTable
          recordings={recordings.data.recordings}
          editable
          showRoom
          allowed={me.data?.limits.allowedVisibilities ?? []}
        />
      )}
    </Box>
  )
}
