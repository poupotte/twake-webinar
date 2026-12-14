import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { aRoom, fakeWebinarApi } from '@/testing/fakeWebinarApi'
import { renderRoute } from '@/testing/renderWithProviders'

const live = aRoom({ name: 'Weekly', online: true, participants: 12 })
const sharedLive = aRoom({
  name: 'Design review',
  access: 'shared',
  online: true,
  participants: 3,
  owner: { userId: 'bob', email: 'bob@example.com', name: 'Bob Smith' }
})
const idle = aRoom({ name: 'Retro' })

describe('LiveRoomsBanner', () => {
  it('shows each room in progress, the shared ones too, with its participants', async () => {
    const api = fakeWebinarApi({ rooms: [live, sharedLive, idle] })
    renderRoute('/', { api })
    const banners = await screen.findAllByTestId('live-room')
    expect(banners.map(banner => banner.textContent)).toEqual([
      expect.stringContaining('Weekly is in progress · 12 participants'),
      expect.stringContaining('Design review is in progress · 3 participants')
    ])
  })

  it('interrupts no screen reader as rooms start and their counts change', async () => {
    const api = fakeWebinarApi({ rooms: [live] })
    renderRoute('/', { api })
    expect(await screen.findByTestId('live-room')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBe(null)
    expect(screen.getByRole('region', { name: 'Rooms in progress' })).toBe(
      screen.getByTestId('live-room').parentElement
    )
  })

  it('stays above the other views', async () => {
    const api = fakeWebinarApi({ rooms: [sharedLive] })
    renderRoute('/recordings', { api })
    expect(await screen.findByTestId('live-room')).toHaveTextContent(
      'Design review is in progress'
    )
  })

  it('shows nothing when no room is in progress', async () => {
    const api = fakeWebinarApi({ rooms: [idle] })
    renderRoute('/', { api })
    await screen.findByTestId('room-row')
    expect(screen.queryByTestId('live-room')).toBeNull()
  })

  it('copies the join link of the room', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true
    })
    const api = fakeWebinarApi({ rooms: [live] })
    renderRoute('/', { api })
    const banner = await screen.findByTestId('live-room')
    fireEvent.click(
      within(banner).getByRole('button', { name: 'Copy link Weekly' })
    )
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/rooms/${live.friendlyId}/join`
      )
    })
  })

  it('joins the meeting of the room', async () => {
    const api = fakeWebinarApi({ rooms: [live] })
    const startMeeting = vi.spyOn(api, 'startMeeting')
    renderRoute('/', { api })
    const banner = await screen.findByTestId('live-room')
    fireEvent.click(within(banner).getByRole('button', { name: 'Join Weekly' }))
    await waitFor(() => {
      expect(startMeeting).toHaveBeenCalledWith(live.friendlyId)
    })
  })

  it('no longer counts the participants in the list of rooms', async () => {
    const api = fakeWebinarApi({ rooms: [live] })
    renderRoute('/', { api })
    const row = await screen.findByTestId('room-row')
    expect(row).toHaveTextContent('In progress')
    expect(row).not.toHaveTextContent('participants')
  })
})
