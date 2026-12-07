import { SdkProvider, TwakeBar, TWAKE_BAR_HEIGHT } from '@linagora/twake-bar'
import {
  AlertProvider,
  Alert,
  Box,
  Button,
  CircularProgress,
  Tab,
  Tabs,
  TwakeMuiThemeProvider,
  Typography
} from '@linagora/twake-mui'
import { createSdk } from '@linagora/twake-sdk'
import {
  QueryClient,
  QueryClientProvider,
  useQuery
} from '@tanstack/react-query'
import type { Branding, Me } from '@twake-bbb/api-contract'
import {
  createContext,
  useContext,
  useMemo,
  type ReactElement,
  type ReactNode
} from 'react'
import {
  BrowserRouter,
  Link as RouterLink,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation
} from 'react-router'
import { I18n, useI18n as useTwakeI18n } from 'twake-i18n'

import en from '@/locales/en.json'
import fr from '@/locales/fr.json'
import { AdminPage } from '@/pages/Admin'
import { JoinPage } from '@/pages/Join'
import { PublicRecordingsPage } from '@/pages/PublicRecordings'
import { RecordingsPage } from '@/pages/Recordings'
import { RoomPage } from '@/pages/Room'
import { RoomsPage } from '@/pages/Rooms'
import { api, signIn, signOut, type SessionUser } from '@/session'

const DICTIONARIES = { en, fr } as const
type Lang = keyof typeof DICTIONARIES

export function useT(): (key: string, options?: Record<string, unknown>) => string {
  return useTwakeI18n().t as (key: string, options?: Record<string, unknown>) => string
}

export function useLang(): string {
  return useTwakeI18n().lang as string
}

const SessionContext = createContext<SessionUser | null>(null)
export const useSessionUser = () => useContext(SessionContext)

export function useMe() {
  const user = useSessionUser()
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api<Me>('/api/me'),
    enabled: user !== null,
    staleTime: 60_000
  })
}

function pickLang(preferred: string | null | undefined): Lang {
  for (const candidate of [preferred, ...navigator.languages]) {
    const base = candidate?.slice(0, 2).toLowerCase()
    if (base === 'fr' || base === 'en') return base
  }
  return 'en'
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } }
})

export function App({ user }: { user: SessionUser | null }): ReactElement {
  return (
    <SessionContext.Provider value={user}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Localized />
        </BrowserRouter>
      </QueryClientProvider>
    </SessionContext.Provider>
  )
}

/** Language and theme follow the common settings, once they are known. */
function Localized(): ReactElement {
  const me = useMe()
  const lang = pickLang(me.data?.language)
  const branding = me.data?.branding ?? null
  return (
    <Themed branding={branding} dark={me.data?.theme === 'dark'}>
      <I18n
        lang={lang}
        defaultLang="en"
        dictRequire={(code: string) => DICTIONARIES[(code as Lang) in DICTIONARIES ? (code as Lang) : 'en']}
        polyglot={null}
        context={null}
      >
        <AlertProvider>
          <AppRoutes />
        </AlertProvider>
      </I18n>
    </Themed>
  )
}

export function Themed({
  branding,
  dark,
  children
}: {
  branding: Branding | null
  dark?: boolean
  children: ReactNode
}): ReactElement {
  const color = branding?.primaryColor
  const themeOptions = useMemo(
    () => (color ? { palette: { primary: { main: color } } } : {}),
    [color]
  )
  return (
    <TwakeMuiThemeProvider mode={dark ? 'dark' : 'light'} themeOptions={themeOptions}>
      {children}
    </TwakeMuiThemeProvider>
  )
}

