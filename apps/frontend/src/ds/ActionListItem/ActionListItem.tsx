// A list row made of a link and of buttons beside it: the hover and the
// selection cover the whole row, buttons included, as the rows of Twake Drive.
// Upstream candidate: twake-mui draws them on the ListItemButton only.
import { ListItem, listItemButtonClasses, styled } from '@linagora/twake-mui'

const { root, selected, focusVisible } = listItemButtonClasses

export const ActionListItem = styled(ListItem)(({ theme }) => ({
  [`&& > .${root}, && > .${root}.${selected}, && > .${root}.${focusVisible}`]: {
    backgroundColor: 'transparent'
  },
  '&:hover': { backgroundColor: theme.vars.palette.action.hover },
  [`&:has(> .${selected}), &:has(> .${focusVisible})`]: {
    backgroundColor: theme.vars.palette.action.selected
  }
}))
