import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'

import type { OrganizationSettings } from '@/application/admin'
import type { Recording } from '@/domain/recording'
import type {
  ConfigurationValue,
  Room,
  RoomConfiguration,
  RoomSettingName
} from '@/domain/room'
import { useWebinarApi } from '@/ui/api/WebinarApiProvider'
import { keys } from '@/ui/queries/keys'

export function useAdminRooms(query: string): UseQueryResult<Room[]> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.adminRooms(query),
    queryFn: () => api.adminRooms(query)
  })
}

export function useAdminDeleteRoom(): UseMutationResult<void, Error, string> {
  const api = useWebinarApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (friendlyId: string) => api.deleteRoom(friendlyId),
    onSettled: () => client.invalidateQueries({ queryKey: keys.admin() })
  })
}

export function useAdminRecordings(query: string): UseQueryResult<Recording[]> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.adminRecordings(query),
    queryFn: () => api.adminRecordings(query)
  })
}

export function useOrganizationSettings(): UseQueryResult<OrganizationSettings> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.organizationSettings(),
    queryFn: () => api.organizationSettings()
  })
}

/** Saves the settings; every view reads again, since they all follow them */
export function useSaveOrganizationSettings(
  onSaved: () => void
): UseMutationResult<void, Error, OrganizationSettings> {
  const api = useWebinarApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (settings: OrganizationSettings) =>
      api.saveOrganizationSettings(settings),
    onSuccess: () => {
      onSaved()
      void client.invalidateQueries()
    }
  })
}

export function useRoomConfiguration(): UseQueryResult<RoomConfiguration> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.roomConfiguration(),
    queryFn: () => api.roomConfiguration()
  })
}

export function useConfigureRoomSetting(): UseMutationResult<
  void,
  Error,
  { name: RoomSettingName; value: ConfigurationValue }
> {
  const api = useWebinarApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ name, value }) => api.configureRoomSetting(name, value),
    onSettled: () => client.invalidateQueries()
  })
}
