import { useAlert } from '@linagora/twake-mui'

import { useT } from '@/ui/i18n/useI18n'

export const joinLink = (friendlyId: string): string =>
  `${window.location.origin}/rooms/${friendlyId}/join`

/** Copies the join link of a room and says so. */
export function useCopyLink(): (friendlyId: string) => void {
  const t = useT()
  const { showAlert } = useAlert()
  return friendlyId => {
    void navigator.clipboard.writeText(joinLink(friendlyId))
    showAlert({ message: t('rooms.copied'), severity: 'success' })
  }
}
