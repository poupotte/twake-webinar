import { act, fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { JoinOutcome } from '@/application/rooms'
import { fakeSession } from '@/testing/fakeSession'
import { aRoom, fakeWebinarApi } from '@/testing/fakeWebinarApi'
import { renderRoute } from '@/testing/renderWithProviders'

const room = aRoom({ name: 'Weekly' })
const path = `/rooms/${room.friendlyId}/join`

describe('JoinScreen', () => {
  it('lets a guest wait, and joins again once the meeting starts', async () => {
    const outcomes: JoinOutcome[] = [
      { status: 'waiting' },
      { status: 'refused', reason: 'access_code' }
    ]
    const join = vi.fn(
      (): JoinOutcome => outcomes.shift() ?? { status: 'waiting' }
    )
    const api = fakeWebinarApi({ rooms: [room] }, join)
    renderRoute(path, { api, user: null })
    expect(await screen.findByTestId('room-name')).toHaveTextContent('Weekly')
    fireEvent.change(screen.getByLabelText(/Your name/), {
      target: { value: ' Ada Guest ' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Join meeting' }))
    expect(await screen.findByTestId('waiting')).toBeInTheDocument()
    expect(join).toHaveBeenCalledWith(expect.anything(), {
      name: 'Ada Guest',
      recordingConsent: false
    })
    act(() => {
      api.setOnline(room.friendlyId, true)
    })
    expect(
      await screen.findByText('This access code is not valid.')
    ).toBeInTheDocument()
    expect(join).toHaveBeenCalledTimes(2)
  })

  it('offers to sign in when the room asks for it', async () => {
    const session = fakeSession()
    const api = fakeWebinarApi({ rooms: [room] }, () => ({
      status: 'refused',
      reason: 'authentication_required'
    }))
    renderRoute(path, { api, session, user: null })
    fireEvent.change(await screen.findByLabelText(/Your name/), {
      target: { value: 'Ada' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Join meeting' }))
    expect(
      await screen.findByText('You must sign in to join this meeting.')
    ).toBeInTheDocument()
    const signIns = screen.getAllByRole('button', { name: 'Sign in' })
    fireEvent.click(signIns[signIns.length - 1] ?? document.body)
    expect(session.signIn).toHaveBeenCalled()
  })

  it('joins under the name of the signed-in person', async () => {
    const join = vi.fn((): JoinOutcome => ({ status: 'waiting' }))
    const api = fakeWebinarApi({ rooms: [room] }, join)
    renderRoute(path, { api })
    expect(
      await screen.findByText('Signed in as Alice Martin')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Join meeting' }))
    expect(await screen.findByTestId('waiting')).toBeInTheDocument()
    expect(join).toHaveBeenCalledWith(expect.anything(), {
      recordingConsent: false
    })
  })
})
