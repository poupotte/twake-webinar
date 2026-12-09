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
import { App } from '@/app/App'
import { isPublicPath } from '@/application/session'

const container = document.getElementById('root')
if (!container) throw new Error('#root not found')

const origin = window.location.origin
// Must come first: the hidden frame of a silent sign-in needs it too.
const session = oidcSession(window, origin)

// The hidden frame of a silent sign-in hands the answer to its page and stops.
if (!isSignInFrame()) {
  const user = await session.start()
  // Without a user, a private page is already leaving for the SSO: rendering
  // it would start a second sign-in over the first.
  if (user || isPublicPath(window.location.pathname))
    createRoot(container).render(
      <StrictMode>
        <App
          session={session}
          user={user}
          api={httpWebinarApi(origin, sendSignedIn)}
          connectDrive={twakeDrive}
        />
      </StrictMode>
    )
}
