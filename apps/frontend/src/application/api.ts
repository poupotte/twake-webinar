import type { AccountApi } from '@/application/account'
import type { AdminApi } from '@/application/admin'
import type { RecordingsApi } from '@/application/recordings'
import type { RoomsApi } from '@/application/rooms'

/** The backend of the app */
export type WebinarApi = AccountApi & RoomsApi & RecordingsApi & AdminApi

/** The backend refused the request: its status, and the `error` it gave */
export class ApiError extends Error {
  readonly status: number
  readonly code: string | null

  constructor(status: number, code: string | null) {
    super(`API answered ${String(status)}${code ? ` ${code}` : ''}`)
    this.status = status
    this.code = code
  }
}
