// A filter of a list, drawn as Twake Drive draws its filters (Type, Contact,
// Modification date): a grey button with an icon and a chevron, opening a
// list of options to search; once one is chosen, the button takes the
// primary colour and a button beside it removes the filter.
// Upstream candidate: Drive builds the same on cozy-ui, and every Twake list
// that filters needs it; twake-mui has no filter.
import {
  Bottom,
  CrossSmall,
  Icon,
  Magnifier,
  type IconProps
} from '@linagora/twake-icons'
import {
  Autocomplete,
  Button,
  IconButton,
  InputBase,
  Popover,
  Tooltip,
  styled,
  type AutocompleteProps,
  type PopperProps
} from '@linagora/twake-mui'
import { useRef, useState, type ReactElement } from 'react'

export interface FilterOption {
  value: string
  label: string
}

export interface FilterSelectProps {
  /** What it filters on, shown while no option is chosen */
  label: string
  icon: IconProps['icon']
  options: FilterOption[]
  value: string | null
  /** Shown when the value is not among the options */
  valueLabel?: string | undefined
  onChange: (value: string | null) => void
  /** Accessible name of the button removing the filter, also its tooltip */
  clearLabel: string
  /** Accessible name of the search field of the options */
  searchLabel: string
  noOptionsText: string
  'data-testid'?: string
}

const HEIGHT = 32

const Trigger = styled(Button, {
  shouldForwardProp: prop => prop !== 'active'
})<{ active: boolean }>(({ theme, active }) => ({
  // Outranks the height and padding twake-mui gives every button
  '&&': {
    height: HEIGHT,
    minHeight: HEIGHT,
    minWidth: 0,
    maxWidth: '20rem',
    padding: theme.spacing(0, 1, 0, 1.5),
    gap: theme.spacing(1),
    borderRadius: theme.shape.borderRadius,
    ...theme.typography.body2,
    textTransform: 'none',
    // The dark primary: the main one is under 4.5:1 on the tinted background
    color: active
      ? theme.vars.palette.primary.dark
      : theme.vars.palette.text.primary,
    backgroundColor: active
      ? `rgba(${theme.vars.palette.primary.mainChannel} / 0.08)`
      : theme.vars.palette.background.contrast
  },
  '&&:hover': {
    backgroundColor: active
      ? `rgba(${theme.vars.palette.primary.mainChannel} / 0.16)`
      : theme.vars.palette.action.hover
  },
  '& .FilterSelect-chevron': {
    transition: theme.transitions.create('transform', { duration: 150 })
  },
  '&[aria-expanded="true"] .FilterSelect-chevron': {
    transform: 'rotate(180deg)'
  }
}))

const Clear = styled(IconButton)(({ theme }) => ({
  '&&': {
    width: HEIGHT,
    height: HEIGHT,
    minWidth: HEIGHT,
    minHeight: HEIGHT,
    padding: 0
  },
  '& svg': { flexShrink: 0 },
  width: HEIGHT,
  height: HEIGHT,
  borderRadius: theme.shape.borderRadius,
  color: theme.vars.palette.primary.dark,
  backgroundColor: `rgba(${theme.vars.palette.primary.mainChannel} / 0.08)`,
  '&:hover': {
    backgroundColor: `rgba(${theme.vars.palette.primary.mainChannel} / 0.16)`
  }
}))

// The options show in the popover itself, under the search field, rather
// than in a popper of their own
function InlinePopper({ className, children }: PopperProps): ReactElement {
  return (
    <div className={className}>
      {typeof children === 'function' ? null : children}
    </div>
  )
}

const Search = styled('div')(({ theme }) => ({
  width: '20rem',
  maxWidth: 'calc(100vw - 2rem)',
  padding: theme.spacing(1),
  // In the flow of the popover, which takes its height
  '&& .MuiAutocomplete-popper': {
    position: 'static',
    transform: 'none'
  },
  '& .MuiAutocomplete-paper': {
    margin: theme.spacing(1, -1, 0),
    boxShadow: 'none'
  },
  '& .MuiAutocomplete-listbox': {
    maxHeight: '17.5rem'
  }
}))

const SearchField = styled(InputBase)(({ theme }) => ({
  width: '100%',
  height: 40,
  padding: theme.spacing(0, 1.5),
  gap: theme.spacing(1),
  borderRadius: 20,
  backgroundColor: theme.vars.palette.background.default,
  '& svg': { opacity: 0.42 }
}))

export function FilterSelect({
  label,
  icon,
  options,
  value,
  valueLabel,
  onChange,
  clearLabel,
  searchLabel,
  noOptionsText,
  ...rest
}: FilterSelectProps): ReactElement {
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLDivElement>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const open = anchor !== null
  const close = () => {
    setAnchor(null)
  }
  const selected =
    value === null
      ? null
      : (options.find(option => option.value === value)?.label ??
        valueLabel ??
        value)
  const autocomplete: AutocompleteProps<FilterOption, false, false, false> = {
    open: true,
    options,
    value: options.find(option => option.value === value) ?? null,
    noOptionsText,
    disablePortal: true,
    autoHighlight: true,
    getOptionLabel: option => option.label,
    isOptionEqualToValue: (option, other) => option.value === other.value,
    onChange: (_event, option) => {
      if (option) onChange(option.value)
      close()
    },
    onClose: (_event, reason) => {
      if (reason === 'escape') close()
    },
    slots: { popper: InlinePopper },
    renderInput: params => (
      <SearchField
        ref={params.slotProps.input.ref}
        placeholder={searchLabel}
        startAdornment={<Icon icon={Magnifier} size={16} aria-hidden />}
        inputProps={{
          ...params.slotProps.htmlInput,
          'aria-label': searchLabel
        }}
      />
    )
  }
  return (
    <div className="u-flex u-flex-items-center" {...rest}>
      <Trigger
        ref={trigger}
        variant="text"
        active={selected !== null}
        aria-haspopup="listbox"
        aria-expanded={open}
        // The chosen option shows in place of what it filters on
        aria-label={selected === null ? label : `${label}: ${selected}`}
        onClick={event => {
          setAnchor(event.currentTarget)
        }}
      >
        <Icon icon={icon} size={16} aria-hidden />
        <span className="u-ellipsis">{selected ?? label}</span>
        <Icon
          icon={Bottom}
          size={16}
          className="FilterSelect-chevron"
          aria-hidden
        />
      </Trigger>
      {selected !== null && (
        <Tooltip title={clearLabel}>
          <Clear
            className="u-ml-half"
            aria-label={clearLabel}
            onClick={() => {
              onChange(null)
              trigger.current?.focus()
            }}
          >
            <Icon icon={CrossSmall} size={12} />
          </Clear>
        </Tooltip>
      )}
      <Popover
        open={open}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        slotProps={{
          paper: { className: 'u-mt-half' },
          // Straight to the search field, as Drive's filters do
          transition: {
            onEntered: () => {
              search.current?.querySelector('input')?.focus()
            }
          }
        }}
      >
        <Search ref={search}>
          <Autocomplete {...autocomplete} />
        </Search>
      </Popover>
    </div>
  )
}
