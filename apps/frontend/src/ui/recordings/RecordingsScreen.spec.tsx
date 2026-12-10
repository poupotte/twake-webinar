import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { aRecording, aRoom, fakeWebinarApi } from '@/testing/fakeWebinarApi'
import { renderRoute } from '@/testing/renderWithProviders'

const weekly = aRoom({ name: 'Weekly' })
const retro = aRoom({ name: 'Retro', recordingsProcessing: 1 })
const room = (each: typeof weekly) => ({
  friendlyId: each.friendlyId,
  name: each.name
})
const recordings = [
  aRecording({ name: 'Kickoff', room: room(weekly) }),
  aRecording({ name: 'Planning', room: room(weekly) }),
  aRecording({ name: 'Sprint 1', room: room(retro) })
]

const listed = () =>
  screen
    .getAllByTestId('recording-row')
    .map(row => row.textContent)
    .join()

describe('RecordingsScreen', () => {
  it('lists the recordings of one room, opened from its row', async () => {
    const api = fakeWebinarApi({ rooms: [weekly, retro], recordings })
    renderRoute(`/recordings?room=${weekly.friendlyId}`, { api })
    await waitFor(() => {
      expect(screen.getByTestId('room-filter')).toHaveTextContent('Weekly')
    })
    await waitFor(() => {
      expect(screen.getAllByTestId('recording-row')).toHaveLength(2)
    })
    expect(listed()).not.toContain('Sprint 1')

    fireEvent.change(screen.getByLabelText('Search recordings'), {
      target: { value: 'plan' }
    })
    expect(screen.getAllByTestId('recording-row')).toHaveLength(1)
    expect(listed()).toContain('Planning')
  })

  it('filters on a room chosen in its filter', async () => {
    const api = fakeWebinarApi({ rooms: [weekly, retro], recordings })
    renderRoute('/recordings', { api })
    await waitFor(() => {
      expect(screen.getAllByTestId('recording-row')).toHaveLength(3)
    })
    fireEvent.click(screen.getByRole('button', { name: 'Room' }))
    fireEvent.change(
      await screen.findByRole('combobox', { name: 'Search rooms' }),
      { target: { value: 'ret' } }
    )
    fireEvent.click(screen.getByRole('option', { name: 'Retro' }))
    expect(
      await screen.findByRole('button', { name: 'Room: Retro' })
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(listed()).toBe(screen.getByTestId('recording-row').textContent)
    })
    expect(listed()).toContain('Sprint 1')
  })

  it('says what BBB still processes for the room', async () => {
    const api = fakeWebinarApi({ rooms: [weekly, retro], recordings: [] })
    renderRoute(`/recordings?room=${retro.friendlyId}`, { api })
    expect(
      await screen.findByText('1 recording processing')
    ).toBeInTheDocument()
    expect(screen.queryByText('No recording yet')).toBeNull()
  })

  it('lists every recording once the filter is removed', async () => {
    const api = fakeWebinarApi({ rooms: [weekly, retro], recordings })
    renderRoute(`/recordings?room=${weekly.friendlyId}`, { api })
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Remove the filter on Weekly'
      })
    )
    await waitFor(() => {
      expect(screen.getAllByTestId('recording-row')).toHaveLength(3)
    })
    expect(screen.getByTestId('room-filter')).toHaveTextContent('Room')
  })
})
