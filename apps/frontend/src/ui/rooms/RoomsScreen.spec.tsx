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
    expect(rows.map(row => within(row).getByRole('link').textContent)).toEqual([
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

  it('opens the room in a panel over the list', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute(`/rooms/${weekly.friendlyId}`, { api })
    const detail = await screen.findByRole('dialog', { name: 'Weekly' })
    expect(within(detail).getByTestId('room-title')).toHaveTextContent('Weekly')
    expect(within(detail).getByTestId('join-link')).toHaveTextContent(
      `/rooms/${weekly.friendlyId}/join`
    )
  })

  it('opens the room beside the list, as a task of Twake Project', async () => {
    const daily = aRoom({ name: 'Daily' })
    const api = fakeWebinarApi({ rooms: [weekly, daily] })
    renderRoute(`/rooms/${weekly.friendlyId}`, { api })
    const panel = await screen.findByRole('dialog', { name: 'Weekly' })
    await waitFor(() => {
      expect(panel).toHaveFocus()
    })

    // Another room of the list opens in its place
    const dailyRow = screen
      .getAllByTestId('room-row')
      .find(row => row.textContent.includes('Daily'))
    fireEvent.click(
      within(dailyRow ?? document.body).getAllByRole('link')[0] ?? document.body
    )
    expect(
      await screen.findByRole('dialog', { name: 'Daily' })
    ).toBeInTheDocument()

    // A click beside it, on the list, closes it
    fireEvent.click(screen.getByRole('heading', { name: 'My rooms', level: 1 }))
    await waitFor(() => {
      expect(screen.queryByTestId('room-detail')).toBeNull()
    })
  })

  it('closes the room with Escape', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute(`/rooms/${weekly.friendlyId}`, { api })
    const panel = await screen.findByRole('dialog', { name: 'Weekly' })
    fireEvent.keyDown(panel, { key: 'Escape' })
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
    expect(await screen.findByTestId('room-title')).toHaveTextContent('Retro')
    expect(api.data.rooms.map(room => room.name)).toEqual(['Retro'])
  })
})
