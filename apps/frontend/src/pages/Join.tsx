import {
  Alert,
  Button,
  Card,
  CardContent,
  Checkbox,
  CircularProgress,
  Content,
  FormControlLabel,
  Layout,
  Link,
  Main,
  TextField,
  Typography
} from '@linagora/twake-mui'
import { useMutation, useQuery } from '@tanstack/react-query'
import type { JoinOutcome, PublicRoom } from '@twake-bbb/api-contract'
import {
  useEffect,
  useEffectEvent,
  useState,
  type SubmitEvent,
  type ReactElement
} from 'react'
import { Link as RouterLink, useParams } from 'react-router'

import {
  Banner,
  PlatformBar,
  useDocumentTitle,
  useSessionUser,
  useT
} from '@/App'
import { AppFrame } from '@/ds/AppFrame/AppFrame'
import { api, ApiError, signIn } from '@/session'

const REFUSALS: Record<string, string> = {
  authentication_required: 'join.authRequired',
  access_code: 'join.badCode',
  recording_consent: 'join.consentRequired',
  name_required: 'join.nameRequired',
  organization_blocked: 'join.blocked'
}

export function JoinPage(): ReactElement {
  const t = useT()
  const user = useSessionUser()
  const { friendlyId = '' } = useParams()
  const [name, setName] = useState('')
  const [accessCode, setAccessCode] = useState('')
  const [consent, setConsent] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const room = useQuery({
    queryKey: ['public-room', friendlyId],
    queryFn: () => api<PublicRoom>(`/api/rooms/${friendlyId}/public`)
  })
  const join = useMutation({
    mutationFn: () =>
      api<JoinOutcome>(`/api/rooms/${friendlyId}/join`, {
        method: 'POST',
        json: {
          ...(user ? {} : { name: name.trim() }),
          ...(accessCode.trim() ? { accessCode: accessCode.trim() } : {}),
          recordingConsent: consent
        }
      }),
    onSuccess: outcome => {
      if (outcome.status === 'joined') {
        setWaiting(false)
        window.location.assign(outcome.url)
      } else {
        setWaiting(outcome.status === 'waiting')
      }
    }
  })
  const joinAgain = useEffectEvent(() => {
    join.mutate()
  })

  // Waiting: the server tells when the meeting starts; a slow poll covers a
  // stream that a proxy cut.
  useEffect(() => {
    if (!waiting) return
    const stream = new EventSource(`/api/rooms/${friendlyId}/stream`)
    stream.addEventListener('status', event => {
      const { online } = JSON.parse((event as MessageEvent<string>).data) as {
        online: boolean
      }
      if (online) joinAgain()
    })
    const poll = setInterval(() => {
      joinAgain()
    }, 20_000)
    return () => {
      stream.close()
      clearInterval(poll)
    }
  }, [waiting, friendlyId])

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    join.mutate()
  }
  const outcome = join.data
  const refusal =
    outcome?.status === 'refused' ? REFUSALS[outcome.reason] : null
  const data = room.data
  useDocumentTitle(data ? t('join.pageTitle', { name: data.name }) : null)
  return (
    <AppFrame
      top={
        <>
          <PlatformBar />
          <Banner message={data?.maintenanceBanner} />
        </>
      }
    >
      <Layout monoColumn withTopBar={false}>
        <Main>
          <Content
            role={undefined}
            className="u-flex u-flex-column u-flex-items-center u-p-1"
          >
            {room.isPending && (
              <CircularProgress
                className="u-mt-3"
                aria-label={t('app.loading')}
              />
            )}
            {room.isError && (
              <Alert severity="error" role="alert" className="u-mt-3">
                {room.error instanceof ApiError && room.error.status === 404
                  ? t('app.notFound')
                  : t('app.error')}
              </Alert>
            )}
            {data && (
              <Card variant="outlined" className="u-w-100 u-maw-6 u-mt-2">
                <CardContent>
                  <form onSubmit={submit} className="u-flex u-flex-column">
                    <Typography variant="body2" color="text.secondary">
                      {t('join.title')}
                    </Typography>
                    <Typography
                      variant="h3"
                      component="h1"
                      className="u-mv-half u-breakword"
                      data-testid="room-name"
                    >
                      {data.name}
                    </Typography>
                    {data.ownerName && (
                      <Typography color="text.secondary" className="u-mb-1">
                        {t('join.owner', { name: data.ownerName })}
                      </Typography>
                    )}
                    {user ? (
                      <Typography className="u-mb-1">
                        {t('join.signedInAs', {
                          name: user.name ?? user.email ?? ''
                        })}
                      </Typography>
                    ) : (
                      <TextField
                        required
                        margin="dense"
                        label={t('join.name')}
                        value={name}
                        onChange={event => {
                          setName(event.target.value)
                        }}
                        disabled={waiting}
                        autoComplete="name"
                        slotProps={{ htmlInput: { maxLength: 100 } }}
                      />
                    )}
                    {(data.viewerAccessCode || data.moderatorAccessCode) &&
                      !data.canStart && (
                        <TextField
                          margin="dense"
                          label={t('join.accessCode')}
                          value={accessCode}
                          onChange={event => {
                            setAccessCode(event.target.value)
                          }}
                          disabled={waiting}
                          helperText={
                            data.moderatorAccessCode
                              ? t('join.moderatorCodeHint')
                              : undefined
                          }
                        />
                      )}
                    {data.record && !data.canStart && (
                      <FormControlLabel
                        className="u-mt-half"
                        control={
                          <Checkbox
                            checked={consent}
                            onChange={event => {
                              setConsent(event.target.checked)
                            }}
                            disabled={waiting}
                          />
                        }
                        label={t('join.consent')}
                      />
                    )}
                    {refusal && (
                      <Alert severity="warning" role="alert" className="u-mt-1">
                        {t(refusal)}
                      </Alert>
                    )}
                    {refusal === 'join.authRequired' && !user && (
                      <Button
                        className="u-mt-half"
                        onClick={() => void signIn()}
                      >
                        {t('app.signIn')}
                      </Button>
                    )}
                    {join.isError && (
                      <Alert severity="error" role="alert" className="u-mt-1">
                        {t('app.error')}
                      </Alert>
                    )}
                    {waiting ? (
                      <Alert
                        severity="info"
                        icon={<CircularProgress size={18} />}
                        role="status"
                        className="u-mt-1"
                        data-testid="waiting"
                      >
                        {t('join.waiting')}
                      </Alert>
                    ) : (
                      <Button
                        type="submit"
                        variant="contained"
                        size="large"
                        className="u-mt-1"
                        disabled={join.isPending || (!user && !name.trim())}
                      >
                        {t('join.join')}
                      </Button>
                    )}
                    <div className="u-flex u-flex-wrap u-mt-1">
                      {data.canStart && (
                        <Link
                          component={RouterLink}
                          to={`/rooms/${data.friendlyId}`}
                          className="u-mr-1"
                        >
                          {t('join.manage')}
                        </Link>
                      )}
                      <Link
                        component={RouterLink}
                        to={`/rooms/${data.friendlyId}/public_recordings`}
                      >
                        {t('join.recordings')}
                      </Link>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}
          </Content>
        </Main>
      </Layout>
    </AppFrame>
  )
}
