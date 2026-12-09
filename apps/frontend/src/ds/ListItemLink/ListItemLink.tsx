// A list row that is a link, for a router link or a plain anchor.
// Upstream candidate: the twake-mui ListItemButton passes `component` and the
// link props on to MUI at run time, but its type drops MUI's polymorphic
// `component` prop, so `component={Link} to="…"` does not type check.
import { ListItemButton, type ListItemButtonProps } from '@linagora/twake-mui'
import type { ElementType, ReactElement, ReactNode } from 'react'

export interface ListItemLinkProps {
  /** The link component, such as the Link of the router, or 'a' */
  component: ElementType
  /** Passed to the link component: `to` for a router link, `href` for 'a' */
  to: string
  selected?: boolean
  children: ReactNode
}

export function ListItemLink({
  component,
  to,
  selected = false,
  children
}: ListItemLinkProps): ReactElement {
  // ListItemButton passes the props it does not know to its component.
  const linkProps: Record<string, unknown> = {
    to,
    href: component === 'a' ? to : undefined
  }
  return (
    <ListItemButton
      component={component}
      selected={selected}
      aria-current={selected ? 'page' : undefined}
      {...(linkProps as ListItemButtonProps)}
    >
      {children}
    </ListItemButton>
  )
}
