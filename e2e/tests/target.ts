/**
 * Where the suite runs. With E2E_DOMAIN, e.g. example.com, a Twake Workplace
 * where the app is deployed (e2e/run.sh). Without it, the stack of
 * e2e/stack.sh, where stand-ins play the SSO and BBB.
 */
export const DOMAIN = process.env.E2E_DOMAIN ?? ''
export const ON_WORKPLACE = DOMAIN !== ''

export const APP_URL =
  process.env.BASE_URL ??
  (ON_WORKPLACE ? `https://webinar.${DOMAIN}` : 'http://localhost:3400')
export const AUTH =
  process.env.AUTH_URL ??
  (ON_WORKPLACE ? `https://auth.${DOMAIN}` : 'https://oidc:8444')
export const BBB_SERVER =
  process.env.BBB_SERVER_URL ??
  (ON_WORKPLACE ? `https://bbb-server.${DOMAIN}` : 'http://bbb:8445')

/** The domain of the people's email addresses */
export const MAIL_DOMAIN = ON_WORKPLACE ? DOMAIN : 'e2e.test'

/** Matches the text as it is, in a regular expression */
export const literally = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
