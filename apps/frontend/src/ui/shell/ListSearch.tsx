import type { ReactElement } from 'react'

import { SearchBar } from '@/ds/SearchBar/SearchBar'

/** The search of a list, at the top of its view, as in Twake Contacts. */
export function ListSearch({
  label,
  value,
  onChange
}: {
  label: string
  value: string
  onChange: (value: string) => void
}): ReactElement {
  return (
    <SearchBar
      className="u-maw-7 u-mb-1"
      placeholder={label}
      value={value}
      onChange={event => {
        onChange(event.target.value)
      }}
      onClear={() => {
        onChange('')
      }}
      componentsProps={{ inputBase: { inputProps: { 'aria-label': label } } }}
    />
  )
}
