import { Copy, Cross, Icon, Pen, Trash } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import { useCallback, useState, type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { ApiError } from '@/application/api'
import type { RoomDetails } from '@/domain/room'
import { ConfirmDialog } from '@/ds/ConfirmDialog/ConfirmDialog'
import { RowMenu, type RowMenuItem } from '@/ds/RowMenu/RowMenu'
import { Grow, SidePanel } from '@/ds/SidePanel/SidePanel'
import { formatDate, useLang, useT } from '@/ui/i18n/useI18n'
import {
  useDeleteRoom,
  useRenameRoom,
  useRoom,
  useStartMeeting
} from '@/ui/queries/rooms'
import { RenameDialog } from '@/ui/rooms/RenameDialog'
import { joinLink, useCopyLink } from '@/ui/rooms/roomLink'
import { RoomPresentation } from '@/ui/rooms/RoomPresentation'
import { RoomRecordings } from '@/ui/rooms/RoomRecordings'
import { RoomSettingsList } from '@/ui/rooms/RoomSettingsList'
import { RoomSharing } from '@/ui/rooms/RoomSharing'

/**
 * `?panel=full` opens the room over the whole content, so that a copied link
 * opens it the same way; without it, the room opens in a peek beside the list.
 */
function useExpandedPanel(): [boolean, (expanded: boolean) => void] {
  const [params, setParams] = useSearchParams()
  const expand = (expanded: boolean) => {
    setParams(
      current => {
        const next = new URLSearchParams(current)
        if (expanded) next.set('panel', 'full')
        else next.delete('panel')
        return next
      },
      { replace: true }
    )
  }
  return [params.get('panel') === 'full', expand]
}

/**
 * The room opened from the list, as Twake Project opens a task: in a peek
 * beside the list, or over the whole content.
 */
export function RoomPanel({
  friendlyId,
  closeTo
}: {
  friendlyId: string
  closeTo: string
}): ReactElement | null {
  const t = useT()
  const navigate = useNavigate()
  const room = useRoom(friendlyId)
  const [expanded, expand] = useExpandedPanel()
  const close = useCallback(() => void navigate(closeTo), [navigate, closeTo])
  const frame = {
    onClose: close,
    expanded,
    onExpand: expand,
    expandLabel: t('room.expand'),
    peekLabel: t('room.peek'),
    'data-testid': 'room-detail'
  }
  if (room.isSuccess)
    return <RoomDetail room={room.data} frame={frame} onClose={close} />
  return (
    <SidePanel
      {...frame}
      label={t('room.detail')}
      header={
        <>
          <Grow />
          <CloseButton onClose={close} />
        </>
      }
      lead={
        room.isPending ? (
          <CircularProgress aria-label={t('app.loading')} />
        ) : (
          <Alert severity="error" role="alert">
            {room.error instanceof ApiError && room.error.status === 404
              ? t('app.notFound')
              : t('app.error')}
          </Alert>
        )
      }
    />
  )
}

function CloseButton({ onClose }: { onClose: () => void }): ReactElement {
  const t = useT()
  return (
    <Tooltip title={t('common.close')}>
      <IconButton size="small" aria-label={t('common.close')} onClick={onClose}>
        <Icon icon={Cross} />
      </IconButton>
    </Tooltip>
  )
}

type PanelFrame = Omit<
  Parameters<typeof SidePanel>[0],
  'label' | 'header' | 'lead' | 'aside' | 'children'
>

function RoomDetail({
  room,
  frame,
  onClose
}: {
  room: RoomDetails
  frame: PanelFrame
  onClose: () => void
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const copyLink = useCopyLink()
  const start = useStartMeeting()
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const manage = room.access !== 'shared'
  const rename = useRenameRoom(room.friendlyId, () => {
    setRenaming(false)
  })
  const remove = useDeleteRoom(onClose)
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
    <SidePanel
      {...frame}
      label={room.name}
      header={
        <>
          <Grow />
          <Tooltip title={t('rooms.copy')}>
            <IconButton
              size="small"
              aria-label={t('rooms.copy')}
              onClick={() => {
                copyLink(room.friendlyId)
              }}
            >
              <Icon icon={Copy} />
            </IconButton>
          </Tooltip>
          <RowMenu
            label={t('common.moreActions', { name: room.name })}
            items={menu}
            data-testid="room-menu"
          />
          <CloseButton onClose={onClose} />
        </>
      }
      lead={
        <div>
          <Typography
            variant="h4"
            component="h2"
            className="u-breakword"
            data-testid="room-title"
          >
            {room.name}
          </Typography>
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
          <Button
            variant="contained"
            size="large"
            className="u-mt-1"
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
        </div>
      }
      aside={
        manage && (
          <>
            <RoomSharing room={room} />
            <RoomSettingsList room={room} />
          </>
        )
      }
    >
      <RoomPresentation room={room} manage={manage} />
      <RoomRecordings room={room} />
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
    </SidePanel>
  )
}
