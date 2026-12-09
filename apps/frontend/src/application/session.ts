/** The person signed in on the SSO */
export interface User {
  name: string | null
  email: string | null
  /** The address of the person's Twake Workplace, like `alice.twake.app` */
  workplaceFqdn: string | null
  /** OIDC id token, exchanged on the Workplace for a token of its own */
  idToken: string | null
}

export interface SessionService {
  /**
   * Signs in again from the SSO session, or finishes the sign-in the browser
   * comes back from. Null when the browser is leaving for the SSO, or on a
   * public page without an SSO session.
   */
  start: () => Promise<User | null>
  /** Sends the browser to the SSO */
  signIn: () => Promise<void>
  signOut: () => Promise<void>
}

// The pages anyone with a room link opens: they never send to the SSO.
export const isPublicPath = (path: string): boolean =>
  /^\/rooms\/[a-z0-9-]+\/(join|public_recordings)\/?$/.test(path)
