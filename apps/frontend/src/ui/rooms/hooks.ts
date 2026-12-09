import { useAlert } from '@linagora/twake-mui'
import { useMutation, useQuery } from '@tanstack/react-query'
import type { JoinOutcome, RoomDetails } from '@twake-bbb/api-contract'

import { useT } from '@/App'
import { api } from '@/session'

export const joinLink = (friendlyId: string) =>
  `${window.location.origin}/rooms/${friendlyId}/join`

export function formatDate(value: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value))
}

export function useStartMeeting() {
  return useMutation({
    mutationFn: (friendlyId: string) =>
      api<JoinOutcome>(`/api/rooms/${friendlyId}/start`, { method: 'POST' }),
    onSuccess: outcome => {
      // The meeting opens on the BBB screen, in the same tab.
      if (outcome.status === 'joined') window.location.assign(outcome.url)
    }
  })
}

/** Copies the join link of a room and says so. */
export function useCopyLink(): (friendlyId: string) => void {
  const t = useT()
  const { showAlert } = useAlert()
  return friendlyId => {
    void navigator.clipboard.writeText(joinLink(friendlyId))
    showAlert({ message: t('rooms.copied'), severity: 'success' })
  }
}

export function useRoom(friendlyId: string | undefined) {
  return useQuery({
    queryKey: ['room', friendlyId],
    queryFn: () => api<RoomDetails>(`/api/rooms/${friendlyId ?? ''}`),
    enabled: friendlyId !== undefined,
    refetchInterval: 10_000
  })
}
