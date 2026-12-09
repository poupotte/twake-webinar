import { createContext, use, type ReactElement, type ReactNode } from 'react'

import type { WebinarApi } from '@/application/api'

const WebinarApiContext = createContext<WebinarApi | null>(null)

/** The backend, as the composition root gave it */
export function useWebinarApi(): WebinarApi {
  const api = use(WebinarApiContext)
  if (!api) {
    throw new Error('useWebinarApi must be used inside WebinarApiProvider')
  }
  return api
}

export function WebinarApiProvider({
  api,
  children
}: {
  api: WebinarApi
  children: ReactNode
}): ReactElement {
  return <WebinarApiContext value={api}>{children}</WebinarApiContext>
}
