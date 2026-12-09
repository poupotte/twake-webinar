import { Alert } from '@linagora/twake-mui'
import type { ReactElement } from 'react'

/** The maintenance banner of the organization, under the bar */
export function Banner({
  message
}: {
  message: string | null | undefined
}): ReactElement | null {
  if (!message) return null
  return (
    <Alert
      severity="warning"
      square
      className="u-flex-shrink-0"
      data-testid="maintenance-banner"
    >
      {message}
    </Alert>
  )
}
