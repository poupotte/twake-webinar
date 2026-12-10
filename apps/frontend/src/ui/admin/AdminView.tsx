import { Typography } from '@linagora/twake-mui'
import type { ReactElement, ReactNode } from 'react'

import { ListPane } from '@/ds/AppFrame/AppFrame'
import type { AdminSection } from '@/ui/admin/sections'
import { useT } from '@/ui/i18n/useI18n'
import { useDocumentTitle } from '@/ui/useDocumentTitle'

/** A section of the administration: a search, its title, then its content */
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
      <Typography variant="body2" color="text.secondary">
        {t('admin.title')}
      </Typography>
      <div className="u-flex u-flex-items-center u-flex-wrap u-mb-1">
        <Typography
          variant="h3"
          component="h1"
          className="u-flex-grow-1 u-mr-1"
        >
          {title}
        </Typography>
      </div>
      {children}
    </ListPane>
  )
}
