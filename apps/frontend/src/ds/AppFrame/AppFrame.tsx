// The page frame of an app opened outside the workplace: the Twake bar and
// what goes above the content stay at the top, the twake-mui Layout takes the
// rest of the height. FabSlot places the floating action button of mobile
// above the bottom navigation the Sidebar becomes there.
// Upstream candidate: twake-mui's Main reserves room for a top bar drawn by
// cozy-bar, not for a Twake bar in the page flow.
import { SIDEBAR_MOBILE_HEIGHT, styled } from '@linagora/twake-mui'
import type { ReactElement, ReactNode } from 'react'

const Root = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  height: '100%'
})

const Body = styled('div')({
  display: 'flex',
  flex: '1 1 auto',
  minHeight: 0
})

export interface AppFrameProps {
  /** The bar, then banners */
  top: ReactNode
  children: ReactNode
}

export function AppFrame({ top, children }: AppFrameProps): ReactElement {
  return (
    <Root>
      {top}
      <Body>{children}</Body>
    </Root>
  )
}

export const FabSlot = styled('div')(({ theme }) => ({
  display: 'none',
  [theme.breakpoints.down('lg')]: {
    display: 'block',
    position: 'fixed',
    right: theme.spacing(2),
    bottom: `calc(var(${SIDEBAR_MOBILE_HEIGHT}) + ${theme.spacing(2)})`,
    zIndex: theme.zIndex.speedDial
  }
}))

/** Shows its content from the `lg` breakpoint up, where the Sidebar is a column. */
export const DesktopOnly = styled('div')(({ theme }) => ({
  [theme.breakpoints.down('lg')]: { display: 'none' }
}))

/**
 * The view inside the twake-mui Content: fills it, lets its panes scroll, and
 * takes the focus on navigation without drawing a ring around the whole view.
 */
export const ViewRoot = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 1 auto',
  minHeight: 0,
  '&:focus': { outline: 'none' }
})

/**
 * A list view that scrolls inside the content, so that an item opened over
 * it (SidePanel) stays in place. A column, so that an empty state takes the
 * room left under the title and centres in it.
 */
export const ListPane = styled('div')(({ theme }) => ({
  display: 'flex',
  flexDirection: 'column',
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  padding: theme.spacing(3, 4),
  [theme.breakpoints.down('lg')]: { padding: theme.spacing(2) }
}))
