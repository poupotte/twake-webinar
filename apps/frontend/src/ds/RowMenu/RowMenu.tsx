// The "more actions" button of a row: three dots that open the twake-mui
// actions menu (a bottom sheet on mobile).
// Upstream candidate: every list in Twake has this button, and ActionsMenu
// leaves the trigger, its label and its ref wiring to each app.
import { Dots, Icon, type IconProps } from '@linagora/twake-icons'
import {
  ActionsMenuItem,
  ActionsMenuWrapper,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
  useTheme
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'

export interface RowMenuItem {
  label: string
  icon: IconProps['icon']
  onClick: () => void
  danger?: boolean
  /** Shown but not chosen: an action under way or done */
  disabled?: boolean
}

export interface RowMenuProps {
  /** Accessible name of the button, also its tooltip */
  label: string
  /**
   * The actions, in sections a divider separates, as the twake-mui actions
   * menu does: an empty section shows nothing
   */
  sections: RowMenuItem[][]
  /** Small in a row, which keeps the height of Twake Drive's rows (49px) */
  size?: 'small' | 'medium'
  'data-testid'?: string
}

export function RowMenu({
  label,
  sections,
  size = 'small',
  ...rest
}: RowMenuProps): ReactElement | null {
  const shown = sections.filter(section => section.length > 0)
  const items = shown.flat()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  const theme = useTheme()
  if (items.length === 0) return null
  return (
    <>
      <Tooltip title={label}>
        <IconButton
          ref={setAnchor}
          aria-label={label}
          size={size}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => {
            setOpen(value => !value)
          }}
          data-testid={rest['data-testid']}
        >
          <Icon icon={Dots} />
        </IconButton>
      </Tooltip>
      {open && anchor !== null && (
        <ActionsMenuWrapper
          open
          anchorEl={anchor}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          autoClose
          onClose={() => {
            // The menu leaves the page when it closes: the focus goes back to its button
            setOpen(false)
            anchor.focus()
          }}
        >
          {/* Flat: the menu takes no fragment as a child */}
          {shown.flatMap((section, index) => [
            ...(index > 0
              ? [<Divider key={`divider-${String(index)}`} sx={{ my: 1 }} />]
              : []),
            ...section.map(item => (
              <ActionsMenuItem
                key={item.label}
                autoFocus={item === items[0]}
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false)
                  // A dialog the action opens gives the focus back to the button
                  anchor.focus()
                  item.onClick()
                }}
              >
                <ListItemIcon>
                  <Icon
                    icon={item.icon}
                    {...(item.danger
                      ? { color: theme.palette.error.main }
                      : {})}
                  />
                </ListItemIcon>
                <ListItemText
                  primary={item.label}
                  slotProps={
                    item.danger ? { primary: { color: 'error' } } : undefined
                  }
                />
              </ActionsMenuItem>
            ))
          ])}
        </ActionsMenuWrapper>
      )}
    </>
  )
}
