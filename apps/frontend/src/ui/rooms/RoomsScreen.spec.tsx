import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { aRoom, fakeWebinarApi } from '@/testing/fakeWebinarApi'
import { renderRoute } from '@/testing/renderWithProviders'

const weekly = aRoom({ name: 'Weekly' })
const shared = aRoom({
  name: 'Design review',
  access: 'shared',
  owner: { userId: 'bob', email: 'bob@example.com', name: 'Bob Smith' }
})

describe('RoomsScreen', () => {
  it('lists the rooms of the person, and the shared ones apart', async () => {
    const api = fakeWebinarApi({ rooms: [weekly, shared] })
    renderRoute('/', { api })
    expect(
      await screen.findByRole('heading', { name: 'My rooms', level: 1 })
    ).toBeInTheDocument()
    const rows = await screen.findAllByTestId('room-row')
    expect(rows.map(row => row.textContent)).toEqual([
      expect.stringContaining('Weekly')
    ])
  })

  it('lists the rooms shared with the person under their page', async () => {
    const api = fakeWebinarApi({ rooms: [weekly, shared] })
    renderRoute('/shared', { api })
    const [row] = await screen.findAllByTestId('room-row')
    expect(row).toHaveTextContent('Design review')
    expect(row).toHaveTextContent('Shared by Bob Smith')
  })

  it('opens the room in a modal at its address', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute(`/rooms/${weekly.friendlyId}`, { api })
    const dialog = await screen.findByRole('dialog', { name: 'Weekly' })
    expect(within(dialog).getByTestId('room-title')).toHaveTextContent('Weekly')
    expect(within(dialog).getByTestId('room-settings')).toBeInTheDocument()
  })

  it('edits a room from its row menu, and closes it back to the list', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute('/', { api })
    const row = await screen.findByTestId('room-row')
    // The row itself opens nothing
    fireEvent.click(within(row).getByText('Weekly'))
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(
      within(row).getByRole('button', { name: 'More actions for Weekly' })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
    const dialog = await screen.findByRole('dialog', { name: 'Weekly' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByTestId('room-detail')).toBeNull()
    })
    expect(screen.getAllByTestId('room-row')).toHaveLength(1)
  })

  it('offers the owner every action', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute('/', { api })
    fireEvent.click(
      await screen.findByRole('button', { name: 'More actions for Weekly' })
    )
    const items = await screen.findAllByRole('menuitem')
    expect(items.map(item => item.textContent)).toEqual(
      expect.arrayContaining(['Edit', 'Recordings', 'Rename', 'Delete room'])
    )
  })

  it('offers a member of a shared room to edit it and list its recordings', async () => {
    const api = fakeWebinarApi({ rooms: [shared] })
    renderRoute('/shared', { api })
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'More actions for Design review'
      })
    )
    const items = await screen.findAllByRole('menuitem')
    expect(items.map(item => item.textContent)).toEqual(['Edit', 'Recordings'])
  })

  it('closes the room with Escape', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute(`/rooms/${weekly.friendlyId}`, { api })
    const dialog = await screen.findByRole('dialog', { name: 'Weekly' })
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByTestId('room-detail')).toBeNull()
    })
    expect(screen.getAllByTestId('room-row')).toHaveLength(1)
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
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute(`/rooms/${weekly.friendlyId}`, { api })
    const dialog = await screen.findByRole('dialog', { name: 'Weekly' })
    expect(within(dialog).getByText('Upload')).toBeInTheDocument()

    fireEvent.change(within(dialog).getByTestId('presentation-input'), {
      target: {
        files: [new File(['%PDF'], 'slides.pdf', { type: 'application/pdf' })]
      }
    })
    expect(
      await within(dialog).findByTestId('presentation-name')
    ).toHaveTextContent('slides.pdf')
    // Replaced only once removed
    expect(within(dialog).queryByTestId('presentation-input')).toBeNull()

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Remove the presentation' })
    )
    expect(
      await within(dialog).findByTestId('presentation-input')
    ).toBeInTheDocument()
  })

  it('says so when the room does not exist', async () => {
    renderRoute('/rooms/abc-def-ghi-zzz')
    expect(
      await screen.findByText('This page does not exist.')
    ).toBeInTheDocument()
  })

  it('creates a room and opens it', async () => {
    const api = fakeWebinarApi()
    renderRoute('/', { api })
    fireEvent.click(
      (await screen.findAllByRole('button', { name: 'New room' }))[0] ??
        document.body
    )
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Room name'), {
      target: { value: 'Retro' }
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => {
      expect(screen.getByTestId('room-title')).toHaveTextContent('Retro')
    })
    expect(api.data.rooms.map(room => room.name)).toEqual(['Retro'])
  })
})
