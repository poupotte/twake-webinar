// A play triangle, drawn as the icons of @linagora/twake-icons (16 × 16,
// one path, the colour of the text), for the buttons that start a meeting.
// Upstream candidate: twake-icons has no play icon, only the triangle inside
// its Videos screen.
import type { ReactElement, SVGAttributes } from 'react'

export function PlayIcon(props: SVGAttributes<SVGSVGElement>): ReactElement {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" {...props}>
      <path d="M3.5 2.37v11.26a1 1 0 0 0 1.53.85l8.94-5.63a1 1 0 0 0 0-1.7L5.03 1.52a1 1 0 0 0-1.53.85" />
    </svg>
  )
}
