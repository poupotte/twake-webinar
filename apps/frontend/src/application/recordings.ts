import type { Recording, Visibility } from '@/domain/recording'

/** The mp4 of a recording, as BBB serves it, for Drive to download */
export interface RecordingFile {
  url: string
  size: number
}

export interface RecordingChanges {
  name?: string
  visibility?: Visibility
}

/** Rejects with an ApiError when the backend refuses the request. */
export interface RecordingsApi {
  /** The recordings of the person's rooms whose name holds the query */
  myRecordings: (query: string) => Promise<Recording[]>
  roomRecordings: (friendlyId: string) => Promise<Recording[]>
  /** The recordings of a room anyone with its link may watch */
  publicRecordings: (friendlyId: string) => Promise<Recording[]>
  /** Asks BBB again for the recordings of the room */
  resyncRecordings: (friendlyId: string) => Promise<void>
  changeRecording: (
    recordId: string,
    changes: RecordingChanges
  ) => Promise<void>
  deleteRecording: (recordId: string) => Promise<void>
  /** Rejects with a 409 when BBB made no mp4 of the recording */
  recordingFile: (recordId: string) => Promise<RecordingFile>
}
