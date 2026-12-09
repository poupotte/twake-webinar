import '@linagora/twake-css/dist/utils.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { httpWebinarApi } from '@/adapters/http/httpWebinarApi'
import {
  isSignInFrame,
  oidcSession,
  sendSignedIn
} from '@/adapters/oidc/oidcSession'
import { twakeDrive } from '@/adapters/platform/twakeDrive'
import {
  readSentryConfig,
  startSentry
} from '@/adapters/sentry/sentryReporting'
import { App } from '@/app/App'
import { isPublicPath } from '@/application/session'

const container = document.getElementById('root')
if (!container) throw new Error('#root not found')

const origin = window.location.origin
// Must come first: the hidden frame of a silent sign-in needs it too.
const session = oidcSession(window, origin)

// The hidden frame of a silent sign-in hands the answer to its page and stops.
if (!isSignInFrame()) {
  const reporting = startSentry(readSentryConfig(window), __APP_VERSION__)
  const user = await session.start()
  // Without a user, a private page is already leaving for the SSO: rendering
  // it would start a second sign-in over the first.
  if (user || isPublicPath(window.location.pathname))
    createRoot(container, {
      onUncaughtError: (error, { componentStack }) => {
        console.error(error, componentStack)
        reporting.reportCrash(error, componentStack ?? null)
      }
    }).render(
      <StrictMode>
        <App
          session={session}
          user={user}
          api={httpWebinarApi(
            origin,
            sendSignedIn,
            reporting.reportApiMismatch
          )}
          connectDrive={twakeDrive}
          reporting={reporting}
        />
      </StrictMode>
    )
}
