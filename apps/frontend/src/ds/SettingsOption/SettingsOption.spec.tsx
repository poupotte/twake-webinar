import { Button, TwakeMuiThemeProvider } from '@linagora/twake-mui'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import {
  SettingsOption,
  SettingsOptionGroup,
  SettingsSwitch
} from '@/ds/SettingsOption/SettingsOption'

describe('SettingsOption', () => {
  it('groups options under a heading, a switch named and described by its text', () => {
    const onChange = vi.fn()
    render(
      <TwakeMuiThemeProvider>
        <SettingsOptionGroup title="Access">
          <SettingsSwitch
            title="Require sign-in"
            description="Guests sign in first."
            note="Set by your organization"
            checked={false}
            onChange={onChange}
          />
        </SettingsOptionGroup>
      </TwakeMuiThemeProvider>
    )
    expect(screen.getByRole('region', { name: 'Access' })).toBeInTheDocument()
    const control = screen.getByRole('switch', { name: 'Require sign-in' })
    expect(control).toHaveAccessibleDescription('Guests sign in first.')
    expect(screen.getByText('Set by your organization')).toBeInTheDocument()
    fireEvent.click(control)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('takes any control at the end, given the ids of its text', () => {
    render(
      <TwakeMuiThemeProvider>
        <SettingsOption
          title="Access code"
          description="Typed to join."
          data-testid="code"
          control={({ titleId }) => (
            <Button aria-describedby={titleId}>New code</Button>
          )}
        />
      </TwakeMuiThemeProvider>
    )
    expect(
      screen.getByRole('button', { name: 'New code' })
    ).toHaveAccessibleDescription('Access code')
    expect(screen.getByTestId('code')).toHaveTextContent('Typed to join.')
  })
})
