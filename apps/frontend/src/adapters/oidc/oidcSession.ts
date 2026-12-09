import {
  configureAuth,
  fetchSignedIn,
  getPendingReturnTo,
  logOut,
  readAuthConfig,
  relayCallback,
  resumeSession,
  signInSilently,
  startLogin,
  type SignInResult,
  type SsoSettings
} from '@linagora/twake-oidc'

import {
  isPublicPath,
  type SessionService,
  type User
} from '@/application/session'

const RETRIED = 'twake-webinar:sign-in-retried'

/** The signed-in user, from the SSO's answer */
function userOf({ userinfo, tokenSet }: SignInResult): User {
  const { workplaceFqdn } = userinfo
  return {
    name: typeof userinfo.name === 'string' ? userinfo.name : null,
    email: typeof userinfo.email === 'string' ? userinfo.email : null,
    workplaceFqdn:
      typeof workplaceFqdn === 'string' && workplaceFqdn ? workplaceFqdn : null,
    idToken: tokenSet.id_token ?? null
  }
}

/**
 * LemonLDAP keeps the request of a refused silent sign-in and, once the user
 * signs in, answers it instead of the next one: its state is not ours. The
 * user is signed in on the SSO by then, so one more round trip ends it, back
 * on the page the first one came from.
 */
async function resumeOrRetry(onRedirectUri: boolean) {
  const returnTo = onRedirectUri ? getPendingReturnTo() : null
  try {
    const login = await resumeSession()
    const retried = sessionStorage.getItem(RETRIED)
    if (login && retried) {
      sessionStorage.removeItem(RETRIED)
      if (retried.startsWith('/') && !retried.startsWith('//')) {
        window.history.replaceState(null, '', retried)
      }
    }
    return login
  } catch (error) {
    if (!onRedirectUri || sessionStorage.getItem(RETRIED)) throw error
    sessionStorage.setItem(RETRIED, returnTo ?? '/')
    await startLogin()
    return null
  }
}

/**
 * The session on the SSO, through twake-oidc. Configures it at once: the
 * hidden frame of a silent sign-in needs it too.
 */
export function oidcSession(
  settings: SsoSettings,
  origin: string
): SessionService {
  configureAuth(readAuthConfig(settings, origin))
  const redirectPath = new URL(
    settings.SSO_REDIRECT_URI ?? '/auth/callback',
    origin
  ).pathname

  return {
    async start() {
      const { pathname } = window.location
      const onRedirectUri = pathname === redirectPath
      // A public page signs in only when an SSO session exists already
      const login =
        isPublicPath(pathname) && !onRedirectUri
          ? await signInSilently().catch(() => null)
          : await resumeOrRetry(onRedirectUri)
      return login ? userOf(login) : null
    },
    signIn: () => startLogin(),
    signOut: () => logOut()
  }
}

/** The hidden frame of a silent sign-in hands the answer to its page. */
export const isSignInFrame = (): boolean => relayCallback()

/** fetch with the token of the session, when signed in */
export const sendSignedIn = (request: Request): Promise<Response> =>
  fetchSignedIn(request)
