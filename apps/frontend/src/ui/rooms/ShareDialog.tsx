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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Person, RoomDetails } from '@twake-bbb/api-contract'
import { useId, useState, type ReactElement } from 'react'

import { useT } from '@/App'
import { api } from '@/session'

export function initials(person: {
  name: string | null
  email: string
}): string {
  let source = person.email
  const name = person.name?.trim()
  if (name) source = name
  const parts = source.split(/[\s@.]+/).filter(Boolean)
  return parts
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('')
}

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
  const client = useQueryClient()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<(Person | string)[]>([])
  const people = useQuery({
    queryKey: ['people', query],
    queryFn: () =>
      api<{ people: Person[] }>(`/api/people?q=${encodeURIComponent(query)}`),
    enabled: open
  })
  const refresh = () =>
    client.invalidateQueries({ queryKey: ['room', room.friendlyId] })
  const share = useMutation({
    mutationFn: (emails: string[]) =>
      api(`/api/rooms/${room.friendlyId}/members`, {
        method: 'POST',
        json: { emails }
      }),
    onSuccess: () => {
      setPicked([])
    },
    onSettled: refresh
  })
  const unshare = useMutation({
    mutationFn: (userId: string) =>
      api(`/api/rooms/${room.friendlyId}/members/${userId}`, {
        method: 'DELETE'
      }),
    onSettled: refresh
  })
  const uninvite = useMutation({
    mutationFn: (email: string) =>
      api(
        `/api/rooms/${room.friendlyId}/invites/${encodeURIComponent(email)}`,
        { method: 'DELETE' }
      ),
    onSettled: refresh
  })
  const known = new Set([
    ...room.members.map(member => member.email),
    ...room.invites
  ])
  const options = (people.data?.people ?? []).filter(
    person => !known.has(person.email)
  )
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
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  )
}
