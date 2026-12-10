import type { ReactElement, ReactNode } from 'react'

import { SettingsOptionGroup } from '@/ds/SettingsOption/SettingsOption'

/** A section of the room page, as a group of its settings */
export function DetailSection({
  title,
  children
}: {
  title: string
  children: ReactNode
}): ReactElement {
  return <SettingsOptionGroup title={title}>{children}</SettingsOptionGroup>
}
