import { Home } from '@linagora/twake-icons'
import { TwakeMuiThemeProvider } from '@linagora/twake-mui'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from '@testing-library/react'
import { useState, type ReactElement } from 'react'
import { describe, expect, it } from 'vitest'

import { FilterSelect } from '@/ds/FilterSelect/FilterSelect'

const options = [
  { value: 'w', label: 'Weekly' },
  { value: 'r', label: 'Retro' }
]

function Filtered(): ReactElement {
  const [value, setValue] = useState<string | null>(null)
  return (
    <FilterSelect
      label="Room"
      icon={Home}
      options={options}
      value={value}
      onChange={setValue}
      clearLabel="Remove the filter"
      searchLabel="Search rooms"
      noOptionsText="No room"
    />
  )
}

const renderWithTheme = (ui: ReactElement) =>
  render(<TwakeMuiThemeProvider>{ui}</TwakeMuiThemeProvider>)

describe('FilterSelect', () => {
  it('picks an option found by searching, then removes the filter', async () => {
    renderWithTheme(<Filtered />)
    const trigger = screen.getByRole('button', { name: 'Room' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(trigger)

    const search = await screen.findByRole('combobox', { name: 'Search rooms' })
    await waitFor(() => {
      expect(search).toHaveFocus()
    })
    fireEvent.change(search, { target: { value: 'ret' } })
    const list = screen.getByRole('listbox')
    expect(
      within(list)
        .getAllByRole('option')
        .map(o => o.textContent)
    ).toEqual(['Retro'])
    fireEvent.click(within(list).getByRole('option', { name: 'Retro' }))

    const chosen = await screen.findByRole('button', { name: 'Room: Retro' })
    expect(chosen).toHaveTextContent('Retro')
    fireEvent.click(screen.getByRole('button', { name: 'Remove the filter' }))
    expect(screen.getByRole('button', { name: 'Room' })).toHaveFocus()
    expect(
      screen.queryByRole('button', { name: 'Remove the filter' })
    ).toBeNull()
  })

  it('closes with Escape', async () => {
    renderWithTheme(<Filtered />)
    fireEvent.click(screen.getByRole('button', { name: 'Room' }))
    const search = await screen.findByRole('combobox', { name: 'Search rooms' })
    fireEvent.keyDown(search, { key: 'Escape' })
    expect(
      await screen.findByRole('button', { name: 'Room', expanded: false })
    ).toBeInTheDocument()
  })
})
