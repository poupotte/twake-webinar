import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'

import type { JoinOutcome, JoinRequest, PublicRoom } from '@/application/rooms'
import type { Room, RoomDetails, RoomSettingName } from '@/domain/room'
import { useWebinarApi } from '@/ui/api/WebinarApiProvider'
import { keys } from '@/ui/queries/keys'

export function useRooms(): UseQueryResult<Room[]> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.rooms(),
    queryFn: () => api.rooms(),
    refetchInterval: 15_000
  })
}

export function useRoom(
  friendlyId: string | undefined
): UseQueryResult<RoomDetails> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.room(friendlyId),
    queryFn: friendlyId === undefined ? skipToken : () => api.room(friendlyId),
    refetchInterval: 10_000
  })
}

/**
 * The presentation's file. Its upload date is in the key, so that a file
 * replaced by someone else is read again.
 */
export function usePresentationFile(
  friendlyId: string,
  uploadedAt: string,
  enabled: boolean
): UseQueryResult<Blob> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.presentation(friendlyId, uploadedAt),
    queryFn: () => api.downloadPresentation(friendlyId),
    enabled,
    staleTime: Infinity
  })
}

export function usePublicRoom(friendlyId: string): UseQueryResult<PublicRoom> {
  const api = useWebinarApi()
  return useQuery({
    queryKey: keys.publicRoom(friendlyId),
    queryFn: () => api.publicRoom(friendlyId)
  })
}

/** Starts the meeting of a room, or joins it, and opens it on BBB */
export function useStartMeeting(): UseMutationResult<
  JoinOutcome,
  Error,
  string
> {
  const api = useWebinarApi()
  return useMutation({
    mutationFn: (friendlyId: string) => api.startMeeting(friendlyId),
    onSuccess: outcome => {
      // The meeting opens on the BBB screen, in the same tab.
      if (outcome.status === 'joined') window.location.assign(outcome.url)
    }
  })
}

export function useJoinMeeting(
  friendlyId: string,
  onOutcome: (outcome: JoinOutcome) => void
): UseMutationResult<JoinOutcome, Error, JoinRequest> {
  const api = useWebinarApi()
  return useMutation({
    mutationFn: (request: JoinRequest) => api.joinMeeting(friendlyId, request),
    onSuccess: onOutcome
  })
}

export function useCreateRoom(
  onCreated: (room: Room) => void
): UseMutationResult<Room, Error, string> {
  const api = useWebinarApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => api.createRoom(name),
    onSuccess: room => {
      void client.invalidateQueries({ queryKey: keys.rooms() })
      onCreated(room)
    }
  })
}

export function useRenameRoom(
  friendlyId: string,
  onRenamed: () => void
): UseMutationResult<void, Error, string> {
  const api = useWebinarApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => api.renameRoom(friendlyId, name),
    onSuccess: onRenamed,
    onSettled: () =>
      client
        .invalidateQueries({ queryKey: keys.roomDetails() })
        .then(() => client.invalidateQueries({ queryKey: keys.rooms() }))
  })
}

/** Deletes a room, and refreshes the lists it was in */
export function useDeleteRoom(
  onDeleted: () => void = () => undefined
): UseMutationResult<void, Error, string> {
  const api = useWebinarApi()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (friendlyId: string) => api.deleteRoom(friendlyId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.rooms() })
      void client.invalidateQueries({ queryKey: keys.admin() })
      onDeleted()
    }
  })
}

/** A change of the room's details, after which the room is read again */
function useRoomChange<T>(
  friendlyId: string,
  change: (value: T) => Promise<void>,
  onSuccess: () => void = () => undefined
): UseMutationResult<void, Error, T> {
  const client = useQueryClient()
  return useMutation({
    mutationFn: change,
    onSuccess,
    onSettled: () =>
      client.invalidateQueries({ queryKey: keys.room(friendlyId) })
  })
}

/**
 * Changes a setting of the room, shown at once: the room is read again once
 * the last change in a row is saved, so that a switch never goes back and
 * forth while the others are still saving.
 */
export function useChangeSetting(
  friendlyId: string
): UseMutationResult<void, Error, { name: RoomSettingName; value: string }> {
  const api = useWebinarApi()
  const client = useQueryClient()
  const queryKey = keys.room(friendlyId)
  const mutationKey = [...queryKey, 'setting']
  return useMutation({
    mutationKey,
    mutationFn: ({ name, value }) => api.changeSetting(friendlyId, name, value),
    onMutate: async ({ name, value }) => {
      await client.cancelQueries({ queryKey })
      client.setQueryData<RoomDetails>(
        queryKey,
        room =>
          room && { ...room, settings: { ...room.settings, [name]: value } }
      )
    },
    onSettled: () =>
      client.isMutating({ mutationKey }) === 1
        ? client.invalidateQueries({ queryKey })
        : undefined
  })
}

export function useGenerateAccessCode(
  friendlyId: string
): UseMutationResult<void, Error, RoomSettingName> {
  const api = useWebinarApi()
  return useRoomChange(friendlyId, name =>
    api.generateAccessCode(friendlyId, name)
  )
}

export function useUploadPresentation(
  friendlyId: string
): UseMutationResult<void, Error, File> {
  const api = useWebinarApi()
  return useRoomChange(friendlyId, file =>
    api.uploadPresentation(friendlyId, file)
  )
}

export function useRemovePresentation(
  friendlyId: string
): UseMutationResult<void, Error, void> {
  const api = useWebinarApi()
  return useRoomChange(friendlyId, () => api.removePresentation(friendlyId))
}

export function useShareRoom(
  friendlyId: string,
  onShared: () => void
): UseMutationResult<void, Error, string[]> {
  const api = useWebinarApi()
  return useRoomChange(
    friendlyId,
    emails => api.shareRoom(friendlyId, emails),
    onShared
  )
}

export function useUnshareRoom(
  friendlyId: string
): UseMutationResult<void, Error, string> {
  const api = useWebinarApi()
  return useRoomChange(friendlyId, userId =>
    api.unshareRoom(friendlyId, userId)
  )
}

export function useRemoveInvite(
  friendlyId: string
): UseMutationResult<void, Error, string> {
  const api = useWebinarApi()
  return useRoomChange(friendlyId, email => api.removeInvite(friendlyId, email))
}
