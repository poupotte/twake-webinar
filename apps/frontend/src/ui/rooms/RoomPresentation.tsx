import {
  Download,
  Drive,
  Eye,
  FileTypeImage,
  FileTypePdf,
  FileTypeSlide,
  Icon,
  Sync,
  Trash,
  Upload
} from '@linagora/twake-icons'
import {
  Alert,
  Button,
  IconButton,
  Tooltip,
  Typography,
  useAlert,
  useColorScheme
} from '@linagora/twake-mui'
import { useEffect, useState, type ReactElement } from 'react'

import {
  PRESENTATION_MAX_BYTES,
  PRESENTATION_TYPES,
  presentationPreview,
  type PresentationFile,
  type RoomDetails
} from '@/domain/room'
import {
  DocumentThumbnail,
  type DocumentSource
} from '@/ds/DocumentThumbnail/DocumentThumbnail'
import { FramedDialog } from '@/ds/FramedDialog/FramedDialog'
import {
  SlideViewer,
  type SlideViewerLabels
} from '@/ds/SlideViewer/SlideViewer'
import { useDrivePicker } from '@/ui/drive/useDrivePicker'
import {
  formatDate,
  formatFileSize,
  formatShortDate,
  useLang,
  useT
} from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import {
  usePresentationFile,
  useRemovePresentation,
  useUploadPresentation
} from '@/ui/queries/rooms'
import { DetailSection } from '@/ui/rooms/DetailSection'

const ACCEPTED = '.pdf,.ppt,.pptx,.odp,.png,.jpg,.jpeg'

const extensionOf = (filename: string) =>
  filename.split('.').pop()?.toLowerCase() ?? ''

/** Whether the browser may draw the file, from its name, before reading it */
const mayPreview = (filename: string) =>
  ['pdf', 'png', 'jpg', 'jpeg'].includes(extensionOf(filename))

function fileIcon(filename: string) {
  const extension = extensionOf(filename)
  if (extension === 'pdf') return FileTypePdf
  if (extension === 'png' || extension === 'jpg' || extension === 'jpeg') {
    return FileTypeImage
  }
  return FileTypeSlide
}

/** A URL of the file while it is shown, released afterwards */
function useObjectUrl(file: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!file) return
    const made = URL.createObjectURL(file)
    // eslint-disable-next-line react-compiler/set-state-in-effect -- the effect that makes the URL is the one that can release it, also under StrictMode
    setUrl(made)
    return () => {
      URL.revokeObjectURL(made)
      setUrl(undefined)
    }
  }, [file])
  return url
}

/**
 * Only the types the browser draws safely are shown: the type comes from the
 * uploader. The others are offered as a download.
 */
function sourceOf(
  file: Blob | undefined,
  url: string | undefined
): DocumentSource | null {
  if (!file) return null
  const kind = presentationPreview(file.type)
  if (kind === 'pdf') return { kind, file }
  if (kind === 'image' && url !== undefined) return { kind, src: url }
  return null
}

/** The file input of a button, which uploads what the person picks */
function UploadInput({
  onFile
}: {
  onFile: (file: File) => void
}): ReactElement {
  return (
    <input
      hidden
      type="file"
      data-testid="presentation-input"
      accept={ACCEPTED}
      onChange={event => {
        const file = event.target.files?.[0]
        if (file) onFile(file)
        event.target.value = ''
      }}
    />
  )
}

