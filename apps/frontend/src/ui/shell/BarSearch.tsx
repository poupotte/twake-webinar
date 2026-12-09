import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode
} from 'react'

import { SearchBar } from '@/ds/SearchBar/SearchBar'

interface BarSearchState {
  label: string | null
  query: string
  setLabel: (label: string | null) => void
  setQuery: (query: string) => void
}

const BarSearchContext = createContext<BarSearchState>({
  label: null,
  query: '',
  setLabel: () => undefined,
  setQuery: () => undefined
})

export function BarSearchProvider({
  children
}: {
  children: ReactNode
}): ReactElement {
  const [label, setLabelState] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  // Another view starts with an empty search
  const setLabel = useCallback((next: string | null) => {
    setLabelState(next)
    setQuery('')
  }, [])
  return (
    <BarSearchContext value={{ label, query, setLabel, setQuery }}>
      {children}
    </BarSearchContext>
  )
}

/**
 * Shows the search of the Twake bar while the calling view is mounted, as
 * Twake Drive does, and returns what is typed in it.
 */
export function useBarSearch(label: string): string {
  const { query, setLabel } = useContext(BarSearchContext)
  useEffect(() => {
    setLabel(label)
    return () => {
      setLabel(null)
    }
  }, [label, setLabel])
  return query
}

/** The search field of the bar, when the view asks for one. */
export function BarSearch(): ReactElement | null {
  const { label, query, setQuery } = useContext(BarSearchContext)
  if (label === null) return null
  return (
    <div className="u-mh-2">
      <SearchBar
        placeholder={label}
        value={query}
        onChange={event => {
          setQuery(event.target.value)
        }}
        onClear={() => {
          setQuery('')
        }}
        componentsProps={{ inputBase: { inputProps: { 'aria-label': label } } }}
      />
    </div>
  )
}
