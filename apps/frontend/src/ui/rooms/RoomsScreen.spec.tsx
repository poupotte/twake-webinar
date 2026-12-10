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

  it('opens the page of a room on a double click on its row, as Drive', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute('/', { api })
    const row = await screen.findByTestId('room-row')
    // A click selects nothing and opens nothing
    fireEvent.click(within(row).getByText('Weekly'))
    expect(screen.queryByTestId('room-detail')).toBeNull()
    // Nor does a double click on its buttons
    fireEvent.doubleClick(
      within(row).getByRole('button', { name: 'More actions for Weekly' })
    )
    expect(screen.queryByTestId('room-detail')).toBeNull()
    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape'
    })

    fireEvent.doubleClick(within(row).getByText('Weekly'))
    expect(await screen.findByTestId('room-panel-general')).toBeInTheDocument()
    expect(screen.getByTestId('room-title')).toHaveTextContent('Weekly')
  })

  it('opens the settings of a room from its row menu', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute('/', { api })
    const row = await screen.findByTestId('room-row')
    fireEvent.click(
      within(row).getByRole('button', { name: 'More actions for Weekly' })
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Settings' }))
    expect(await screen.findByTestId('room-settings')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('offers the owner every action', async () => {
    const api = fakeWebinarApi({ rooms: [weekly] })
    renderRoute('/', { api })
    fireEvent.click(
      await screen.findByRole('button', { name: 'More actions for Weekly' })
    )
    const items = await screen.findAllByRole('menuitem')
    expect(items.map(item => item.textContent)).toEqual(
      expect.arrayContaining([
        'Settings',
        'Recordings',
        'Rename',
        'Delete room'
      ])
    )
  })

  it('offers a member of a shared room to start it, copy its link and open the tabs of its page', async () => {
    const api = fakeWebinarApi({ rooms: [shared] })
    renderRoute('/shared', { api })
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'More actions for Design review'
      })
    )
    const items = await screen.findAllByRole('menuitem')
    expect(items.map(item => item.textContent)).toEqual([
      'Start',
      'Copy link',
      'General',
      'Recordings'
    ])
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
