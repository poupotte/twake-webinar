import { useAlert } from '@linagora/twake-mui'

import { ApiError } from '@/application/api'
import { useT } from '@/ui/i18n/useI18n'
import { useStartMeeting } from '@/ui/queries/rooms'

/** Starts the meeting of a room, or joins it, and says when it cannot. */
export function useStartRoom(): {
  start: (friendlyId: string) => void
  pending: boolean
} {
  const t = useT()
  const mutation = useStartMeeting()
  const { showAlert } = useAlert()
  return {
    pending: mutation.isPending,
    start: friendlyId => {
      mutation.mutate(friendlyId, {
        onError: error => {
          const blocked =
            error instanceof ApiError && error.code === 'organization_blocked'
          showAlert({
            message: blocked ? t('room.blocked') : t('app.error'),
            severity: 'error'
          })
        }
      })
    }
  }
}
