import { render, type RenderResult } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'

import { AppProviders } from '@/app/AppProviders'
import { makeQueryClient } from '@/app/queryClient'
import { AppRoutes } from '@/app/routes'
import type { WebinarApi } from '@/application/api'
import type { Reporting } from '@/application/reporting'
import type { SessionService, User } from '@/application/session'
import { fakeSession, fakeUser } from '@/testing/fakeSession'
import { fakeWebinarApi } from '@/testing/fakeWebinarApi'
import type { ConnectDrive } from '@/ui/drive/DriveProvider'

interface Options {
  /** Null for a guest, who opens a public page without an SSO session */
  user?: User | null
  session?: SessionService
  api?: WebinarApi
  connectDrive?: ConnectDrive | null
  reporting?: Reporting
  /** The address the router starts on */
  path?: string
}

/** Renders `ui` with the providers of the app, around fakes of its services */
export function renderWithProviders(
  ui: ReactElement,
  {
    user = fakeUser(),
    session = fakeSession(),
    api = fakeWebinarApi(),
    connectDrive = null,
    reporting,
    path = '/'
  }: Options = {}
): RenderResult {
  return render(
    <AppProviders
      session={session}
      user={user}
      api={api}
      connectDrive={connectDrive}
      {...(reporting && { reporting })}
      queryClient={makeQueryClient()}
    >
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </AppProviders>
  )
}

/** Renders the screen of the app at `path` */
export function renderRoute(
  path: string,
  options: Omit<Options, 'path'> = {}
): RenderResult {
  return renderWithProviders(<AppRoutes />, { ...options, path })
}
