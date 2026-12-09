import { useState, type ReactElement } from 'react'
import { BrowserRouter } from 'react-router'

import { AppProviders, type AppProvidersProps } from '@/app/AppProviders'
import { makeQueryClient } from '@/app/queryClient'
import { AppRoutes } from '@/app/routes'

export type AppProps = Omit<AppProvidersProps, 'queryClient' | 'children'>

export function App(props: AppProps): ReactElement {
  const [queryClient] = useState(makeQueryClient)
  return (
    <AppProviders {...props} queryClient={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProviders>
  )
}
