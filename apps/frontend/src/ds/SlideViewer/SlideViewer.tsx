// A document shown full screen, one page at a time, as a presentation: the
// viewer of Twake Drive, without the toolbar of the browser's PDF viewer.
// Upstream candidate: twake-mui has no file viewer.
import { Cross, Download, Icon, Left, Right } from '@linagora/twake-icons'
import {
  CircularProgress,
  IconButton,
  Modal,
  Tooltip,
  Typography,
  styled
} from '@linagora/twake-mui'
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'

import type { DocumentSource } from '@/ds/DocumentThumbnail/DocumentThumbnail'
import { PdfPage, usePdfDocument } from '@/ds/PdfPage/PdfPage'
import type { PdfDocument } from '@/ds/PdfPage/pdf'

const Stage = styled('div')(({ theme }) => ({
  position: 'fixed',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  backgroundColor: theme.palette.grey[900],
  color: theme.palette.common.white,
  outline: 'none'
}))

const Bar = styled('div')(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  padding: theme.spacing(1, 1, 1, 2)
}))

const Title = styled(Typography)({
  flex: 1,
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap'
})

const Body = styled('div')(({ theme }) => ({
  flex: 1,
  minHeight: 0,
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2),
  padding: theme.spacing(0, 2)
}))

const Page = styled('div')({
  flex: 1,
  height: '100%',
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center'
})

const Picture = styled('img')({
  maxWidth: '100%',
  maxHeight: '100%',
  objectFit: 'contain'
})

const Light = styled(IconButton)(({ theme }) => ({
  color: theme.palette.common.white,
  backgroundColor: theme.palette.grey[800],
  '&:hover': { backgroundColor: theme.palette.grey[700] },
  '&.Mui-disabled': { visibility: 'hidden' }
}))

const Counter = styled('div')(({ theme }) => ({
  alignSelf: 'center',
  margin: theme.spacing(1.5, 0, 2),
  padding: theme.spacing(0.25, 1.5),
  borderRadius: 999,
  backgroundColor: theme.palette.grey[800],
  ...theme.typography.caption
}))

export interface SlideViewerLabels {
  close: string
  download: string
  previous: string
  next: string
  loading: string
  /** "3 / 12", and what each page shows */
  position: (page: number, pages: number) => string
}

export interface SlideViewerProps {
  title: string
  icon?: ReactNode
  /** None for a format the browser cannot draw: `fallback` shows instead */
  source: DocumentSource | null
  fallback: ReactNode
  /** The file to save, once it is there */
  download?: { href: string; filename: string }
  labels: SlideViewerLabels
  onClose: () => void
  'data-testid'?: string
}

function PdfSlides({
  file,
  labels
}: {
  file: Blob
  labels: SlideViewerLabels
}): ReactElement {
  const pdf = usePdfDocument(file)
  if (pdf.status === 'loading') {
    return (
      <Body>
        <Page>
          <CircularProgress color="inherit" aria-label={labels.loading} />
        </Page>
      </Body>
    )
  }
  if (pdf.status === 'error') return <Body />
  return <Pages document={pdf.document} labels={labels} />
}

function Pages({
  document,
  labels
}: {
  document: PdfDocument
  labels: SlideViewerLabels
}): ReactElement {
  const [page, setPage] = useState(1)
  const pages = document.numPages
  const go = (to: number) => {
    setPage(Math.min(Math.max(to, 1), pages))
  }
  // The viewer covers the page: its keys turn the pages wherever the focus is
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const step = {
        ArrowLeft: -1,
        ArrowUp: -1,
        PageUp: -1,
        ArrowRight: 1,
        ArrowDown: 1,
        PageDown: 1
      }[event.key]
      const to =
        event.key === 'Home'
          ? 1
          : event.key === 'End'
            ? pages
            : step === undefined
              ? undefined
              : page + step
      if (to === undefined) return
      event.preventDefault()
      setPage(Math.min(Math.max(to, 1), pages))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [page, pages])
  return (
    <>
      <Body>
        <Tooltip title={labels.previous} describeChild>
          <span>
            <Light
              aria-label={labels.previous}
              disabled={page === 1}
              onClick={() => {
                go(page - 1)
              }}
            >
              <Icon icon={Left} />
            </Light>
          </span>
        </Tooltip>
        <Page>
          <PdfPage
            document={document}
            page={page}
            label={labels.position(page, pages)}
            data-testid="slide-viewer-page"
          />
        </Page>
        <Tooltip title={labels.next} describeChild>
          <span>
            <Light
              aria-label={labels.next}
              disabled={page === pages}
              onClick={() => {
                go(page + 1)
              }}
            >
              <Icon icon={Right} />
            </Light>
          </span>
        </Tooltip>
      </Body>
      <Counter aria-live="polite">{labels.position(page, pages)}</Counter>
    </>
  )
}

export function SlideViewer({
  title,
  icon,
  source,
  fallback,
  download,
  labels,
  onClose,
  'data-testid': testId
}: SlideViewerProps): ReactElement {
  return (
    <Modal open onClose={onClose}>
      <Stage
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        data-testid={testId}
      >
        <Bar>
          {icon}
          <Title variant="subtitle1" color="inherit">
            {title}
          </Title>
          {download && (
            <Tooltip title={labels.download}>
              <IconButton
                component="a"
                aria-label={labels.download}
                href={download.href}
                download={download.filename}
                sx={{ color: 'common.white' }}
              >
                <Icon icon={Download} />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title={labels.close}>
            <IconButton
              aria-label={labels.close}
              onClick={onClose}
              sx={{ color: 'common.white' }}
            >
              <Icon icon={Cross} />
            </IconButton>
          </Tooltip>
        </Bar>
        {source === null ? (
          <Body>
            <Page>{fallback}</Page>
          </Body>
        ) : source.kind === 'pdf' ? (
          <PdfSlides file={source.file} labels={labels} />
        ) : (
          <Body>
            <Page>
              <Picture src={source.src} alt={title} />
            </Page>
          </Body>
        )}
      </Stage>
    </Modal>
  )
}
