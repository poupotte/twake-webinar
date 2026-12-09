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
import { useNavigate } from 'react-router'

import { ApiError } from '@/application/api'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { useCreateRoom } from '@/ui/queries/rooms'

export function NewRoomDialog({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}): ReactElement {
  const t = useT()
  const me = useMe()
  const titleId = useId()
  const input = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const create = useCreateRoom(room => {
    setName('')
    onClose()
    void navigate(`/rooms/${room.friendlyId}`)
  })
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (name.trim()) create.mutate(name)
  }
  const limitReached =
    create.error instanceof ApiError && create.error.code === 'room_limit'
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="small"
      aria-labelledby={titleId}
      slotProps={{ transition: { onEntered: () => input.current?.focus() } }}
    >
      <form onSubmit={submit}>
        <DialogTitle id={titleId}>{t('rooms.new')}</DialogTitle>
        <DialogContent>
          <TextField
            inputRef={input}
            fullWidth
            margin="dense"
            label={t('rooms.name')}
            value={name}
            onChange={event => {
              setName(event.target.value)
            }}
            slotProps={{ htmlInput: { maxLength: 255 } }}
          />
          {limitReached && (
            <Alert severity="warning" className="u-mt-1">
              {t('rooms.limit', { count: me.data?.limits.roomLimit ?? 0 })}
            </Alert>
          )}
          {create.isError && !limitReached && (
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
            disabled={!name.trim() || create.isPending}
          >
            {t('rooms.create')}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
