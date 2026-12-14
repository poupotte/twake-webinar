// A banner of one line under the bar, as the notifications of Twake Drive:
// twake-mui's ProgressionBanner without its progress bar, its padding and its
// heading-sized text, so that several fit one above the other.
// Upstream candidate: twake-mui has no plain Banner, only ProgressionBanner.
import { ProgressionBanner, styled, Typography } from '@linagora/twake-mui'
import type { ReactElement, ReactNode } from 'react'

const Root = styled(ProgressionBanner)(({ theme }) => ({
  alignItems: 'center',
  paddingTop: 0,
  paddingBottom: 0,
  // The primary text buttons stay under 4.5:1 on the grey of the banner,
  // its dark shade too: the buttons take the colour of its text
  '& .MuiAlert-action .MuiButton-root': {
    color: theme.vars.palette.text.primary
  }
}))

/**
 * Holds the banners. Past a few lines it scrolls, so that on a phone they
 * leave room to the view under them.
 */
export const LineBanners = styled('section')({
  maxHeight: 'min(12rem, 30vh)',
  overflowY: 'auto',
  flexShrink: 0
})

export interface LineBannerProps {
  icon: ReactElement
  text: ReactNode
  /** The buttons at the end of the line */
  actions: ReactNode
  'data-testid'?: string
}

export function LineBanner({
  icon,
  text,
  actions,
  ...props
}: LineBannerProps): ReactElement {
  return (
    <Root
      {...props}
      // Not an alert: a banner that changes as the rooms change would
      // interrupt a screen reader each time
      role="none"
      progressBar={false}
      icon={icon}
      button={actions}
      text={
        <Typography variant="body1" component="span">
          {text}
        </Typography>
      }
    />
  )
}
