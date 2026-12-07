import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from '@linagora/twake-mui'
import { useEffect, useId, useState, type FormEvent, type ReactElement } from 'react'

import { useT } from '@/App'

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
  const [name, setName] = useState(initial)
  useEffect(() => {
    if (open) setName(initial)
  }, [open, initial])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (name.trim()) onSubmit(name.trim())
  }
  return (
    <Dialog open={open} onClose={onClose} size="small" aria-labelledby={titleId}>
      <form onSubmit={submit}>
        <DialogTitle id={titleId}>{title}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            fullWidth
            margin="dense"
            label={label}
            value={name}
            onChange={event => setName(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 255 } }}
          />
          {failed && (
            <Alert severity="error" role="alert" className="u-mt-1">
              {t('app.error')}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="contained" disabled={!name.trim() || pending}>
            {t('common.rename')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
