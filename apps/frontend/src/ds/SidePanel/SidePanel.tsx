// An item opened from a list, as Twake Project opens a task: a peek over the
// right of the content, the list beside it still in use. On a phone, it takes
// the whole content.
// Upstream candidate: the side panel of Twake Project (ds/SidePanel of
// twake-tasks), which twake-mui does not have. This is its peek, without the
// full page view nor the task's own parts (sub-tasks stacked over their
// parent, unsaved edits).
import { Box, styled, useMediaQuery, useTheme } from '@linagora/twake-mui'
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'

/**
 * Where an item opens: over the content, beside the sidebar and under the
 * top bar, which stay in reach. The frame of the app puts a `PanelHost` there
 * and provides it.
 */
export const PanelHostContext = createContext<HTMLElement | null>(null)

/** The box a panel opens in: the content it covers is its parent. */
export const PanelHost = styled('div')(({ theme }) => ({
  position: 'absolute',
  inset: 0,
  zIndex: theme.zIndex.appBar,
  overflow: 'hidden',
  borderRadius: 'inherit',
  pointerEvents: 'none',
  '& > *': { pointerEvents: 'auto' }
}))

const CONTROLS =
  'button, a, input, textarea, select, label, [role="button"], [contenteditable]'

function inField(element: Element | null): boolean {
  return element?.matches('input, textarea, [contenteditable]') ?? false
}

function inPeek(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-peek]') !== null
}

// In a field, Escape only leaves it; the next Escape closes the panel.
function closeOnEscape(
  event: ReactKeyboardEvent<HTMLElement>,
  onClose: () => void
): void {
  if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
  event.stopPropagation()
  const target = event.target instanceof Element ? event.target : null
  if (!inField(target)) {
    onClose()
    return
  }
  event.currentTarget.focus()
}

// The panel takes the focus, and gives it back on close to where it was,
// unless another item clicked beside the peek has it and opens there.
function useFocusWhileOpen(
  host: HTMLElement | null
): RefObject<HTMLElement | null> {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!host) return
    const opener = document.activeElement
    const panel = ref.current
    panel?.focus()
    return () => {
      const now = document.activeElement
      if (now && now !== document.body && !panel?.contains(now)) return
      if (opener instanceof HTMLElement && opener !== document.body)
        opener.focus()
    }
  }, [host])
  return ref
}

/**
 * The page beside a peek stays in use: a click there closes the peek, unless
 * it hits a control (another item opens in its place), and so does Escape.
 */
function usePageBesidePeek(
  page: HTMLElement | null | undefined,
  onClose: () => void
): void {
  useEffect(() => {
    if (!page) return
    // Captured, so that it comes before the page's own handlers.
    const click = (event: MouseEvent) => {
      if (inPeek(event.target)) return
      if (!(event.target instanceof Element && event.target.closest(CONTROLS)))
        onClose()
    }
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || inPeek(event.target)) return
      if (!inField(document.activeElement)) onClose()
    }
    page.addEventListener('click', click, true)
    page.addEventListener('keydown', key)
    return () => {
      page.removeEventListener('click', click, true)
      page.removeEventListener('keydown', key)
    }
  }, [page, onClose])
}

const PEEK_WIDTH = 'clamp(480px, 36vw, 560px)'

export interface SidePanelProps {
  /** Accessible name of the panel */
  label: string
  onClose: () => void
  /** The pinned header: the title, then the actions */
  header: ReactNode
  /** What must be read first, under the header */
  lead: ReactNode
  /** Set apart between the lead and the content, as the properties of a task */
  aside?: ReactNode
  children?: ReactNode
  'data-testid'?: string
}

/** An open item: its header pinned at the top, then its lead, aside and content. */
export function SidePanel({
  label,
  onClose,
  header,
  lead,
  aside,
  children,
  ...rest
}: SidePanelProps): ReactElement | null {
  const host = useContext(PanelHostContext)
  const focused = useFocusWhileOpen(host)
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('md'))
  usePageBesidePeek(phone ? null : host?.parentElement, onClose)
  if (!host) return null

  const hasAside = aside !== undefined && aside !== null && aside !== false
  const section = {
    minWidth: 0,
    px: { xs: 2, sm: 3 },
    py: 2,
    display: 'flex',
    flexDirection: 'column',
    gap: 3
  }
  return createPortal(
    <Box
      ref={focused}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      data-peek=""
      data-testid={rest['data-testid']}
      onKeyDown={event => {
        closeOnEscape(event, onClose)
      }}
      sx={{
        position: 'absolute',
        inset: 0,
        left: { md: 'auto' },
        width: { md: PEEK_WIDTH },
        boxShadow: {
          md: '-12px 0 32px rgb(0 0 0 / 0.2), -1px 0 0 rgb(0 0 0 / 0.08)'
        },
        overflowY: 'auto',
        scrollbarWidth: 'none',
        bgcolor: 'background.paper',
        outline: 'none'
      }}
    >
      {/* Pinned, so that Close stays in reach while the panel scrolls */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.5,
          minHeight: { xs: 56, md: 72 },
          px: { xs: 2, sm: 3 },
          py: 1,
          borderBottom: 1,
          borderColor: 'divider',
          position: 'sticky',
          top: 0,
          zIndex: 2,
          bgcolor: 'background.paper'
        }}
      >
        {header}
      </Box>
      <Box sx={{ ...section, pb: 0 }}>{lead}</Box>
      {hasAside && (
        <Box
          component="aside"
          sx={{ ...section, borderBottom: 1, borderColor: 'divider' }}
        >
          {aside}
        </Box>
      )}
      <Box sx={section}>{children}</Box>
    </Box>,
    host
  )
}

/**
 * Takes the room left in the header, pushing what follows to its end; a title
 * in it wraps rather than pushing the actions out.
 */
export const Grow = styled('div')({ flex: 1, minWidth: 0 })
