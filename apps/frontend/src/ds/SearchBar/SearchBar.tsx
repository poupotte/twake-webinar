// The search field of the Twake bar, drawn as the search of Twake Drive.
// Upstream candidate: twake-mui's SearchBar leaves its icon exposed to screen
// readers and bakes in the light palette.
import { Magnifier } from '@linagora/twake-icons'
import { SearchBar as TwakeSearchBar, styled } from '@linagora/twake-mui'
import type { ComponentProps, ReactElement, SVGAttributes } from 'react'

function HiddenMagnifier(props: SVGAttributes<SVGSVGElement>): ReactElement {
  return <Magnifier {...props} aria-hidden />
}

function MagnifierSearchBar(
  props: ComponentProps<typeof TwakeSearchBar>
): ReactElement {
  return <TwakeSearchBar icon={HiddenMagnifier} {...props} />
}

export const SearchBar = styled(MagnifierSearchBar)(({ theme }) => ({
  '&&': {
    // twake-mui's grows to fill a toolbar; in a list's column it would grow
    // tall, or shrink below its height when the list is long
    flex: 'none',
    backgroundColor: theme.vars.palette.background.default,
    '&.SearchBar-focused': {
      backgroundColor: theme.vars.palette.background.paper,
      borderColor: theme.vars.palette.primary.main
    }
  },
  // A small, faded magnifier, as Twake Drive's
  '& .SearchBar-icon': {
    color: theme.vars.palette.text.primary,
    opacity: 0.42,
    margin: theme.spacing(0, 0.5, 0, 1),
    '& svg': { width: 16, height: 16 }
  },
  '& .SearchBar-focusHighlight': {
    backgroundColor: theme.vars.palette.action.hover
  }
}))
