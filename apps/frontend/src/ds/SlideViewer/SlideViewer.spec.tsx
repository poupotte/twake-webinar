import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { SlideViewer } from '@/ds/SlideViewer/SlideViewer'

const labels = {
  close: 'Close',
  download: 'Download',
  previous: 'Previous page',
  next: 'Next page',
  loading: 'Loading',
  position: (page: number, pages: number) =>
    `${String(page)} / ${String(pages)}`
}

describe('SlideViewer', () => {
  it('shows an image full screen, to download or close', () => {
    const onClose = vi.fn()
    render(
      <SlideViewer
        title="cover.png"
        source={{ kind: 'image', src: 'blob:cover' }}
        fallback={null}
        download={{ href: 'blob:cover', filename: 'cover.png' }}
        labels={labels}
        onClose={onClose}
      />
    )
    const viewer = screen.getByRole('dialog', { name: 'cover.png' })
    expect(viewer).toContainElement(
      screen.getByRole('img', { name: 'cover.png' })
    )
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute(
      'download',
      'cover.png'
    )
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('shows its fallback for a format it cannot draw', () => {
    render(
      <SlideViewer
        title="deck.pptx"
        source={null}
        fallback="no preview"
        labels={labels}
        onClose={() => undefined}
      />
    )
    expect(screen.getByText('no preview')).toBeInTheDocument()
  })
})
