// A dialog holding another application in a frame, such as the picker of
// Twake Drive: named for screen readers, a progress indicator until the
// framed page says it is ready, a message instead of the frame when it
// cannot open, full screen on phones. The framed page draws its own header
// and close button; Escape closes the dialog. Reduced from Twake Mail's.
// Upstream candidate: twake-mui's Dialog has no such variant, and Mail,
// Calendar and Chat each embed the Drive picker.
import { Cross, Icon } from '@linagora/twake-icons'
import {
  Box,
  CircularProgress,
  Dialog,
  IconButton,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'
import type { ReactElement, ReactNode } from 'react'

/** As Twake Mail: 900 × 800, never larger than the screen */
const FRAME_SX = {
  position: 'relative',
  flex: '0 1 auto',
  minHeight: 0,
  width: 900,
  height: 800,
  maxWidth: '100% !important',
  maxHeight: '100% !important',
  '& iframe': { display: 'block', width: '100%', height: '100%', border: 0 },
  '@media (prefers-reduced-motion: reduce)': {
    transition: 'none !important'
  }
} as const

const PHONE_FRAME_SX = {
  ...FRAME_SX,
  flex: 1,
  width: 'auto !important',
  height: 'auto !important'
} as const

const PAPER_SX = {
  display: 'flex',
  flexDirection: 'column',
  '&&': {
    m: 2,
    width: 'auto',
    height: 'auto',
    maxWidth: 'calc(100% - 32px)',
    maxHeight: 'calc(100% - 32px)'
  }
} as const

const OVERLAY_SX = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 2,
  p: 3,
  bgcolor: 'background.paper',
  textAlign: 'center'
} as const

export interface FramedDialogProps {
  open: boolean
  /** Name of the dialog for screen readers */
  title: string
  /** Gets the box the frame goes in, null once it is gone */
  frameContainerRef: (element: HTMLElement | null) => void
  /** The framed page said it is ready: the progress indicator goes */
  isReady: boolean
  loadingLabel: string
  closeLabel: string
  onClose: () => void
  /** Shown instead of the frame: an error and its actions */
  message?: ReactNode
  'data-testid'?: string
}

export function FramedDialog({
  open,
  title,
  frameContainerRef,
  isReady,
  loadingLabel,
  closeLabel,
  onClose,
  message,
  ...rest
}: FramedDialogProps): ReactElement {
  const theme = useTheme()
  const phone = useMediaQuery(theme.breakpoints.down('sm'))
  // Until the page is ready, or instead of it, the dialog has its own close button
  const ownClose = message !== undefined || !isReady
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen={phone}
      slotProps={{
        // The paper is the element of role dialog
        paper: { 'aria-label': title, sx: phone ? undefined : PAPER_SX }
      }}
      data-testid={rest['data-testid']}
    >
      <Box ref={frameContainerRef} sx={phone ? PHONE_FRAME_SX : FRAME_SX}>
        {(message !== undefined || !isReady) && (
          <Box sx={OVERLAY_SX}>
            {message ?? (
              <>
                <CircularProgress aria-hidden />
                <Typography role="status">{loadingLabel}</Typography>
              </>
            )}
          </Box>
        )}
        {ownClose && (
          <Tooltip title={closeLabel}>
            <IconButton
              aria-label={closeLabel}
              onClick={onClose}
              sx={{ position: 'absolute', top: 8, right: 8, zIndex: 1 }}
            >
              <Icon icon={Cross} />
            </IconButton>
          </Tooltip>
        )}
      </Box>
    </Dialog>
  )
}
