import { FileTypePdf, Icon, Trash, Upload } from '@linagora/twake-icons'
import {
  Alert,
  Button,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Typography
} from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import type { RoomDetails } from '@/domain/room'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import {
  useRemovePresentation,
  useUploadPresentation
} from '@/ui/queries/rooms'
import { DetailSection } from '@/ui/rooms/DetailSection'

/** The document the meeting opens with, to upload or remove */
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
        <Button
          variant="outlined"
          size="small"
          component="label"
          startIcon={<Icon icon={Upload} />}
          loading={upload.isPending}
          loadingPosition="start"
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
      )}
      {upload.isError && (
        <Alert severity="error" role="alert" className="u-mt-half">
          {t('app.error')}
        </Alert>
      )}
    </DetailSection>
  )
}
