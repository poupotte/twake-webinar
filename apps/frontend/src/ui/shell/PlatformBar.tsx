import { SdkProvider, TwakeBar } from '@linagora/twake-bar'
import { Button } from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import { useT } from '@/ui/i18n/useI18n'
import { BarSearch } from '@/ui/shell/BarSearch'
import { useSession } from '@/ui/session/SessionProvider'

/**
 * The Twake bar: the apps of the Workplace from the platform client, else
 * from its fallback; a sign-in button for a guest.
 */
export function PlatformBar(): ReactElement {
  const t = useT()
  const { user, sdk, signIn, signOut } = useSession()
  const app = {
    slug: 'webinar',
    name: t('app.name'),
    icon: new URL('/icon.svg', window.location.origin).href,
    textIcon: new URL('/text-icon.svg', window.location.origin).href
  }
  const fallback = user
    ? { user: { name: user.name ?? user.email ?? '', email: user.email ?? '' } }
    : { userMenu: false as const }
  const bar = (
    <TwakeBar
      app={app}
      onLogOut={() => void signOut()}
      fallback={fallback}
      slots={
        user
          ? { search: <BarSearch /> }
          : {
              right: (
                <Button onClick={() => void signIn()}>{t('app.signIn')}</Button>
              )
            }
      }
    />
  )
  return (
    // TwakeBar draws its own <header>: a wrapper only
    <div id="twake-bar" className="u-flex-shrink-0">
      {sdk ? <SdkProvider client={sdk}>{bar}</SdkProvider> : bar}
    </div>
  )
}
