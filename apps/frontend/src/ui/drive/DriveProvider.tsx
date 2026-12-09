import type { Sdk } from '@linagora/twake-sdk'
import {
  createContext,
  use,
  useMemo,
  type ReactElement,
  type ReactNode
} from 'react'

import type { Drive } from '@/application/drive'
import { useSession } from '@/ui/session/SessionProvider'

/** Opens Twake Drive on the user's Workplace. */
export type ConnectDrive = (sdk: Sdk) => Drive

const DriveContext = createContext<ConnectDrive | null>(null)

export function DriveProvider({
  connect,
  children
}: {
  connect: ConnectDrive | null
  children: ReactNode
}): ReactElement {
  return <DriveContext value={connect}>{children}</DriveContext>
}

/** Drive on the user's Workplace; null off the Workplace */
export function useDrive(): Drive | null {
  const connect = use(DriveContext)
  const { sdk } = useSession()
  return useMemo(() => (connect && sdk ? connect(sdk) : null), [connect, sdk])
}