function AppRoutes(): ReactElement {
  return (
    <Routes>
      <Route path="/rooms/:friendlyId/join" element={<JoinPage />} />
      <Route
        path="/rooms/:friendlyId/public_recordings"
        element={<PublicRecordingsPage />}
      />
      <Route element={<Shell />}>
        <Route path="/" element={<RoomsPage />} />
        <Route path="/rooms/:friendlyId" element={<RoomPage />} />
        <Route path="/recordings" element={<RecordingsPage />} />
        <Route path="/admin/*" element={<AdminPage />} />
        <Route path="/auth/callback" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

function NotFound(): ReactElement {
  const t = useT()
  return (
    <Box sx={{ p: 4 }}>
      <Typography variant="h5">{t('app.notFound')}</Typography>
      <Button component={RouterLink} to="/" sx={{ mt: 2 }}>
        {t('app.back')}
      </Button>
    </Box>
  )
}

export function PlatformBar(): ReactElement {
  const t = useT()
  const user = useSessionUser()
  const sdk = useMemo(
    () =>
      user?.workplaceFqdn && user.idToken
        ? createSdk({ platformURL: `https://${user.workplaceFqdn}`, idToken: user.idToken })
        : null,
    [user]
  )
  const app = {
    slug: 'bbb',
    name: t('app.name'),
    icon: new URL('/icon.svg', window.location.origin).href,
    textIcon: new URL('/text-icon.svg', window.location.origin).href
  }
  const fallback = user
    ? { user: { name: user.name ?? user.email ?? '', email: user.email ?? '' } }
    : { userMenu: false as const }
  const bar = (
    <TwakeBar
      app={app}
      onLogOut={() => void signOut()}
      fallback={fallback}
      slots={user ? {} : { right: <Button onClick={() => void signIn()}>{t('app.signIn')}</Button> }}
    />
  )
  return (
    <Box sx={{ height: TWAKE_BAR_HEIGHT, flexShrink: 0 }} component="header">
      {sdk ? <SdkProvider client={sdk}>{bar}</SdkProvider> : bar}
    </Box>
  )
}

const NAV = [
  { to: '/', key: 'nav.rooms', match: (path: string) => path === '/' || /^\/rooms\//.test(path) },
  { to: '/recordings', key: 'nav.recordings', match: (path: string) => path.startsWith('/recordings') },
  { to: '/admin', key: 'nav.admin', match: (path: string) => path.startsWith('/admin'), admin: true }
]

export function Banner({ branding }: { branding: Branding | null }): ReactElement | null {
  if (!branding?.maintenanceBanner) return null
  return (
    <Alert severity="warning" square sx={{ borderRadius: 0 }} data-testid="maintenance-banner">
      {branding.maintenanceBanner}
    </Alert>
  )
}

function Shell(): ReactElement {
  const t = useT()
  const me = useMe()
  const { pathname } = useLocation()
  const items = NAV.filter(item => !item.admin || me.data?.isAdmin)
  const current = items.findIndex(item => item.match(pathname))
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <PlatformBar />
      <Banner branding={me.data?.branding ?? null} />
      <Box component="nav" sx={{ borderBottom: 1, borderColor: 'divider', px: 3 }}>
        <Tabs value={current === -1 ? false : current} aria-label={t('app.name')}>
          {items.map(item => (
            <Tab key={item.to} label={t(item.key)} component={RouterLink} to={item.to} />
          ))}
        </Tabs>
      </Box>
      <Box component="main" sx={{ flex: 1, overflow: 'auto', p: { xs: 2, md: 4 } }}>
        {me.isPending ? (
          <CircularProgress aria-label={t('app.loading')} />
        ) : me.isError ? (
          <Alert severity="error">{t('app.error')}</Alert>
        ) : (
          <Outlet />
        )}
      </Box>
      <Footer branding={me.data?.branding ?? null} />
    </Box>
  )
}

export function Footer({ branding }: { branding: Branding | null }): ReactElement | null {
  const links = [
    ['Help', branding?.helpUrl],
    ['Terms', branding?.termsUrl],
    ['Privacy', branding?.privacyUrl]
  ].filter((link): link is [string, string] => Boolean(link[1]))
  if (links.length === 0) return null
  return (
    <Box component="footer" sx={{ display: 'flex', gap: 2, justifyContent: 'center', p: 1 }}>
      {links.map(([label, href]) => (
        <Typography key={label} component="a" href={href} target="_blank" rel="noreferrer" variant="caption">
          {label}
        </Typography>
      ))}
    </Box>
  )
}
