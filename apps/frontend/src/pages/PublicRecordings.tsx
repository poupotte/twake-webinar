import { Videos } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  CircularProgress,
  Content,
  Empty,
  Layout,
  Main,
  Typography
} from '@linagora/twake-mui'
import { useQuery } from '@tanstack/react-query'
import type { PublicRoom, Recording } from '@twake-bbb/api-contract'
import type { ReactElement } from 'react'
import { Link as RouterLink, useParams } from 'react-router'

import { Banner, PlatformBar, useDocumentTitle, useT } from '@/App'
import { AppFrame } from '@/ds/AppFrame/AppFrame'
import { api } from '@/session'
import { RecordingList } from '@/ui/recordings/RecordingList'

export function PublicRecordingsPage(): ReactElement {
  const t = useT()
  const { friendlyId = '' } = useParams()
  const room = useQuery({
    queryKey: ['public-room', friendlyId],
    queryFn: () => api<PublicRoom>(`/api/rooms/${friendlyId}/public`)
  })
  const recordings = useQuery({
    queryKey: ['recordings', 'public', friendlyId],
    queryFn: () =>
      api<{ recordings: Recording[] }>(
        `/api/rooms/${friendlyId}/public-recordings`
      )
  })
  useDocumentTitle(
    room.data ? t('recordings.public', { name: room.data.name }) : null
  )
  return (
    <AppFrame
      top={
        <>
          <PlatformBar />
          <Banner message={room.data?.maintenanceBanner} />
        </>
      }
    >
      <Layout monoColumn withTopBar={false}>
        <Main>
          <Content role={undefined} className="u-p-2">
            {(room.isPending || recordings.isPending) && (
              <CircularProgress aria-label={t('app.loading')} />
            )}
            {(room.isError || recordings.isError) && (
              <Alert severity="error" role="alert">
                {t('app.notFound')}
              </Alert>
            )}
            {room.data && recordings.data && (
              <>
                <div className="u-flex u-flex-items-center u-flex-wrap u-mb-1">
                  <Typography
                    variant="h3"
                    component="h1"
                    className="u-flex-grow-1 u-mr-1"
                  >
                    {t('recordings.public', { name: room.data.name })}
                  </Typography>
                  <Button
                    variant="contained"
                    component={RouterLink}
                    to={`/rooms/${friendlyId}/join`}
                  >
                    {t('join.join')}
                  </Button>
                </div>
                {recordings.data.recordings.length === 0 ? (
                  <Empty icon={Videos} title={t('recordings.publicEmpty')} />
                ) : (
                  <RecordingList
                    recordings={recordings.data.recordings}
                    editable={false}
                    allowed={[]}
                  />
                )}
              </>
            )}
          </Content>
        </Main>
      </Layout>
    </AppFrame>
  )
}
