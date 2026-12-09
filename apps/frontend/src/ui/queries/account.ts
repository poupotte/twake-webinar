import { useQuery, type UseQueryResult } from '@tanstack/react-query'

import type { Me } from '@/application/account'
import type { Person } from '@/domain/room'
import { useWebinarApi } from '@/ui/api/WebinarApiProvider'
import { keys } from '@/ui/queries/keys'
import { useSession } from '@/ui/session/SessionProvider'

/** The signed-in person and their settings; never fetched for a guest */
export function useMe(): UseQueryResult<Me> {
  const api = useWebinarApi()
  const { user } = useSession()
  return useQuery({
    queryKey: keys.me(),
    queryFn: () => api.me(),
    enabled: user !== null,
    staleTime: 60_000
  })
}

export function usePeople(
  query: string,
  enabled: boolean
): UseQueryResult<Person[]> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.people(query),
    queryFn: () => api.searchPeople(query),
    enabled
  })
}
