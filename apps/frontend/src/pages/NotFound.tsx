import { Forbidden } from '@linagora/twake-icons'
import { Button, Empty } from '@linagora/twake-mui'
import type { ReactElement } from 'react'
import { Link as RouterLink } from 'react-router'

import { useDocumentTitle, useT } from '@/App'

export function NotFoundPage(): ReactElement {
  const t = useT()
  useDocumentTitle(t('app.notFound'))
  return (
    <Empty icon={Forbidden} title={t('app.notFound')} className="u-m-auto">
      <Button component={RouterLink} to="/" variant="contained">
        {t('app.back')}
      </Button>
    </Empty>
  )
}
