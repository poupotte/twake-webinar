import { FeedbackButton, getFeedbackLabels } from '@linagora/twake-feedback'
import { useColorScheme, useMediaQuery, useTheme } from '@linagora/twake-mui'
import { useCallback, useEffect, type ReactElement } from 'react'

import type { FeedbackWidget } from '@/application/reporting'
import { useLang } from '@/ui/i18n/useI18n'
import { useReporting } from '@/ui/reporting/ReportingProvider'

// Room for the bottom navigation of phones (64px) and the floating button
// above it (56px and its edge)
const PHONE_BOTTOM_ROOM = 136

/** The draggable feedback button, when feedback is on. Mounted by the shell. */
export function AppFeedback(): ReactElement | null {
  const { feedback } = useReporting()

  return feedback ? <Button feedback={feedback} /> : null
}

function Button({ feedback }: { feedback: FeedbackWidget }): ReactElement {
  const lang = useLang()
  const theme = useTheme()
  const mobile = useMediaQuery(theme.breakpoints.down('lg'))
  const { colorScheme = 'system' } = useColorScheme()
  // The feedback form knows light and dark only: high contrast is light
  const formScheme = colorScheme === 'contrast' ? 'light' : colorScheme

  useEffect(() => {
    feedback.setColorScheme(formScheme)
  }, [feedback, formScheme])

  // Memoized: a new function detaches the form and closes it if it is open.
  const attach = useCallback(
    (el: HTMLElement) => feedback.attach(el, getFeedbackLabels(lang)),
    [feedback, lang]
  )

  return (
    <FeedbackButton
      attach={attach}
      storageKey="twake-webinar"
      bottomOffset={mobile ? PHONE_BOTTOM_ROOM : 0}
    />
  )
}
