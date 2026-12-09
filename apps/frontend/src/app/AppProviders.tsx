import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import type { ReactElement, ReactNode } from 'react'

import type { WebinarApi } from '@/application/api'
import { noReporting, type Reporting } from '@/application/reporting'
import type { SessionService, User } from '@/application/session'
import { WebinarApiProvider } from '@/ui/api/WebinarApiProvider'
import { DriveProvider, type ConnectDrive } from '@/ui/drive/DriveProvider'
import { ReportingProvider } from '@/ui/reporting/ReportingProvider'
import { SessionProvider } from '@/ui/session/SessionProvider'
import { FollowSettings } from '@/ui/settings/FollowSettings'

export interface AppProvidersProps {
  session: SessionService
  /** Null on a public page opened without an SSO session */
  user: User | null
  api: WebinarApi
  /** Null when the app does not reach Drive */
  connectDrive?: ConnectDrive | null
  /** Sentry, or nothing without its DSN */
  reporting?: Reporting
  queryClient: QueryClient
  children: ReactNode
}

/** The services the screens reach through their hooks, the theme and i18n */
export function AppProviders({
  session,
  user,
  api,
  connectDrive = null,
  reporting = noReporting,
  queryClient,
  children
}: AppProvidersProps): ReactElement {
  return (
    <ReportingProvider reporting={reporting}>
      <SessionProvider service={session} user={user}>
        <WebinarApiProvider api={api}>
          <DriveProvider connect={connectDrive}>
            <QueryClientProvider client={queryClient}>
              <FollowSettings>{children}</FollowSettings>
            </QueryClientProvider>
          </DriveProvider>
        </WebinarApiProvider>
      </SessionProvider>
    </ReportingProvider>
  )
}
