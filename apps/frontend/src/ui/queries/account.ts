import {
  useQuery,
  useQueryClient,
  type UseQueryResult
} from '@tanstack/react-query'
import { useCallback } from 'react'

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

/**
 * Searches the people of the organization and the common contacts, for a field
 * that asks for them as the user types
 */
export function useSearchPeople(): (query: string) => Promise<Person[]> {
  const api = useWebinarApi()
  const client = useQueryClient()
  return useCallback(
    (query: string) =>
      client.query({
        queryKey: keys.people(query),
        queryFn: () => api.searchPeople(query)
      }),
    [api, client]
  )
}
