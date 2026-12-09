import {
  configureAuth,
  fetchSignedIn,
  getPendingReturnTo,
  logOut,
  readAuthConfig,
  resumeSession,
  signInSilently,
  startLogin
} from '@linagora/twake-oidc'

declare global {
  interface Window {
    SSO_BASE_URL?: string
    SSO_CLIENT_ID?: string
    SSO_SCOPE?: string
    SSO_REDIRECT_URI?: string
    SSO_POST_LOGOUT_REDIRECT?: string
  }
}

export interface SessionUser {
  name: string | null
  email: string | null
  workplaceFqdn: string | null
  idToken: string | null
}

// The pages anyone with a room link opens: they never send to the SSO.
export const isPublicPath = (path: string) =>
  /^\/rooms\/[a-z0-9-]+\/(join|public_recordings)\/?$/.test(path)

/** Must run first: the hidden frame of a silent sign-in needs it too. */
export function configureSession(): void {
  configureAuth(readAuthConfig(window, window.location.origin))
}

export async function startSession(): Promise<SessionUser | null> {
  const onRedirectUri =
    window.location.pathname ===
    new URL(window.SSO_REDIRECT_URI ?? '/auth/callback', window.location.origin)
      .pathname
  const publicPage = isPublicPath(window.location.pathname) && !onRedirectUri
  const login = publicPage
    ? await signInSilently().catch(() => null)
    : await resumeOrRetry(onRedirectUri)
  if (!login) return null
  const { userinfo, tokenSet } = login
  const fqdn = (userinfo as { workplaceFqdn?: unknown }).workplaceFqdn
  return {
    name: typeof userinfo.name === 'string' ? userinfo.name : null,
    email: typeof userinfo.email === 'string' ? userinfo.email : null,
    workplaceFqdn: typeof fqdn === 'string' && fqdn ? fqdn : null,
    idToken: tokenSet.id_token ?? null
  }
}

const RETRIED = 'twake-bbb:sign-in-retried'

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

export const signIn = () => startLogin()
export const signOut = () => logOut()

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string) {
    super(`${String(status)} ${code}`)
    this.status = status
    this.code = code
  }
}

function withJsonType(init: HeadersInit | undefined): Headers {
  const headers = new Headers(init)
  headers.set('content-type', 'application/json')
  return headers
}

/** Calls the backend, with the token when signed in. */
export async function api<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {}
): Promise<T> {
  const { json, ...rest } = init
  const request = new Request(new URL(path, window.location.origin), {
    ...rest,
    ...(json === undefined
      ? {}
      : {
          body: JSON.stringify(json),
          headers: withJsonType(rest.headers)
        })
  })
  const response = await fetchSignedIn(request)
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: string
    } | null
    throw new ApiError(response.status, body?.error ?? 'error')
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
