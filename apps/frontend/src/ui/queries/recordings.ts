import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'

import type { RecordingChanges } from '@/application/recordings'
import type { Recording } from '@/domain/recording'
import { useWebinarApi } from '@/ui/api/WebinarApiProvider'
import { keys } from '@/ui/queries/keys'

export function useMyRecordings(query: string): UseQueryResult<Recording[]> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.myRecordings(query),
    queryFn: () => api.myRecordings(query)
  })
}

export function useRoomRecordings(
  friendlyId: string
): UseQueryResult<Recording[]> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.roomRecordings(friendlyId),
    queryFn: () => api.roomRecordings(friendlyId)
  })
}

export function usePublicRecordings(
  friendlyId: string
): UseQueryResult<Recording[]> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.publicRecordings(friendlyId),
    queryFn: () => api.publicRecordings(friendlyId)
  })
}

/** A change of recordings, after which every list of them is read again */
function useRecordingsChange<T>(
  change: (value: T) => Promise<void>,
  onSuccess: () => void = () => undefined
): UseMutationResult<void, Error, T> {
  const client = useQueryClient()
  return useMutation({
    mutationFn: change,
    onSuccess,
    onSettled: () => client.invalidateQueries({ queryKey: keys.recordings() })
  })
}

export function useResyncRecordings(
  friendlyId: string
): UseMutationResult<void, Error, void> {
  const api = useWebinarApi()
  return useRecordingsChange(() => api.resyncRecordings(friendlyId))
}

export function useChangeRecording(
  recordId: string,
  onChanged: () => void
): UseMutationResult<void, Error, RecordingChanges> {
  const api = useWebinarApi()
  return useRecordingsChange(
    changes => api.changeRecording(recordId, changes),
    onChanged
  )
}

export function useDeleteRecording(
  recordId: string
): UseMutationResult<void, Error, void> {
  const api = useWebinarApi()
  return useRecordingsChange(() => api.deleteRecording(recordId))
}
