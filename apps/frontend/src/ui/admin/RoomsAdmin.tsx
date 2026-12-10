import { Icon, Peoples, Trash } from '@linagora/twake-icons'
import {
  Chip,
  Empty,
  Link,
  ListSkeleton,
  Typography
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'
import { Link as RouterLink } from 'react-router'

import type { Room } from '@/domain/room'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import {
  NAME_MAX_WIDTH,
  DataTable,
  DataTableCell,
  DataTableRow,
  MenuCell
} from '@/ds/DataTable/DataTable'
import { RowMenu } from '@/ds/RowMenu/RowMenu'
import { AdminView } from '@/ui/admin/AdminView'
import { useT } from '@/ui/i18n/useI18n'
import { useAdminDeleteRoom, useAdminRooms } from '@/ui/queries/admin'
import { ListSearch } from '@/ui/shell/ListSearch'
import { ShortDate } from '@/ui/shell/ShortDate'

/** A room of the organization: its name opens it, as its owner would. */
function AdminRoomRow({
  room,
  onDelete
}: {
  room: Room
  onDelete: () => void
}): ReactElement {
  const t = useT()
  const [deleting, setDeleting] = useState(false)
  return (
    <DataTableRow hover data-testid="admin-room-row">
      <DataTableCell>
        <div className="u-flex u-flex-items-center">
          <Icon className="u-mr-1 u-flex-shrink-0" icon={Peoples} />
          <Link
            component={RouterLink}
            to={`/rooms/${room.friendlyId}`}
            color="inherit"
            underline="hover"
            className="u-ellipsis"
          >
            {room.name}
          </Link>
        </div>
      </DataTableCell>
      <DataTableCell>
        <Typography variant="body2" color="textSecondary" noWrap>
          {room.owner.name ?? room.owner.email}
        </Typography>
      </DataTableCell>
      <DataTableCell>
        {room.online ? (
          <Chip size="small" color="success" label={t('rooms.online')} />
        ) : room.lastSession ? (
          <ShortDate value={room.lastSession} />
        ) : (
          <Typography variant="body2" color="textSecondary" noWrap>
            {t('rooms.noSession')}
          </Typography>
        )}
      </DataTableCell>
      <MenuCell>
        <RowMenu
          label={t('common.moreActions', { name: room.name })}
          sections={[
            [
              {
                label: t('room.delete'),
                icon: Trash,
                danger: true,
                onClick: () => {
                  setDeleting(true)
                }
              }
            ]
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
      </MenuCell>
    </DataTableRow>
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
        <ListSearch label={t('rooms.search')} value={q} onChange={setQ} />
      }
    >
      {rooms.isPending && <ListSkeleton count={4} />}
      {rooms.data?.length === 0 && (
        <Empty iconLook="tile" icon={Peoples} title={t('rooms.noMatch')} />
      )}
      {rooms.data && rooms.data.length > 0 && (
        <div data-testid="admin-rooms">
          <DataTable
            columns={[
              {
                id: 'name',
                label: t('rooms.columns.name'),
                maxWidth: NAME_MAX_WIDTH
              },
              {
                id: 'owner',
                label: t('rooms.columns.owner'),
                width: '14rem',
                wideOnly: true
              },
              {
                id: 'lastSession',
                label: t('rooms.columns.lastSession'),
                width: '10rem'
              },
              { id: 'menu', width: '3.5rem' }
            ]}
          >
            {rooms.data.map(room => (
              <AdminRoomRow
                key={room.id}
                room={room}
                onDelete={() => {
                  remove.mutate(room.friendlyId)
                }}
              />
            ))}
          </DataTable>
        </div>
      )}
    </AdminView>
  )
}
