import { Typography } from '@linagora/twake-mui'
import type { ReactElement, ReactNode } from 'react'

import { ListPane } from '@/ds/AppFrame/AppFrame'
import type { AdminSection } from '@/ui/admin/sections'
import { useT } from '@/ui/i18n/useI18n'
import { useDocumentTitle } from '@/ui/useDocumentTitle'

/**
 * A section of the administration: a search, its title, then its content.
 * The sidebar already says it is the administration; the tab title too.
 */
export function AdminView({
  section,
  search,
  children
}: {
  section: AdminSection
  search?: ReactNode
  children: ReactNode
}): ReactElement {
  const t = useT()
  const title = t(`admin.tabs.${section}`)
  useDocumentTitle(`${title} - ${t('admin.title')}`)
  return (
    <ListPane>
      {search}
      <Typography variant="h3" component="h1" className="u-mb-1">
        {title}
      </Typography>
      {children}
    </ListPane>
  )
}
