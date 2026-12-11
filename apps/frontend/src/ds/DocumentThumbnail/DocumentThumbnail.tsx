// The first page of a document, as a 16:9 card that opens it, as the
// thumbnails of Twake Drive. Upstream candidate: twake-mui has no file card.
import { ButtonBase, Chip, styled } from '@linagora/twake-mui'
import type { ReactElement, ReactNode } from 'react'

import { PdfPage, usePdfDocument } from '@/ds/PdfPage/PdfPage'

export type DocumentSource =
  { kind: 'pdf'; file: Blob } | { kind: 'image'; src: string }

const Card = styled(ButtonBase)(({ theme }) => ({
  position: 'relative',
  flex: 'none',
  width: '14rem',
  aspectRatio: '16 / 9',
  overflow: 'hidden',
  borderRadius: theme.shape.borderRadius,
  border: `1px solid ${theme.palette.divider}`,
  backgroundColor: theme.palette.action.hover,
  color: theme.palette.text.secondary,
  '&:hover': { borderColor: theme.palette.text.secondary },
  '&.Mui-focusVisible': { outline: `2px solid ${theme.palette.primary.main}` }
}))

const Picture = styled('img')({
  width: '100%',
  height: '100%',
  objectFit: 'contain'
})

const Badge = styled(Chip)(({ theme }) => ({
  position: 'absolute',
  right: theme.spacing(0.75),
  bottom: theme.spacing(0.75),
  // Readable over any page
  backgroundColor: theme.palette.grey[900],
  color: theme.palette.common.white
}))

export interface DocumentThumbnailProps {
  /** None for a format the browser cannot draw: `fallback` shows instead */
  source: DocumentSource | null
  /** The name of the button, and what the page shows */
  label: string
  /** Shown over the corner, from the number of pages of a PDF */
  badge?: (pages: number) => string
  fallback: ReactNode
  onClick: () => void
  'data-testid'?: string
}

function PdfThumbnail({
  file,
  label,
  badge
}: {
  file: Blob
  label: string
  badge?: ((pages: number) => string) | undefined
}): ReactElement | null {
  const pdf = usePdfDocument(file)
  if (pdf.status !== 'ready') return null
  return (
    <>
      <PdfPage document={pdf.document} page={1} label={label} />
      {badge && <Badge size="small" label={badge(pdf.document.numPages)} />}
    </>
  )
}

export function DocumentThumbnail({
  source,
  label,
  badge,
  fallback,
  onClick,
  'data-testid': testId
}: DocumentThumbnailProps): ReactElement {
  return (
    <Card onClick={onClick} aria-label={label} data-testid={testId}>
      {source === null ? (
        fallback
      ) : source.kind === 'pdf' ? (
        <PdfThumbnail file={source.file} label={label} badge={badge} />
      ) : (
        <Picture src={source.src} alt="" />
      )}
    </Card>
  )
}
