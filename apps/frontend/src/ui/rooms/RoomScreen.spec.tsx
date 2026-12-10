import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { aRoom, fakeWebinarApi } from '@/testing/fakeWebinarApi'
import { renderRoute } from '@/testing/renderWithProviders'

const weekly = aRoom({ name: 'Weekly' })
const shared = aRoom({
  name: 'Design review',
  access: 'shared',
  owner: { userId: 'bob', email: 'bob@example.com', name: 'Bob Smith' }
})

describe('RoomScreen', () => {
  it('shows the presentation of a room, then its settings, on one page', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    expect(await screen.findByTestId('room-settings')).toBeInTheDocument()
    expect(screen.getByTestId('room-title')).toHaveTextContent('Weekly')
    const headings = screen.getAllByRole('heading', { level: 2 })
    // Grouped as the Preferences of Twake Mail
    expect(headings.map(heading => heading.textContent)).toEqual([
      'Presentation',
      'Access',
      'During the meeting',
      'Recording'
    ])
    expect(
      screen.getByRole('switch', { name: 'Mute users when they join' })
    ).toHaveAccessibleDescription(
      'Microphones are off when participants arrive.'
    )
    await waitFor(() => {
      expect(document.title).toBe('Weekly - Twake Webinar')
    })
  })

  it('goes back to the list', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Back to My rooms' })
    )
    expect(await screen.findAllByTestId('room-row')).toHaveLength(1)
  })

  it('gives a member of a shared room its presentation only', async () => {
    renderRoute(`/rooms/${shared.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [shared] })
    })
    expect(
      await screen.findByRole('heading', { name: 'Presentation', level: 2 })
    ).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Settings' })).toBeNull()
    expect(screen.queryByTestId('room-settings')).toBeNull()
  })

  it('shows a setting switched at once, the others still in use', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    const saved = Promise.withResolvers<null>()
    renderRoute(`/rooms/${weekly.friendlyId}`, {
      api: {
        ...api,
        changeSetting: (...args) =>
          saved.promise.then(() => api.changeSetting(...args))
      }
    })
    const mute = await screen.findByRole('switch', {
      name: 'Mute users when they join'
    })
    fireEvent.click(mute)
    await waitFor(() => {
      expect(mute).toBeChecked()
    })
    expect(
      screen.getByRole('switch', { name: 'Allow room to be recorded' })
    ).toBeEnabled()
    saved.resolve(null)
    await waitFor(async () => {
      const room = await api.room(weekly.friendlyId)
      expect(room.settings.muteOnStart).toBe('true')
    })
    expect(mute).toBeChecked()
  })

  it('offers to upload a presentation until the room has one', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    expect(await screen.findByText('Upload')).toBeInTheDocument()

    fireEvent.change(screen.getByTestId('presentation-input'), {
      target: {
        files: [new File(['%PDF'], 'slides.pdf', { type: 'application/pdf' })]
      }
    })
    expect(await screen.findByTestId('presentation-name')).toHaveTextContent(
      'slides.pdf'
    )
    // Replaced only once removed
    expect(screen.queryByTestId('presentation-input')).toBeNull()

    fireEvent.click(
      screen.getByRole('button', { name: 'Remove the presentation' })
    )
    expect(await screen.findByTestId('presentation-input')).toBeInTheDocument()
  })
})
