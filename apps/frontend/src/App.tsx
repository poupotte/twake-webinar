import { SdkProvider, TwakeBar } from '@linagora/twake-bar'
import {
  AlertProvider,
  Alert,
  Button,
  TwakeMuiThemeProvider,
  useColorScheme
} from '@linagora/twake-mui'
import { createSdk, type Sdk } from '@linagora/twake-sdk'
import {
  QueryClient,
  QueryClientProvider,
  useQuery
} from '@tanstack/react-query'
import type { Me } from '@twake-bbb/api-contract'
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactElement,
  type ReactNode
} from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { I18n, useI18n as useTwakeI18n } from 'twake-i18n'

import de from '@/locales/de.json'
import en from '@/locales/en.json'
import es from '@/locales/es.json'
import fr from '@/locales/fr.json'
import it from '@/locales/it.json'
import ru from '@/locales/ru.json'
import vi from '@/locales/vi.json'
import { AdminPage } from '@/pages/Admin'
import { JoinPage } from '@/pages/Join'
import { NotFoundPage } from '@/pages/NotFound'
import { PublicRecordingsPage } from '@/pages/PublicRecordings'
import { RecordingsPage } from '@/pages/Recordings'
import { RoomsPage } from '@/pages/Rooms'
import { api, signIn, signOut, type SessionUser } from '@/session'
import { Shell } from '@/ui/Shell'

const DICTIONARIES = { en, fr, de, es, it, ru, vi } as const
type Lang = keyof typeof DICTIONARIES
const isLang = (value: string): value is Lang => value in DICTIONARIES

export function useT(): (
  key: string,
  options?: Record<string, unknown>
) => string {
  return useTwakeI18n().t
}

export function useLang(): string {
  return useTwakeI18n().lang
}

/** Sets the title of the tab for the view: `<view> - Twake Webinar`. */
export function useDocumentTitle(view: string | null): void {
  const t = useT()
  useEffect(() => {
    const app = `Twake ${t('app.name')}`
    document.title = view ? `${view} - ${app}` : app
  }, [view, t])
}

const SessionContext = createContext<SessionUser | null>(null)
export const useSessionUser = () => useContext(SessionContext)

/** The client of the user's Twake Workplace: the bar, the intents of Drive */
const WorkplaceContext = createContext<Sdk | null>(null)
export const useWorkplaceSdk = () => useContext(WorkplaceContext)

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
    if (base && isLang(base)) return base
  }
  return 'en'
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } }
})

export function App({ user }: { user: SessionUser | null }): ReactElement {
  const sdk = useMemo(
    () =>
      user?.workplaceFqdn && user.idToken
        ? createSdk({
            platformURL: `https://${user.workplaceFqdn}`,
            idToken: user.idToken
          })
        : null,
    [user]
  )
  return (
    <SessionContext.Provider value={user}>
      <WorkplaceContext.Provider value={sdk}>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <Localized />
          </BrowserRouter>
        </QueryClientProvider>
      </WorkplaceContext.Provider>
    </SessionContext.Provider>
  )
}

/** Language and theme follow the common settings, once they are known. */
function Localized(): ReactElement {
  const me = useMe()
  const lang = pickLang(me.data?.language)
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  return (
    <Themed dark={me.data?.theme === 'dark'}>
      <I18n
        lang={lang}
        defaultLang="en"
        dictRequire={(code: string) => DICTIONARIES[isLang(code) ? code : 'en']}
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

function Themed({
  dark,
  children
}: {
  dark?: boolean
  children: ReactNode
}): ReactElement {
  return (
    <TwakeMuiThemeProvider>
      <ColorScheme mode={dark ? 'dark' : 'light'} />
      {children}
    </TwakeMuiThemeProvider>
  )
}

/** Follows the theme of the person's settings. */
function ColorScheme({ mode }: { mode: 'light' | 'dark' }): null {
  const { setMode } = useColorScheme()
  useEffect(() => {
    setMode(mode)
  }, [mode, setMode])
  return null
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
        <Route path="/" element={<RoomsPage scope="mine" />} />
        <Route path="/shared" element={<RoomsPage scope="shared" />} />
        <Route path="/rooms/:friendlyId" element={<RoomsPage scope="mine" />} />
        <Route
          path="/shared/:friendlyId"
          element={<RoomsPage scope="shared" />}
        />
        <Route path="/recordings" element={<RecordingsPage />} />
        <Route path="/admin/*" element={<AdminPage />} />
        <Route path="/auth/callback" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export function PlatformBar(): ReactElement {
  const t = useT()
  const user = useSessionUser()
  const sdk = useWorkplaceSdk()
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
      slots={
        user
          ? {}
          : {
              right: (
                <Button onClick={() => void signIn()}>{t('app.signIn')}</Button>
              )
            }
      }
    />
  )
  return (
    // TwakeBar draws its own <header>: a wrapper only
    <div id="twake-bar" className="u-flex-shrink-0">
      {sdk ? <SdkProvider client={sdk}>{bar}</SdkProvider> : bar}
    </div>
  )
}

export function Banner({
  message
}: {
  message: string | null | undefined
}): ReactElement | null {
  if (!message) return null
  return (
    <Alert
      severity="warning"
      square
      className="u-flex-shrink-0"
      data-testid="maintenance-banner"
    >
      {message}
    </Alert>
  )
}
