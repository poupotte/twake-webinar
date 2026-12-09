/** The domain of the Workplace the suite runs against, e.g. example.com */
// Checked before the run by globalSetup.ts
export const DOMAIN = process.env.E2E_DOMAIN ?? ''

export const APP_URL = process.env.BASE_URL ?? `https://bbb.${DOMAIN}`
export const AUTH = process.env.AUTH_URL ?? `https://auth.${DOMAIN}`
export const BBB_SERVER =
  process.env.BBB_SERVER_URL ?? `https://bbb-server.${DOMAIN}`

/** Matches the text as it is, in a regular expression */
export const literally = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
