import { Home, Icon, Trash } from '@linagora/twake-icons'
import {
  Chip,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  ListSkeleton,
  TextField,
  Typography
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'
import { Link as RouterLink } from 'react-router'

import type { Room } from '@/domain/room'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { ListItemLink } from '@/ds/ListItemLink/ListItemLink'
import { RowMenu } from '@/ds/RowMenu/RowMenu'
import { AdminView } from '@/ui/admin/AdminView'
import { formatDate, useLang, useT } from '@/ui/i18n/useI18n'
import { useAdminDeleteRoom, useAdminRooms } from '@/ui/queries/admin'

function AdminRoomRow({
  room,
  onDelete
}: {
  room: Room
  onDelete: () => void
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const [deleting, setDeleting] = useState(false)
  const status = room.online
    ? null
    : room.lastSession
      ? formatDate(room.lastSession, lang)
      : t('rooms.noSession')
  return (
    <ListItem disablePadding divider data-testid="admin-room-row">
      <ListItemLink component={RouterLink} to={`/rooms/${room.friendlyId}`}>
        <ListItemIcon>
          <Icon icon={Home} />
        </ListItemIcon>
        <ListItemText
          primary={
            <span className="u-flex u-flex-items-center">
              <span className="u-ellipsis">{room.name}</span>
              {room.online && (
                <Chip
                  size="small"
                  color="success"
                  label={t('rooms.online')}
                  className="u-ml-half"
                />
              )}
            </span>
          }
          secondary={[
            room.owner.name ?? room.owner.email,
            room.friendlyId,
            status
          ]
            .filter(Boolean)
            .join(' · ')}
        />
      </ListItemLink>
      <RowMenu
        label={t('common.moreActions', { name: room.name })}
        items={[
          {
            label: t('room.delete'),
            icon: Trash,
            danger: true,
            onClick: () => {
              setDeleting(true)
            }
          }
        ]}
      />
      <ConfirmDialog
        open={deleting}
        danger
        title={t('room.delete')}
        text={t('room.deleteConfirm', { name: room.name })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={onDelete}
        onClose={() => {
          setDeleting(false)
        }}
      />
    </ListItem>
  )
}

export function RoomsAdmin(): ReactElement {
  const t = useT()
  const [q, setQ] = useState('')
  const rooms = useAdminRooms(q)
  const remove = useAdminDeleteRoom()
  return (
    <AdminView
      section="rooms"
      search={
        <TextField
          size="small"
          type="search"
          label={t('rooms.search')}
          value={q}
          onChange={event => {
            setQ(event.target.value)
          }}
        />
      }
    >
      {rooms.isPending && <ListSkeleton count={4} />}
      {rooms.data?.length === 0 && (
        <Typography color="text.secondary">{t('rooms.noMatch')}</Typography>
      )}
      {rooms.data && (
        <List disablePadding data-testid="admin-rooms">
          {rooms.data.map(room => (
            <AdminRoomRow
              key={room.id}
              room={room}
              onDelete={() => {
                remove.mutate(room.friendlyId)
              }}
            />
          ))}
        </List>
      )}
    </AdminView>
  )
}
