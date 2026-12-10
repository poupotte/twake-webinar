import { Forbidden } from '@linagora/twake-icons'
import { Button, Empty } from '@linagora/twake-mui'
import type { ReactElement } from 'react'
import { Link as RouterLink } from 'react-router'

import { useT } from '@/ui/i18n/useI18n'
import { useDocumentTitle } from '@/ui/useDocumentTitle'

export function NotFoundScreen(): ReactElement {
  const t = useT()
  useDocumentTitle(t('app.notFound'))
  return (
    <Empty
      iconLook="tile"
      icon={Forbidden}
      title={t('app.notFound')}
      className="u-m-auto"
    >
      <Button component={RouterLink} to="/" variant="contained">
        {t('app.back')}
      </Button>
    </Empty>
  )
}
