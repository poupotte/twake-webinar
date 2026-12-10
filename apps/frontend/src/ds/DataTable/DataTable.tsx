// A list in columns, as in Twake Drive: headers that sort it, and actions that show on hover, as in Twake
// Mail. Not virtualized, unlike twake-mui's VirtualizedTable: the lists of
// the app hold tens of rows, and every row stays in the page for the tests.
// Upstream candidate: twake-mui has no plain table, and no hover actions.
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableSortLabel,
  styled,
  type TableRowProps
} from '@linagora/twake-mui'
import type { MouseEvent, ReactElement, ReactNode } from 'react'

/** Width up to which the name column of a list grows */
export const NAME_MAX_WIDTH = '40rem'

export type SortDirection = 'asc' | 'desc'

export interface DataTableSort<Id extends string = string> {
  by: Id
  direction: SortDirection
}

export interface DataTableColumn<Id extends string = string> {
  id: Id
  /** The header; none for a column of buttons */
  label?: ReactNode
  /** Its width, the name column taking the rest */
  width?: string
  /**
   * For the name column: how wide it grows, as twake-mui's VirtualizedTable
   * columns. On a wide screen the space left goes before the last column, so
   * the other columns stay next to the name and the actions at the end.
   */
  maxWidth?: string
  /** Hidden when the table is narrow (a phone), as Drive keeps only names */
  wideOnly?: boolean
  /** Its width when the table is narrow, the hover actions then hidden */
  narrowWidth?: string
  sortable?: boolean
  align?: 'left' | 'right'
}

export interface DataTableProps<Id extends string> {
  columns: DataTableColumn<Id>[]
  sort?: DataTableSort<Id>
  /** A click on a sortable header: ascending first, then the other way */
  onSortChange?: (sort: DataTableSort<Id>) => void
  /** DataTableRow elements */
  children: ReactNode
}

const FixedTable = styled(Table)({ tableLayout: 'fixed' })

// Holds the table, so the widths follow its width and not the window's
const Frame = styled('div')({ containerType: 'inline-size' })

const NARROW = '@container (max-width: 36rem)'

/** On a narrow table: hide the wide-only columns, give the others less room */
const narrowSx = (columns: DataTableColumn[]): Record<string, unknown> => {
  const rules: Record<string, unknown> = {}
  columns.forEach((column, index) => {
    const cells = `& th:nth-of-type(${String(index + 1)}), & td:nth-of-type(${String(index + 1)})`
    if (column.wideOnly) rules[cells] = { display: 'none' }
    else if (column.narrowWidth) rules[cells] = { width: column.narrowWidth }
  })
  return {
    [NARROW]: {
      ...rules,
      '& .data-table-hover-actions': { display: 'none !important' }
    }
  }
}

/**
 * The style of each header cell. A capped name column takes the rest of the
 * width until it reaches its maxWidth; from there, the last column does.
 * Table cells ignore min() mixing lengths and percents: a container query
 * switches between the two.
 */
const headSx = (columns: DataTableColumn[]): Record<string, unknown>[] => {
  const capped = columns.find(column => column.maxWidth && !column.width)
  const maxWidth = capped?.maxWidth
  if (maxWidth === undefined)
    return columns.map(column => ({ width: column.width }))
  const all = [maxWidth, ...columns.flatMap(c => (c.width ? [c.width] : []))]
  const wide = `@container (min-width: calc(${all.join(' + ')}))`
  return columns.map((column, index) => {
    if (column === capped) return { [wide]: { width: maxWidth } }
    if (index === columns.length - 1)
      return { width: column.width, [wide]: { width: 'auto' } }
    return { width: column.width }
  })
}

export function DataTable<Id extends string>({
  columns,
  sort,
  onSortChange,
  children
}: DataTableProps<Id>): ReactElement {
  const sx = headSx(columns)
  return (
    <Frame>
      <FixedTable sx={narrowSx(columns)}>
        <TableHead>
          <TableRow>
            {columns.map((column, index) => {
              const active = sort?.by === column.id
              return (
                <TableCell
                  key={column.id}
                  sx={sx[index]}
                  align={column.align ?? 'left'}
                  padding={column.label === undefined ? 'none' : 'normal'}
                  sortDirection={active ? sort.direction : false}
                >
                  {column.sortable && onSortChange ? (
                    <TableSortLabel
                      active={active}
                      direction={active ? sort.direction : 'asc'}
                      onClick={() => {
                        onSortChange({
                          by: column.id,
                          direction:
                            active && sort.direction === 'asc' ? 'desc' : 'asc'
                        })
                      }}
                    >
                      {column.label}
                    </TableSortLabel>
                  ) : (
                    column.label
                  )}
                </TableCell>
              )
            })}
          </TableRow>
        </TableHead>
        <TableBody>{children}</TableBody>
      </FixedTable>
    </Frame>
  )
}

const Row = styled(TableRow)({
  '& .data-table-hover-actions': { display: 'none' },
  '@media (hover: hover)': {
    '&:hover, &:focus-within': {
      '& .data-table-hover-actions': { display: 'flex' }
    }
  },
  // A double click opens the row, as in Twake Drive: it selects no text
  '&.data-table-openable': { userSelect: 'none' }
})

/**
 * A row. The actions of its MenuCell show on hover, or when the keyboard
 * reaches the row, as in Twake Mail. A touch screen has no hover: the row
 * must offer these actions elsewhere, such as in its menu.
 *
 * `onOpen` runs on a double click on the row, as Twake Drive opens a
 * folder, not on its buttons, links or menu. The keyboard has no double
 * click: what it opens must also be reachable from the row's menu.
 */
export function DataTableRow({
  onOpen,
  className,
  ...props
}: TableRowProps & { onOpen?: () => void }): ReactElement {
  return (
    <Row
      {...props}
      className={
        onOpen
          ? [className, 'data-table-openable'].filter(Boolean).join(' ')
          : className
      }
      onDoubleClick={
        onOpen &&
        ((event: MouseEvent<HTMLTableRowElement>) => {
          const target = event.target as Element
          // Not from the menu, which is rendered outside the row
          if (!event.currentTarget.contains(target)) return
          if (target.closest('button, a, input, [role="menuitem"]')) return
          onOpen()
        })
      }
    />
  )
}

export { TableCell as DataTableCell }

const Actions = styled('div')(({ theme }) => ({
  alignItems: 'center',
  gap: theme.spacing(0.5),
  marginRight: theme.spacing(0.5)
}))

/**
 * The cell at the end of a row: its menu, and before it the quick actions
 * shown on hover. Its column is wide enough for both.
 */
export function MenuCell({
  actions,
  children
}: {
  actions?: ReactNode
  children: ReactNode
}): ReactElement {
  return (
    <TableCell padding="none" align="right">
      <div className="u-flex u-flex-items-center u-flex-justify-end">
        {actions !== undefined && (
          <Actions className="data-table-hover-actions">{actions}</Actions>
        )}
        {children}
      </div>
    </TableCell>
  )
}
