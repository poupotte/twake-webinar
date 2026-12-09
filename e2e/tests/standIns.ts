// The controls of the stand-ins of the stack (e2e/bbb/server.ts), which the
// tests tagged @stack use. The runner reaches them on 127.0.0.1, the browser
// by their names in the stack.
import { expect } from '@playwright/test'

const BBB_CONTROLS = 'http://127.0.0.1:8445/e2e'

interface BbbRoom {
  meetings: {
    meetingId: string
    participants: string[]
    recording: boolean
    muteOnStart: boolean
    presentation: { filename: string; status: string; bytes: number } | null
  }[]
  processing: string[]
  recordings: {
    recordId: string
    published: boolean
    protected: boolean
    listed: boolean
  }[]
}

/** What BBB holds for the room: its meeting, its recordings. */
export async function bbbRoom(friendlyId: string): Promise<BbbRoom> {
  const response = await fetch(`${BBB_CONTROLS}/rooms/${friendlyId}`)
  expect(response.ok).toBe(true)
  return (await response.json()) as BbbRoom
}

/**
 * Ends the processing of the room's recordings, as BBB does a few minutes
 * after the meeting: they are listed, and recording_ready reaches the
 * backend. Gives the status the backend answered for each.
 */
export async function makeRecordingsReady(
  friendlyId: string
): Promise<number[]> {
  const response = await fetch(
    `${BBB_CONTROLS}/rooms/${friendlyId}/recordings/ready`,
    { method: 'POST' }
  )
  expect(response.ok).toBe(true)
  const ready = (await response.json()) as { callback: number | null }[]
  return ready.map(recording => recording.callback ?? 0)
}
