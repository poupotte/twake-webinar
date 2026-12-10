import { Typography } from '@linagora/twake-mui'
import type { ReactElement, ReactNode } from 'react'

/** A part of the room edit modal: its heading, then its content */
export function DetailSection({
  title,
  children
}: {
  title: string
  children: ReactNode
}): ReactElement {
  return (
    <section className="u-mb-1-half">
      <Typography variant="h5" component="h3" className="u-mb-half">
        {title}
      </Typography>
      {children}
    </section>
  )
}
