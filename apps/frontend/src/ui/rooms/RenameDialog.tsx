import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'
import {
  useId,
  useRef,
  useState,
  type SubmitEvent,
  type ReactElement
} from 'react'

import { useT } from '@/ui/i18n/useI18n'

/** Asks for a new name; the caller saves it. */
export function RenameDialog({
  open,
  title,
  label,
  initial,
  pending,
  failed,
  onSubmit,
  onClose
}: {
  open: boolean
  title: string
  label: string
  initial: string
  pending: boolean
  failed: boolean
  onSubmit: (name: string) => void
  onClose: () => void
}): ReactElement {
  const t = useT()
  const titleId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initial)
  // Each opening starts from the current name.
  const [openedFor, setOpenedFor] = useState({ open, initial })
  if (open !== openedFor.open || initial !== openedFor.initial) {
    setOpenedFor({ open, initial })
    if (open) setName(initial)
  }
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (name.trim()) onSubmit(name.trim())
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="small"
      aria-labelledby={titleId}
      slotProps={{ transition: { onEntered: () => input.current?.focus() } }}
    >
      <form onSubmit={submit}>
        <DialogTitle id={titleId}>{title}</DialogTitle>
        <DialogContent>
          <TextField
            inputRef={input}
            fullWidth
            margin="dense"
            label={label}
            value={name}
            onChange={event => {
              setName(event.target.value)
            }}
            slotProps={{ htmlInput: { maxLength: 255 } }}
          />
          {failed && (
            <Alert severity="error" role="alert" className="u-mt-1">
              {t('app.error')}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={!name.trim() || pending}
          >
            {t('common.rename')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
