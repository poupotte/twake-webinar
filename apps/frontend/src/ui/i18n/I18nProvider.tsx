import { useEffect, type ReactElement, type ReactNode } from 'react'
import { I18n } from 'twake-i18n'

import { DICTIONARIES, isLang, type Lang } from '@/ui/i18n/languages'

export function I18nProvider({
  lang,
  children
}: {
  lang: Lang
  children: ReactNode
}): ReactElement {
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  return (
    <I18n
      lang={lang}
      defaultLang="en"
      dictRequire={(code: string) => DICTIONARIES[isLang(code) ? code : 'en']}
      polyglot={null}
      context={null}
    >
      {children}
    </I18n>
  )
}
