import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DocumentThumbnail } from '@/ds/DocumentThumbnail/DocumentThumbnail'

vi.mock('@/ds/PdfPage/pdf', () => ({
  openPdf: () =>
    Promise.resolve({
      numPages: 12,
      loadingTask: { destroy: () => Promise.resolve() },
      getPage: () => new Promise(() => undefined)
    })
}))

describe('DocumentThumbnail', () => {
  it('opens the document, and counts the pages of a PDF', async () => {
    const onClick = vi.fn()
    render(
      <DocumentThumbnail
        source={{ kind: 'pdf', file: new Blob(['%PDF']) }}
        label="Preview slides.pdf"
        badge={pages => `${String(pages)} pages`}
        fallback="no preview"
        onClick={onClick}
      />
    )
    expect(await screen.findByText('12 pages')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Preview slides.pdf' }))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('shows its fallback for a format it cannot draw', () => {
    render(
      <DocumentThumbnail
        source={null}
        label="Preview deck.pptx"
        fallback="no preview"
        onClick={() => undefined}
      />
    )
    expect(screen.getByText('no preview')).toBeInTheDocument()
  })
})