function PresentationCard({
  room,
  presentation,
  manage
}: {
  room: RoomDetails
  presentation: PresentationFile
  manage: boolean
}): ReactElement {
  const t = useT()
  const lang = useLang()
  const upload = useUploadPresentation(room.friendlyId)
  const remove = useRemovePresentation(room.friendlyId)
  const [viewing, setViewing] = useState(false)
  const { filename } = presentation
  const file = usePresentationFile(
    room.friendlyId,
    presentation.uploadedAt,
    viewing || mayPreview(filename)
  )
  const url = useObjectUrl(file.data)
  const source = sourceOf(file.data, url)
  const open = () => {
    setViewing(true)
  }
  const labels: SlideViewerLabels = {
    close: t('presentation.close'),
    download: t('presentation.download'),
    previous: t('presentation.previous'),
    next: t('presentation.next'),
    loading: t('app.loading'),
    position: (page, pages) => t('presentation.position', { page, pages })
  }
  const icon = <Icon icon={fileIcon(filename)} />
  return (
    <div className="u-flex u-flex-items-center u-flex-wrap">
      <div className="u-mr-1-half u-mv-half">
        <DocumentThumbnail
          source={source}
          label={t('presentation.previewOf', { name: filename })}
          badge={pages => t('presentation.slides', { smart_count: pages })}
          fallback={<Icon icon={fileIcon(filename)} size={32} />}
          onClick={open}
          data-testid="presentation-open"
        />
      </div>
      <div className="u-flex-auto u-maw-100">
        <div className="u-flex u-flex-items-center">
          {icon}
          <Typography
            className="u-ml-half u-ellipsis"
            variant="subtitle1"
            data-testid="presentation-name"
          >
            {filename}
          </Typography>
        </div>
        <Typography
          variant="caption"
          color="text.secondary"
          component="p"
          className="u-mb-1"
        >
          <Tooltip
            title={formatDate(presentation.uploadedAt, lang)}
            describeChild
          >
            <span>
              {t('presentation.details', {
                size: formatFileSize(presentation.bytes, lang),
                date: formatShortDate(presentation.uploadedAt, lang)
              })}
            </span>
          </Tooltip>
        </Typography>
        <div className="u-flex u-flex-items-center u-flex-wrap">
          <Button
            variant="outlined"
            size="small"
            className="u-mr-half"
            startIcon={<Icon icon={Eye} />}
            onClick={open}
          >
            {t('presentation.preview')}
          </Button>
          {manage && (
            <>
              <Button
                variant="outlined"
                size="small"
                component="label"
                className="u-mr-half"
                startIcon={<Icon icon={Sync} />}
                loading={upload.isPending}
                loadingPosition="start"
              >
                {t('presentation.replace')}
                <UploadInput
                  onFile={chosen => {
                    upload.mutate(chosen)
                  }}
                />
              </Button>
              <Tooltip title={t('presentation.remove')}>
                <IconButton
                  size="small"
                  aria-label={t('presentation.remove')}
                  onClick={() => {
                    remove.mutate()
                  }}
                >
                  <Icon icon={Trash} />
                </IconButton>
              </Tooltip>
            </>
          )}
        </div>
        {upload.isError && (
          <Alert severity="error" role="alert" className="u-mt-half">
            {t('app.error')}
          </Alert>
        )}
      </div>
      {viewing && (
        <SlideViewer
          title={filename}
          icon={icon}
          source={file.isError ? null : source}
          fallback={
            <div className="u-ta-center">
              <Typography color="inherit" className="u-mb-1">
                {file.isError ? t('app.error') : t('presentation.noPreview')}
              </Typography>
              {url !== undefined && (
                <Button
                  variant="contained"
                  component="a"
                  href={url}
                  download={filename}
                  startIcon={<Icon icon={Download} />}
                >
                  {t('presentation.download')}
                </Button>
              )}
            </div>
          }
          {...(url === undefined ? {} : { download: { href: url, filename } })}
          labels={labels}
          onClose={() => {
            setViewing(false)
          }}
          data-testid="presentation-viewer"
        />
      )}
    </div>
  )
}

/**
 * The document the meeting opens with, to upload from the computer or to
 * pick in Drive, then to preview, replace or remove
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
  // A member the room is shared with may change it too
  const editable = manage || room.access === 'shared'
  return (
    <DetailSection title={t('presentation.title')}>
      {!allowed ? (
        <Typography variant="body2" color="text.secondary">
          {t('presentation.disabled')}
        </Typography>
      ) : room.presentation ? (
        <PresentationCard
          room={room}
          presentation={room.presentation}
          manage={editable}
        />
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
            <UploadInput
              onFile={file => {
                upload.mutate(file)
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
