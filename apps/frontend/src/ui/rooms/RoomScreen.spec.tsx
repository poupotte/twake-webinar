import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { aRoom, fakeWebinarApi } from '@/testing/fakeWebinarApi'
import { renderRoute } from '@/testing/renderWithProviders'

// pdf.js needs a canvas and a worker, which jsdom has not: each PDF has
// three pages, which draw nothing.
vi.mock('@/ds/PdfPage/pdf', () => ({
  openPdf: () =>
    Promise.resolve({
      numPages: 3,
      loadingTask: { destroy: () => Promise.resolve() },
      getPage: () => new Promise(() => undefined)
    })
}))

const weekly = aRoom({ name: 'Weekly' })
const shared = aRoom({
  name: 'Design review',
  access: 'shared',
  owner: { userId: 'bob', email: 'bob@example.com', name: 'Bob Smith' }
})

describe('RoomScreen', () => {
  it('opens on its general tab: its name and its presentation', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    expect(await screen.findByTestId('room-panel-general')).toBeInTheDocument()
    expect(screen.getByTestId('room-title')).toHaveTextContent('Weekly')
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual([
      'General',
      'Settings',
      'Recordings'
    ])
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('General')
    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map(heading => heading.textContent)
    ).toEqual(['Room name', 'Presentation'])
    expect(screen.getByTestId('room-name')).toHaveTextContent('Weekly')
    // Whatever the tab, the meeting starts from the top of the page
    expect(screen.getByTestId('room-start')).toHaveTextContent('Start')
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeEnabled()
    await waitFor(() => {
      expect(document.title).toBe('Weekly - Twake Webinar')
    })
  })

  // Opens a menu then a confirmation: slow when the whole suite runs
  it('shares and deletes the room from the menu of its page', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}/settings`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    fireEvent.click(
      await screen.findByRole('button', { name: 'More actions for Weekly' })
    )
    const items = await screen.findAllByRole('menuitem')
    expect(items.map(item => item.textContent)).toEqual([
      'Share',
      'Delete room'
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete room' }))
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Delete'
      })
    )
    // The room is gone: back to the list
    expect(
      await screen.findByText('Create your first room')
    ).toBeInTheDocument()
  }, 10_000)

  it('says a meeting is in progress, on every tab', async () => {
    const live = aRoom({ name: 'Live', online: true, participants: 3 })
    renderRoute(`/rooms/${live.friendlyId}/settings`, {
      api: fakeWebinarApi({ rooms: [live] })
    })
    expect(await screen.findByTestId('room-online')).toHaveTextContent(
      'In progress3 participants'
    )
    // And the meeting is joined, not started
    expect(screen.getByTestId('room-start')).toHaveTextContent('Join')
  })

  it('says nothing of a meeting when none is in progress', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    expect(await screen.findByTestId('room-panel-general')).toBeInTheDocument()
    expect(screen.queryByTestId('room-online')).toBeNull()
  })

  it('renames the room from its general tab', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute(`/rooms/${weekly.friendlyId}`, { api })
    fireEvent.click(await screen.findByRole('button', { name: 'Rename' }))
    const field = within(await screen.findByRole('dialog')).getByLabelText(
      'Room name'
    )
    fireEvent.change(field, { target: { value: 'Monday' } })
    fireEvent.submit(field)
    await waitFor(() => {
      expect(screen.getByTestId('room-name')).toHaveTextContent('Monday')
    })
  })

  it('groups the settings on their tab, as the Preferences of Twake Mail', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}/settings`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    expect(await screen.findByTestId('room-settings')).toBeInTheDocument()
    expect(
      screen
        .getAllByRole('heading', { level: 2 })
        .map(heading => heading.textContent)
    ).toEqual(['Access', 'During the meeting', 'Recording'])
    expect(
      screen.getByRole('switch', { name: 'Mute users when they join' })
    ).toHaveAccessibleDescription(
      'Microphones are off when participants arrive.'
    )
    expect(screen.getByTestId('room-start')).toBeInTheDocument()
  })

  it('moves between tabs by their links', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    fireEvent.click(await screen.findByRole('tab', { name: 'Recordings' }))
    expect(
      await screen.findByTestId('room-panel-recordings')
    ).toBeInTheDocument()
  })

  it('opens an unknown tab on the general one', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}/nothing`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    expect(await screen.findByTestId('room-panel-general')).toBeInTheDocument()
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

  it('gives a member of a shared room its general tab and its recordings', async () => {
    renderRoute(`/rooms/${shared.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [shared] })
    })
    expect(
      await screen.findByRole('heading', { name: 'Presentation', level: 2 })
    ).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual([
      'General',
      'Recordings'
    ])
    expect(screen.queryByRole('button', { name: 'Rename' })).toBeNull()
  })

  it('shows a setting switched at once, the others still in use', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    const saved = Promise.withResolvers<null>()
    renderRoute(`/rooms/${weekly.friendlyId}/settings`, {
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
    // Replaced from its card, no longer uploaded beside it
    expect(screen.queryByText('Upload')).toBeNull()

    fireEvent.click(
      screen.getByRole('button', { name: 'Remove the presentation' })
    )
    expect(await screen.findByTestId('presentation-input')).toBeInTheDocument()
  })

  it('shows the presentation as a card, and its pages full screen', async () => {
    const room = aRoom({
      presentation: {
        filename: 'slides.pdf',
        bytes: 2_400_000,
        uploadedAt: '2020-03-04T10:00:00Z'
      }
    })
    renderRoute(`/rooms/${room.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [room] })
    })
    const thumbnail = await screen.findByRole('button', {
      name: 'Preview slides.pdf'
    })
    expect(await within(thumbnail).findByText('3 pages')).toBeInTheDocument()
    expect(screen.getByText(/^2\.4 MB · /)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    const viewer = await screen.findByRole('dialog', { name: 'slides.pdf' })
    expect(await within(viewer).findByText('1 / 3')).toBeInTheDocument()
    // No page before the first one
    expect(
      within(viewer).queryByRole('button', { name: 'Previous page' })
    ).toBeNull()
    fireEvent.click(within(viewer).getByRole('button', { name: 'Next page' }))
    expect(within(viewer).getByText('2 / 3')).toBeInTheDocument()
    fireEvent.keyDown(within(viewer).getByText('2 / 3'), { key: 'End' })
    expect(within(viewer).getByText('3 / 3')).toBeInTheDocument()
    expect(
      within(viewer).getByRole('link', { name: 'Download' })
    ).toHaveAttribute('download', 'slides.pdf')

    fireEvent.click(within(viewer).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it('only offers to download a format the browser cannot show', async () => {
    const room = aRoom({
      presentation: {
        filename: 'deck.pptx',
        bytes: 80_000,
        uploadedAt: '2020-03-04T10:00:00Z'
      }
    })
    renderRoute(`/rooms/${room.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [room] })
    })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Preview deck.pptx' })
    )
    const viewer = await screen.findByRole('dialog', { name: 'deck.pptx' })
    expect(
      await within(viewer).findByText(/This format can't be shown here/)
    ).toBeInTheDocument()
    // The link comes once the file is read
    expect(
      (await within(viewer).findAllByRole('link', { name: 'Download' }))[0]
    ).toHaveAttribute('download', 'deck.pptx')
  })

  it('replaces the presentation without removing it first', async () => {
    renderRoute(`/rooms/${weekly.friendlyId}`, {
      api: fakeWebinarApi({ rooms: [weekly] })
    })
    const upload = async (name: string) => {
      fireEvent.change(await screen.findByTestId('presentation-input'), {
        target: {
          files: [new File(['%PDF'], name, { type: 'application/pdf' })]
        }
      })
      await waitFor(() => {
        expect(screen.getByTestId('presentation-name')).toHaveTextContent(name)
      })
    }
    await upload('first.pdf')
    expect(screen.getByRole('button', { name: /Replace/ })).toBeInTheDocument()
    await upload('second.pdf')
  })
})
