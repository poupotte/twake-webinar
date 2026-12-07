import { Alert, Box, CircularProgress, Link, Typography } from '@linagora/twake-mui'
import { useQuery } from '@tanstack/react-query'
import type { PublicRoom, Recording } from '@twake-bbb/api-contract'
import type { ReactElement } from 'react'
import { Link as RouterLink, useParams } from 'react-router'

import { Banner, PlatformBar, Themed, useT } from '@/App'
import { RecordingsTable } from '@/components/RecordingsTable'
import { api } from '@/session'

export function PublicRecordingsPage(): ReactElement {
  const t = useT()
  const { friendlyId = '' } = useParams()
  const room = useQuery({
    queryKey: ['public-room', friendlyId],
    queryFn: () => api<PublicRoom>(`/api/rooms/${friendlyId}/public`)
  })
  const recordings = useQuery({
    queryKey: ['recordings', 'public', friendlyId],
    queryFn: () => api<{ recordings: Recording[] }>(`/api/rooms/${friendlyId}/public-recordings`)
  })
  const branding = room.data?.branding ?? null
  return (
    <Themed branding={branding}>
      <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
        <PlatformBar />
        <Banner branding={branding} />
        <Box component="main" sx={{ maxWidth: 1100, width: '100%', mx: 'auto', p: { xs: 2, md: 4 } }}>
          {(room.isPending || recordings.isPending) && <CircularProgress aria-label={t('app.loading')} />}
          {(room.isError || recordings.isError) && <Alert severity="error">{t('app.notFound')}</Alert>}
          {room.data && recordings.data && (
            <>
              <Typography variant="h4" component="h1" sx={{ mb: 1 }}>
                {t('recordings.public', { name: room.data.name })}
              </Typography>
              <Link component={RouterLink} to={`/rooms/${friendlyId}/join`} sx={{ display: 'inline-block', mb: 3 }}>
                {t('join.join')}
              </Link>
              {recordings.data.recordings.length === 0 ? (
                <Typography color="text.secondary">{t('recordings.publicEmpty')}</Typography>
              ) : (
                <RecordingsTable recordings={recordings.data.recordings} editable={false} allowed={[]} />
              )}
            </>
          )}
        </Box>
      </Box>
    </Themed>
  )
}
