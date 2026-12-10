// Upstream to twake-ui: yes, with Twake Mail's, whose Preferences these are
// reduced from: groups under a `body2` heading, one row per option (its icon
// in a rounded tile on a desktop, its label in `body1`, what it does in
// `caption` `text.secondary`, its control at the end), 24 px between groups.
import { Icon, type IconProps } from '@linagora/twake-icons'
import {
  Avatar,
  Box,
  Switch,
  Typography,
  radius,
  useMediaQuery,
  useTheme
} from '@linagora/twake-mui'
import { useId, type ReactElement, type ReactNode } from 'react'

// The tile of Mail's Preferences. The glyph is common.white: the contrast
// text of primary turns dark in dark mode
const ICON_TILE_COLOR = 'var(--twake-palette-border-main)'
const ICON_TILE_TEXT_COLOR = 'var(--twake-palette-common-white)'

export interface SettingsOptionGroupProps {
  title: string
  children: ReactNode
  'data-testid'?: string
}

/** A few options under their heading (an `h2`) */
export function SettingsOptionGroup({
  title,
  children,
  'data-testid': testId
}: SettingsOptionGroupProps): ReactElement {
  const titleId = useId()
  return (
    <Box
      component="section"
      aria-labelledby={titleId}
      sx={{ mb: 3 }}
      data-testid={testId}
    >
      <Typography
        id={titleId}
        component="h2"
        sx={{ m: 0, mb: 0.5, typography: 'body2', color: 'text.primary' }}
      >
        {title}
      </Typography>
      {children}
    </Box>
  )
}

export interface SettingsOptionProps {
  title: string
  description?: string
  /** On the row, for the tests */
  'data-testid'?: string
  /** Under the description, e.g. that the organization set it */
  note?: string | undefined
  /** Before the text, on a desktop only: a phone keeps the room for the text */
  icon?: IconProps['icon']
  disabled?: boolean
  /**
   * The control at the end, given the ids of the title and the description,
   * which name and describe it
   */
  control: (ids: { titleId: string; descriptionId: string }) => ReactNode
}

/** An option of the settings, one row: icon, title and description, control */
export function SettingsOption({
  title,
  description,
  note,
  icon,
  disabled = false,
  control,
  'data-testid': testId
}: SettingsOptionProps): ReactElement {
  const theme = useTheme()
  const desktop = useMediaQuery(theme.breakpoints.up('lg'))
  const titleId = useId()
  const descriptionId = useId()
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 2,
        maxWidth: 720,
        py: '12px'
      }}
      data-testid={testId}
    >
      {icon !== undefined && desktop && (
        <Avatar
          variant="rounded"
          size="m"
          color={ICON_TILE_COLOR}
          textColor={ICON_TILE_TEXT_COLOR}
          sx={{ borderRadius: radius.lg }}
          aria-hidden="true"
        >
          <Icon icon={icon} />
        </Avatar>
      )}
      <Box sx={{ flex: 1, minWidth: '12rem' }}>
        <Typography
          id={titleId}
          sx={{
            typography: 'body1',
            color: disabled ? 'text.disabled' : 'text.primary'
          }}
        >
          {title}
        </Typography>
        <Typography
          id={descriptionId}
          component="p"
          sx={{
            mt: '2px',
            mb: 0,
            typography: 'caption',
            color: 'text.secondary'
          }}
        >
          {description}
        </Typography>
        {note !== undefined && (
          <Typography
            component="p"
            sx={{
              mt: '2px',
              mb: 0,
              typography: 'caption',
              color: 'text.secondary'
            }}
          >
            {note}
          </Typography>
        )}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
        {control({ titleId, descriptionId })}
      </Box>
    </Box>
  )
}

export interface SettingsSwitchProps extends Omit<
  SettingsOptionProps,
  'control'
> {
  checked: boolean
  onChange: (checked: boolean) => void
}

/** An option turned on or off, its switch named by its title */
export function SettingsSwitch({
  checked,
  onChange,
  ...option
}: SettingsSwitchProps): ReactElement {
  return (
    <SettingsOption
      {...option}
      control={({ titleId, descriptionId }) => (
        <Switch
          checked={checked}
          disabled={option.disabled}
          disableRipple
          onChange={(_event, on) => {
            onChange(on)
          }}
          slotProps={{
            input: {
              'aria-labelledby': titleId,
              'aria-describedby': descriptionId
            }
          }}
        />
      )}
    />
  )
}
