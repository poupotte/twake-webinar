// The main action above the navigation, drawn as the Create button of Twake
// Drive: medium height, 12px corners, 14px text.
// Upstream candidate: twake-mui's Button has no variant for it, and every
// Twake app with a sidebar needs one.
import { Button, styled } from '@linagora/twake-mui'

export const SidebarButton = styled(Button)(({ theme }) => ({
  borderRadius: 12,
  fontSize: theme.typography.pxToRem(14),
  lineHeight: 1.4
}))
