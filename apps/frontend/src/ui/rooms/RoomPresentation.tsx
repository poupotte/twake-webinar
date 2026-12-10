import { Drive, FileTypePdf, Icon, Trash, Upload } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Typography,
  useAlert,
  useColorScheme
} from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import {
  PRESENTATION_MAX_BYTES,
  PRESENTATION_TYPES,
  type RoomDetails
} from '@/domain/room'
import { FramedDialog } from '@/ds/FramedDialog/FramedDialog'
import { useDrivePicker } from '@/ui/drive/useDrivePicker'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import {
  useRemovePresentation,
  useUploadPresentation
} from '@/ui/queries/rooms'
import { DetailSection } from '@/ui/rooms/DetailSection'

/**
 * The document the meeting opens with, to upload from the computer or to
 * pick in Drive, or to remove
 */
export function RoomPresentation({
  room,
  manage
}: {
  room: RoomDetails
  manage: boolean
}): ReactElement {
  const t = useT()
  const me = useMe()
  const upload = useUploadPresentation(room.friendlyId)
  const remove = useRemovePresentation(room.friendlyId)
  const allowed = me.data?.limits.presentationUpload !== false
  const { showAlert } = useAlert()
  const { colorScheme } = useColorScheme()
  const picker = useDrivePicker({
    options: {
      label: t('presentation.drive.use'),
      accept: [...PRESENTATION_TYPES],
      maxFileSize: PRESENTATION_MAX_BYTES,
      theme: colorScheme === 'dark' ? 'dark' : 'light'
    },
    frameTitle: t('presentation.drive.title'),
    onFile: file => {
      upload.mutate(file)
    },
    onError: () => {
      showAlert({ message: t('presentation.drive.failed'), severity: 'error' })
    }
  })
  const { state } = picker
  return (
    <DetailSection title={t('presentation.title')}>
      {!allowed ? (
        <Typography variant="body2" color="text.secondary">
          {t('presentation.disabled')}
        </Typography>
      ) : room.presentation ? (
        <List disablePadding>
          <ListItem
            disableGutters
            secondaryAction={
              manage || room.access === 'shared' ? (
                <Tooltip title={t('presentation.remove')}>
                  <IconButton
                    aria-label={t('presentation.remove')}
                    onClick={() => {
                      remove.mutate()
                    }}
                  >
                    <Icon icon={Trash} />
                  </IconButton>
                </Tooltip>
              ) : null
            }
          >
            <ListItemIcon>
              <Icon icon={FileTypePdf} />
            </ListItemIcon>
            <ListItemText
              primary={room.presentation.filename}
              slotProps={{
                primary: { 'data-testid': 'presentation-name' } as object
              }}
            />
          </ListItem>
        </List>
      ) : (
        <div className="u-flex u-flex-wrap u-flex-items-center">
          <Button
            variant="outlined"
            size="small"
            component="label"
            startIcon={<Icon icon={Upload} />}
            loading={upload.isPending && !picker.downloading}
            loadingPosition="start"
            className="u-mr-half"
          >
            {t('presentation.upload')}
            <input
              hidden
              type="file"
              data-testid="presentation-input"
              accept=".pdf,.ppt,.pptx,.odp,.png,.jpg,.jpeg"
              onChange={event => {
                const file = event.target.files?.[0]
                if (file) upload.mutate(file)
                event.target.value = ''
              }}
            />
          </Button>
          {picker.isAvailable && (
            <Button
              variant="outlined"
              size="small"
              aria-haspopup="dialog"
              startIcon={<Icon icon={Drive} />}
              loading={picker.downloading}
              loadingPosition="start"
              onClick={picker.open}
              data-testid="presentation-drive"
            >
              {t('presentation.drive.open')}
            </Button>
          )}
        </div>
      )}
      <FramedDialog
        open={state.status !== 'closed'}
        title={t('presentation.drive.title')}
        frameContainerRef={picker.frameContainerRef}
        isReady={state.status === 'open' && state.isReady}
        loadingLabel={t('presentation.drive.loading')}
        closeLabel={t('common.close')}
        onClose={picker.close}
        message={
          state.status === 'failed' ? (
            <>
              <Typography>{t('presentation.drive.error')}</Typography>
              <Button variant="outlined" onClick={picker.open}>
                {t('presentation.drive.retry')}
              </Button>
            </>
          ) : undefined
        }
        data-testid="drive-picker"
      />
      {upload.isError && (
        <Alert severity="error" role="alert" className="u-mt-half">
          {t('app.error')}
        </Alert>
      )}
    </DetailSection>
  )
}
