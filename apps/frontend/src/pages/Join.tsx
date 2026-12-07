import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Link,
  TextField,
  Typography
} from '@linagora/twake-mui'
import { useMutation, useQuery } from '@tanstack/react-query'
import type { JoinOutcome, PublicRoom } from '@twake-bbb/api-contract'
import { useEffect, useRef, useState, type FormEvent, type ReactElement } from 'react'
import { Link as RouterLink, useParams } from 'react-router'

import { Banner, Footer, PlatformBar, Themed, useSessionUser, useT } from '@/App'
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
  const joinRef = useRef(join.mutate)
  joinRef.current = join.mutate

  // Waiting: the server tells when the meeting starts; a slow poll covers a
  // stream that a proxy cut.
  useEffect(() => {
    if (!waiting) return
    const stream = new EventSource(`/api/rooms/${friendlyId}/stream`)
    stream.addEventListener('status', event => {
      const { online } = JSON.parse((event as MessageEvent<string>).data) as { online: boolean }
      if (online) joinRef.current()
    })
    const poll = setInterval(() => joinRef.current(), 20_000)
    return () => {
      stream.close()
      clearInterval(poll)
    }
  }, [waiting, friendlyId])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    join.mutate()
  }
  const outcome = join.data
  const refusal = outcome?.status === 'refused' ? REFUSALS[outcome.reason] : null
  const data = room.data
  return (
    <Themed branding={data?.branding ?? null}>
      <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100%', bgcolor: 'background.default' }}>
        <PlatformBar />
        <Banner branding={data?.branding ?? null} />
        <Box component="main" sx={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', p: 2, pt: { xs: 4, md: 10 } }}>
          {room.isPending && <CircularProgress aria-label={t('app.loading')} />}
          {room.isError && (
            <Alert severity="error">
              {room.error instanceof ApiError && room.error.status === 404 ? t('app.notFound') : t('app.error')}
            </Alert>
          )}
          {data && (
            <Card variant="outlined" sx={{ width: '100%', maxWidth: 480 }}>
              <CardContent component="form" onSubmit={submit} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {data.branding?.logoUrl && (
                  <Box component="img" src={data.branding.logoUrl} alt="" sx={{ maxHeight: 48, alignSelf: 'flex-start' }} />
                )}
                <Typography variant="body2" color="text.secondary">
                  {t('join.title')}
                </Typography>
                <Typography variant="h4" component="h1" data-testid="room-name">
                  {data.name}
                </Typography>
                {data.ownerName && (
                  <Typography color="text.secondary">{t('join.owner', { name: data.ownerName })}</Typography>
                )}
                {user ? (
                  <Typography>{t('join.signedInAs', { name: user.name ?? user.email ?? '' })}</Typography>
                ) : (
                  <TextField
                    required
                    label={t('join.name')}
                    value={name}
                    onChange={event => setName(event.target.value)}
                    disabled={waiting}
                    slotProps={{ htmlInput: { maxLength: 100 } }}
                  />
                )}
                {(data.viewerAccessCode || data.moderatorAccessCode) && !data.canStart && (
                  <TextField
                    label={t('join.accessCode')}
                    value={accessCode}
                    onChange={event => setAccessCode(event.target.value)}
                    disabled={waiting}
                    helperText={data.moderatorAccessCode ? t('join.moderatorCodeHint') : undefined}
                  />
                )}
                {data.record && !data.canStart && (
                  <FormControlLabel
                    control={<Checkbox checked={consent} onChange={event => setConsent(event.target.checked)} disabled={waiting} />}
                    label={t('join.consent')}
                  />
                )}
                {refusal && <Alert severity="warning">{t(refusal)}</Alert>}
                {refusal === 'join.authRequired' && !user && (
                  <Button onClick={() => void signIn()}>
                    {t('app.signIn')}
                  </Button>
                )}
                {join.isError && <Alert severity="error">{t('app.error')}</Alert>}
                {waiting ? (
                  <Alert severity="info" icon={<CircularProgress size={18} />} data-testid="waiting">
                    {t('join.waiting')}
                  </Alert>
                ) : (
                  <Button type="submit" variant="contained" size="large" disabled={join.isPending || (!user && !name.trim())}>
                    {t('join.join')}
                  </Button>
                )}
                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                  {data.canStart && (
                    <Link component={RouterLink} to={`/rooms/${data.friendlyId}`}>
                      {t('join.manage')}
                    </Link>
                  )}
                  <Link component={RouterLink} to={`/rooms/${data.friendlyId}/public_recordings`}>
                    {t('join.recordings')}
                  </Link>
                </Box>
              </CardContent>
            </Card>
          )}
        </Box>
        <Footer branding={data?.branding ?? null} />
      </Box>
    </Themed>
  )
}
