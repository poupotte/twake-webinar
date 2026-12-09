import {
  AlertProvider,
  TwakeMuiThemeProvider,
  useColorScheme
} from '@linagora/twake-mui'
import { useEffect, type ReactElement, type ReactNode } from 'react'

import { I18nProvider } from '@/ui/i18n/I18nProvider'
import { pickLang } from '@/ui/i18n/languages'
import { useMe } from '@/ui/queries/account'

/** Language and theme follow the common settings, once they are known. */
export function FollowSettings({
  children
}: {
  children: ReactNode
}): ReactElement {
  const me = useMe()
  const lang = pickLang(me.data?.language)
  return (
    <TwakeMuiThemeProvider>
      <ColorScheme mode={me.data?.theme === 'dark' ? 'dark' : 'light'} />
      <I18nProvider lang={lang}>
        <AlertProvider>{children}</AlertProvider>
      </I18nProvider>
    </TwakeMuiThemeProvider>
  )
}

/** Follows the theme of the person's settings. */
function ColorScheme({ mode }: { mode: 'light' | 'dark' }): null {
  const { setMode } = useColorScheme()
  useEffect(() => {
    setMode(mode)
  }, [mode, setMode])
  return null
}
