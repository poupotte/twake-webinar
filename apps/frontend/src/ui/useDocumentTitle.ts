import { useEffect } from 'react'

import { useT } from '@/ui/i18n/useI18n'

/** Sets the title of the tab for the view: `<view> - Twake Webinar`. */
export function useDocumentTitle(view: string | null): void {
  const t = useT()
  useEffect(() => {
    const app = `Twake ${t('app.name')}`
    document.title = view ? `${view} - ${app}` : app
  }, [view, t])
}
