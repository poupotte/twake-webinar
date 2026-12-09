import { cleanup, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { fakeReporting } from '@/testing/fakeReporting'
import { renderRoute } from '@/testing/renderWithProviders'

describe('AppFeedback', () => {
  it('shows the button in the shell, attached with the labels of the language', async () => {
    const reporting = fakeReporting()
    renderRoute('/', { reporting })

    expect(
      await screen.findByTestId('twake-feedback-button')
    ).toBeInTheDocument()
    await waitFor(() => {
      expect(reporting.attach).toHaveBeenLastCalledWith(
        screen.getByTestId('twake-feedback-button'),
        expect.objectContaining<Record<string, string>>({
          formTitle: 'Send feedback'
        })
      )
    })
  })

  it('detaches the form when the shell goes away', async () => {
    const reporting = fakeReporting()
    renderRoute('/', { reporting })
    await screen.findByTestId('twake-feedback-button')
    await waitFor(() => {
      expect(reporting.attach).toHaveBeenCalled()
    })

    cleanup()

    expect(reporting.detach).toHaveBeenCalledTimes(
      reporting.attach.mock.calls.length
    )
  })

  it('gives the color scheme of the app to the form', async () => {
    const reporting = fakeReporting()
    renderRoute('/', { reporting })
    await screen.findByTestId('twake-feedback-button')

    expect(reporting.setColorScheme).toHaveBeenCalledWith(
      expect.stringMatching(/^(light|dark|system)$/)
    )
  })

  it('shows no button when feedback is off', async () => {
    renderRoute('/', { reporting: fakeReporting({ feedback: false }) })
    await screen.findByRole('banner')

    expect(screen.queryByTestId('twake-feedback-button')).toBeNull()
  })
})
