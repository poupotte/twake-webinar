import { Tooltip, Typography } from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import { formatDate, formatShortDate, useLang } from '@/ui/i18n/useI18n'

/**
 * A date of a list, short as in Twake Mail, the full one in its tooltip.
 * `format` puts the short date in a sentence, such as "Created %{date}".
 */
export function ShortDate({
  value,
  format = date => date
}: {
  value: string
  format?: (date: string) => string
}): ReactElement {
  const lang = useLang()
  return (
    <Tooltip title={formatDate(value, lang)}>
      <Typography variant="body2" color="textSecondary" noWrap>
        {format(formatShortDate(value, lang))}
      </Typography>
    </Tooltip>
  )
}
