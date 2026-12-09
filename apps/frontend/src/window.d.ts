// The settings /.env.js puts on the page, written at container start
interface Window {
  SSO_BASE_URL?: string
  SSO_CLIENT_ID?: string
  SSO_SCOPE?: string
  SSO_REDIRECT_URI?: string
  SSO_POST_LOGOUT_REDIRECT?: string
  SENTRY_DSN?: string
  SENTRY_ENVIRONMENT?: string
  SENTRY_FEEDBACK_ENABLED?: string
}
