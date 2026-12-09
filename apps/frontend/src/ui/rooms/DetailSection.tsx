import { Typography } from '@linagora/twake-mui'
import type { ReactElement, ReactNode } from 'react'

/** A part of the room panel: its heading, an action, then its content */
export function DetailSection({
  title,
  action,
  children
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}): ReactElement {
  return (
    <section className="u-mt-2">
      <div className="u-flex u-flex-items-center u-flex-justify-between u-mb-half">
        <Typography variant="subtitle1" component="h3">
          {title}
        </Typography>
        {action}
      </div>
      {children}
    </section>
  )
}
