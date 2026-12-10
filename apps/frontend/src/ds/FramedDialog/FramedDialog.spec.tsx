import { TwakeMuiThemeProvider } from '@linagora/twake-mui'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { FramedDialog } from '@/ds/FramedDialog/FramedDialog'

const renderDialog = (props: { isReady: boolean; message?: string }) => {
  const onClose = vi.fn()
  const frameContainerRef = vi.fn()
  render(
    <TwakeMuiThemeProvider>
      <FramedDialog
        open
        title="Twake Drive"
        frameContainerRef={frameContainerRef}
        isReady={props.isReady}
        loadingLabel="Opening Drive…"
        closeLabel="Close"
        onClose={onClose}
        message={props.message}
      />
    </TwakeMuiThemeProvider>
  )
  return { onClose, frameContainerRef }
}

describe('FramedDialog', () => {
  it('is named, says it loads, and can be closed until the page is ready', () => {
    const { onClose, frameContainerRef } = renderDialog({ isReady: false })
    expect(
      screen.getByRole('dialog', { name: 'Twake Drive' })
    ).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Opening Drive…')
    expect(frameContainerRef).toHaveBeenCalledWith(expect.any(HTMLElement))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('leaves the page alone once ready: it draws its own close button', () => {
    renderDialog({ isReady: true })
    expect(screen.queryByRole('status')).toBe(null)
    expect(screen.queryByRole('button', { name: 'Close' })).toBe(null)
  })

  it('shows a message instead of the page', () => {
    renderDialog({ isReady: false, message: 'Drive could not open.' })
    expect(screen.getByText('Drive could not open.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).toBe(null)
  })
})
