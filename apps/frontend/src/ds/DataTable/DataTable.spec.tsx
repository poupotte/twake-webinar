import { TwakeMuiThemeProvider } from '@linagora/twake-mui'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState, type ReactElement } from 'react'
import { describe, expect, it } from 'vitest'

import {
  DataTable,
  DataTableCell,
  DataTableRow,
  MenuCell,
  type DataTableSort
} from '@/ds/DataTable/DataTable'

type Column = 'name' | 'date' | 'menu'

const rows = [
  { name: 'Weekly', date: '2' },
  { name: 'Retro', date: '1' }
]

function Sorted(): ReactElement {
  const [sort, setSort] = useState<DataTableSort<Column>>({
    by: 'date',
    direction: 'desc'
  })
  const sorted = [...rows].sort(
    (a, b) =>
      (sort.direction === 'asc' ? 1 : -1) *
      (sort.by === 'name'
        ? a.name.localeCompare(b.name)
        : a.date.localeCompare(b.date))
  )
  return (
    <TwakeMuiThemeProvider>
      <DataTable<Column>
        columns={[
          { id: 'name', label: 'Name', sortable: true },
          { id: 'date', label: 'Date', width: '10rem', sortable: true },
          { id: 'menu', width: '8rem' }
        ]}
        sort={sort}
        onSortChange={setSort}
      >
        {sorted.map(row => (
          <DataTableRow key={row.name} data-testid="row">
            <DataTableCell>{row.name}</DataTableCell>
            <DataTableCell>{row.date}</DataTableCell>
            <MenuCell actions={<button type="button">Start</button>}>
              <button type="button">More</button>
            </MenuCell>
          </DataTableRow>
        ))}
      </DataTable>
    </TwakeMuiThemeProvider>
  )
}

const names = () =>
  screen.getAllByTestId('row').map(row => row.firstChild?.textContent)

describe('DataTable', () => {
  it('heads its columns, and marks the sorted one', () => {
    render(<Sorted />)
    const headers = screen.getAllByRole('columnheader')
    expect(headers.map(header => header.textContent)).toEqual([
      'Name',
      'Date',
      ''
    ])
    expect(headers[1]).toHaveAttribute('aria-sort', 'descending')
    expect(headers[0]).not.toHaveAttribute('aria-sort')
    expect(names()).toEqual(['Weekly', 'Retro'])
  })

  it('sorts by a header, ascending first, then the other way', () => {
    render(<Sorted />)
    fireEvent.click(screen.getByRole('button', { name: 'Name' }))
    expect(names()).toEqual(['Retro', 'Weekly'])
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute(
      'aria-sort',
      'ascending'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Name' }))
    expect(names()).toEqual(['Weekly', 'Retro'])
  })

  it('hides the actions of a row until hover, its menu and cells not', () => {
    render(<Sorted />)
    const [row] = screen.getAllByTestId('row')
    if (!row) throw new Error('no row')
    // Out of the accessibility tree until the row is hovered or focused
    expect(within(row).queryByRole('button', { name: 'Start' })).toBe(null)
    expect(
      within(row).getByRole('button', { name: 'Start', hidden: true })
    ).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'More' })).toBeVisible()
    expect(within(row).getByText('2')).toBeVisible()
  })
})
