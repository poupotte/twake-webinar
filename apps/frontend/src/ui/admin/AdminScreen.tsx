import type { ReactElement } from 'react'
import { Navigate, Route, Routes } from 'react-router'

import { ConfigurationAdmin } from '@/ui/admin/ConfigurationAdmin'
import { RecordingsAdmin } from '@/ui/admin/RecordingsAdmin'
import { RoomsAdmin } from '@/ui/admin/RoomsAdmin'
import { SettingsAdmin } from '@/ui/admin/SettingsAdmin'
import { useMe } from '@/ui/queries/account'

/** The administration of the organization, for its admins only */
export function AdminScreen(): ReactElement {
  const me = useMe()
  if (!me.data?.isAdmin) return <Navigate to="/" replace />
  return (
    <Routes>
      <Route path="rooms" element={<RoomsAdmin />} />
      <Route path="recordings" element={<RecordingsAdmin />} />
      <Route path="settings" element={<SettingsAdmin />} />
      <Route path="configuration" element={<ConfigurationAdmin />} />
      <Route path="*" element={<Navigate to="rooms" replace />} />
    </Routes>
  )
}
