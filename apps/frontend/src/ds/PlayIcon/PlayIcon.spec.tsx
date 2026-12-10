import { Icon } from '@linagora/twake-icons'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { PlayIcon } from '@/ds/PlayIcon/PlayIcon'

describe('PlayIcon', () => {
  it('draws one triangle on the grid of the Twake icons', () => {
    const { container } = render(<Icon icon={PlayIcon} />)
    const svg = container.querySelector('svg svg, svg')
    expect(svg).not.toBeNull()
    expect(container.querySelector('svg[viewBox="0 0 16 16"]')).not.toBeNull()
    expect(container.querySelectorAll('path')).toHaveLength(1)
  })
})
