// A list and the detail of one of its items side by side, as Twake Mail shows
// a thread next to the mailbox. Below the `lg` breakpoint only one of them
// shows: the detail when it is open, the list otherwise.
// Upstream candidate: twake-mui has a Layout with a sidebar, not a list and
// detail split inside the content.
import { styled } from '@linagora/twake-mui'
import type { ReactElement, ReactNode } from 'react'

const Root = styled('div')({
  display: 'flex',
  flex: '1 1 auto',
  minHeight: 0
})

const ListPane = styled('div', { shouldForwardProp: prop => prop !== 'covered' })<{
  covered: boolean
}>(({ theme, covered }) => ({
  flex: '1 1 auto',
  minWidth: 0,
  overflowY: 'auto',
  padding: theme.spacing(3, 4),
  [theme.breakpoints.down('lg')]: {
    padding: theme.spacing(2),
    display: covered ? 'none' : 'block'
  }
}))

const DetailPane = styled('section')(({ theme }) => ({
  flex: '0 0 420px',
  minWidth: 0,
  overflowY: 'auto',
  borderLeft: `1px solid ${theme.vars?.palette.divider ?? theme.palette.divider}`,
  padding: theme.spacing(3),
  [theme.breakpoints.down('lg')]: {
    flex: '1 1 auto',
    borderLeft: 'none',
    padding: theme.spacing(2)
  }
}))

export interface SplitViewProps {
  list: ReactNode
  detail?: ReactNode
  /** Accessible name of the detail region */
  detailLabel?: string
  'data-testid'?: string
}

export function SplitView({ list, detail, detailLabel, ...rest }: SplitViewProps): ReactElement {
  const open = detail !== undefined && detail !== null
  return (
    <Root data-testid={rest['data-testid']}>
      <ListPane covered={open}>{list}</ListPane>
      {open && <DetailPane aria-label={detailLabel}>{detail}</DetailPane>}
    </Root>
  )
}
