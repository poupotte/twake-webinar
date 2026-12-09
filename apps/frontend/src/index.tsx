import '@linagora/twake-css/dist/utils.css'

import { relayCallback } from '@linagora/twake-oidc'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from '@/App'
import { configureSession, isPublicPath, startSession } from '@/session'

const container = document.getElementById('root')
if (!container) throw new Error('#root not found')

configureSession()

// The hidden frame of a silent sign-in hands the answer to its page and stops.
if (!relayCallback()) {
  const user = await startSession()
  // Without a user, a private page is already leaving for the SSO: rendering
  // it would start a second sign-in over the first.
  if (user || isPublicPath(window.location.pathname))
    createRoot(container).render(
      <StrictMode>
        <App user={user} />
      </StrictMode>
    )
}
