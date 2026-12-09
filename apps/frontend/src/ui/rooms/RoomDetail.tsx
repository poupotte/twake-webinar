import { Copy, Cross, Icon, Pen, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Chip,
  IconButton,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { ApiError } from '@/application/api'
import type { RoomDetails } from '@/domain/room'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { RowMenu, type RowMenuItem } from '@/ds/RowMenu/RowMenu'
import { formatDate, useLang, useT } from '@/ui/i18n/useI18n'
import {
  useDeleteRoom,
  useRenameRoom,
  useStartMeeting
} from '@/ui/queries/rooms'
import { RenameDialog } from '@/ui/rooms/RenameDialog'
import { joinLink, useCopyLink } from '@/ui/rooms/roomLink'
import { RoomPresentation } from '@/ui/rooms/RoomPresentation'
import { RoomRecordings } from '@/ui/rooms/RoomRecordings'
import { RoomSettingsList } from '@/ui/rooms/RoomSettingsList'
import { RoomSharing } from '@/ui/rooms/RoomSharing'

/** The room as the panel next to the list shows it. */
export function RoomDetail({
  room,
  closeTo
}: {
  room: RoomDetails
  closeTo: string
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const navigate = useNavigate()
  const copyLink = useCopyLink()
  const start = useStartMeeting()
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const manage = room.access !== 'shared'
  const rename = useRenameRoom(room.friendlyId, () => {
    setRenaming(false)
  })
  const remove = useDeleteRoom(() => void navigate(closeTo))
  const blocked =
    start.error instanceof ApiError &&
    start.error.code === 'organization_blocked'
  const menu: RowMenuItem[] = manage
    ? [
        {
          label: t('common.rename'),
          icon: Pen,
          onClick: () => {
            setRenaming(true)
          }
        },
        {
          label: t('room.delete'),
          icon: Trash,
          danger: true,
          onClick: () => {
            setDeleting(true)
          }
        }
      ]
    : []
  return (
    <article data-testid="room-detail">
      <div className="u-flex u-flex-items-start">
        <Typography
          variant="h4"
          component="h2"
          className="u-flex-grow-1 u-breakword"
          data-testid="room-title"
        >
          {room.name}
        </Typography>
        <RowMenu
          label={t('common.moreActions', { name: room.name })}
          items={menu}
          data-testid="room-menu"
        />
        <Tooltip title={t('common.close')}>
          <IconButton
            aria-label={t('common.close')}
            onClick={() => void navigate(closeTo)}
          >
            <Icon icon={Cross} />
          </IconButton>
        </Tooltip>
      </div>
      <div className="u-flex u-flex-items-center u-flex-wrap u-mt-half">
        {room.online ? (
          <Chip
            color="success"
            size="small"
            className="u-mr-half"
            label={
              room.participants !== null
                ? `${t('rooms.online')} · ${t('room.participants', { smart_count: room.participants })}`
                : t('rooms.online')
            }
          />
        ) : (
          <Typography
            variant="body2"
            color="text.secondary"
            className="u-mr-half"
          >
            {room.lastSession
              ? t('rooms.lastSession', {
                  date: formatDate(room.lastSession, lang)
                })
              : t('rooms.noSession')}
          </Typography>
        )}
        {room.access !== 'owner' && (
          <Typography variant="body2" color="text.secondary">
            {t('room.owner', { name: room.owner.name ?? room.owner.email })}
          </Typography>
        )}
      </div>
      <div className="u-flex u-flex-items-center u-flex-wrap u-mt-1">
        <Button
          variant="contained"
          size="large"
          className="u-mr-half"
          disabled={start.isPending}
          onClick={() => {
            start.mutate(room.friendlyId)
          }}
          data-testid="start-meeting"
        >
          {start.isPending
            ? t('room.starting')
            : room.online
              ? t('room.join')
              : t('room.start')}
        </Button>
        <Button
          variant="outlined"
          size="large"
          startIcon={<Icon icon={Copy} />}
          onClick={() => {
            copyLink(room.friendlyId)
          }}
        >
          {t('rooms.copy')}
        </Button>
      </div>
      <Typography
        variant="caption"
        color="text.secondary"
        component="p"
        className="u-mt-half u-breakword"
        data-testid="join-link"
      >
        {joinLink(room.friendlyId)}
      </Typography>
      {blocked && (
        <Alert severity="error" role="alert" className="u-mt-1">
          {t('room.blocked')}
        </Alert>
      )}
      {start.isError && !blocked && (
        <Alert severity="error" role="alert" className="u-mt-1">
          {t('app.error')}
        </Alert>
      )}
      {manage && <RoomSharing room={room} />}
      <RoomPresentation room={room} manage={manage} />
      <RoomRecordings room={room} />
      {manage && <RoomSettingsList room={room} />}
      <RenameDialog
        open={renaming}
        title={t('room.renameTitle')}
        label={t('rooms.name')}
        initial={room.name}
        pending={rename.isPending}
        failed={rename.isError}
        onSubmit={name => {
          rename.mutate(name)
        }}
        onClose={() => {
          setRenaming(false)
        }}
      />
      <ConfirmDialog
        open={deleting}
        danger
        title={t('room.delete')}
        text={t('room.deleteConfirm', { name: room.name })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          remove.mutate(room.friendlyId)
        }}
        onClose={() => {
          setDeleting(false)
        }}
      />
    </article>
  )
}
