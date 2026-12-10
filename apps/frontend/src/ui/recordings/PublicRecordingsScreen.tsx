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
import type { ReactElement } from 'react'
import { Link as RouterLink, useParams } from 'react-router'

import { AppFrame } from '@/ds/AppFrame/AppFrame'
import { useT } from '@/ui/i18n/useI18n'
import { usePublicRecordings } from '@/ui/queries/recordings'
import { usePublicRoom } from '@/ui/queries/rooms'
import { RecordingList } from '@/ui/recordings/RecordingList'
import { Banner } from '@/ui/shell/Banner'
import { PlatformBar } from '@/ui/shell/PlatformBar'
import { useDocumentTitle } from '@/ui/useDocumentTitle'

export function PublicRecordingsScreen(): ReactElement {
  const t = useT()
  const { friendlyId = '' } = useParams()
  const room = usePublicRoom(friendlyId)
  const recordings = usePublicRecordings(friendlyId)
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
                {recordings.data.length === 0 ? (
                  <Empty
                    iconLook="tile"
                    icon={Videos}
                    title={t('recordings.publicEmpty')}
                  />
                ) : (
                  <RecordingList
                    recordings={recordings.data}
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
