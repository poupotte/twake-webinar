import {
  Alert,
  Autocomplete,
  Avatar,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemAvatar,
  ListItemText,
  ListSubheader,
  TextField,
  Typography
} from '@linagora/twake-mui'
import { useId, useState, type ReactElement } from 'react'

import { initials, type Person, type RoomDetails } from '@/domain/room'
import { useT } from '@/ui/i18n/useI18n'
import { usePeople } from '@/ui/queries/account'
import {
  useRemoveInvite,
  useShareRoom,
  useUnshareRoom
} from '@/ui/queries/rooms'

/** Who the room is shared with, and the search to share it with more people. */
export function ShareDialog({
  room,
  open,
  onClose
}: {
  room: RoomDetails
  open: boolean
  onClose: () => void
}): ReactElement {
  const t = useT()
  const titleId = useId()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<(Person | string)[]>([])
  const people = usePeople(query, open)
  const share = useShareRoom(room.friendlyId, () => {
    setPicked([])
  })
  const unshare = useUnshareRoom(room.friendlyId)
  const uninvite = useRemoveInvite(room.friendlyId)
  const known = new Set([
    ...room.members.map(member => member.email),
    ...room.invites
  ])
  const options = (people.data ?? []).filter(person => !known.has(person.email))
  const emailOf = (value: Person | string) =>
    typeof value === 'string' ? value.trim() : value.email
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="medium"
      aria-labelledby={titleId}
    >
      <DialogTitle id={titleId}>
        {t('share.title', { name: room.name })}
      </DialogTitle>
      <DialogContent>
        <div className="u-flex u-flex-items-start u-mt-half">
          <Autocomplete
            multiple
            freeSolo
            fullWidth
            options={options}
            value={picked}
            filterOptions={list => list}
            getOptionLabel={option =>
              typeof option === 'string'
                ? option
                : option.name
                  ? `${option.name} <${option.email}>`
                  : option.email
            }
            onInputChange={(_event, value) => {
              setQuery(value)
            }}
            onChange={(_event, value) => {
              setPicked(value)
            }}
            renderInput={params => (
              <TextField
                {...params}
                label={t('share.search')}
                helperText={t('share.help')}
              />
            )}
          />
          <Button
            variant="contained"
            size="large"
            className="u-ml-1 u-flex-shrink-0"
            disabled={picked.length === 0 || share.isPending}
            onClick={() => {
              share.mutate(picked.map(emailOf).filter(Boolean))
            }}
          >
            {t('share.add')}
          </Button>
        </div>
        {share.isError && (
          <Alert severity="error" role="alert" className="u-mt-1">
            {t('app.error')}
          </Alert>
        )}
        <List
          data-testid="members"
          subheader={
            <ListSubheader disableSticky>{t('share.members')}</ListSubheader>
          }
        >
          <ListItem>
            <ListItemAvatar>
              <Avatar>{initials(room.owner)}</Avatar>
            </ListItemAvatar>
            <ListItemText
              primary={room.owner.name ?? room.owner.email}
              secondary={room.owner.email}
            />
            <Typography variant="body2" color="text.secondary">
              {t('share.owner')}
            </Typography>
          </ListItem>
          {room.members.map(member => (
            <ListItem key={member.email}>
              <ListItemAvatar>
                <Avatar>{initials(member)}</Avatar>
              </ListItemAvatar>
              <ListItemText
                primary={member.name ?? member.email}
                secondary={member.email}
              />
              {member.userId && (
                <Button
                  variant="outlined"
                  size="small"
                  onClick={() => {
                    unshare.mutate(member.userId ?? '')
                  }}
                  aria-label={t('share.removeWho', {
                    name: member.name ?? member.email
                  })}
                >
                  {t('common.remove')}
                </Button>
              )}
            </ListItem>
          ))}
          {room.invites.map(email => (
            <ListItem key={email}>
              <ListItemAvatar>
                <Avatar>{initials({ name: null, email })}</Avatar>
              </ListItemAvatar>
              <ListItemText primary={email} secondary={t('share.invited')} />
              <Button
                variant="outlined"
                size="small"
                onClick={() => {
                  uninvite.mutate(email)
                }}
                aria-label={t('share.removeWho', { name: email })}
              >
                {t('common.remove')}
              </Button>
            </ListItem>
          ))}
        </List>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose}>
          {t('common.close')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
