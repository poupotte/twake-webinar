import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  FormGroup,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Select,
  Switch,
  TextField,
  Typography,
  useAlert
} from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'

import type { OrganizationSettings } from '@/application/admin'
import { VISIBILITIES } from '@/domain/recording'
import { AdminView } from '@/ui/admin/AdminView'
import { useT } from '@/ui/i18n/useI18n'
import {
  useOrganizationSettings,
  useSaveOrganizationSettings
} from '@/ui/queries/admin'

export function SettingsAdmin(): ReactElement {
  const t = useT()
  const { showAlert } = useAlert()
  const settings = useOrganizationSettings()
  // What the admin changed, else what the server holds
  const [edited, setEdited] = useState<OrganizationSettings | null>(null)
  const draft = edited ?? settings.data ?? null
  const save = useSaveOrganizationSettings(() => {
    setEdited(null)
    showAlert({ message: t('admin.saved'), severity: 'success' })
  })
  if (!draft) {
    return (
      <AdminView section="settings">
        <CircularProgress aria-label={t('app.loading')} />
      </AdminView>
    )
  }
  const set = <K extends keyof OrganizationSettings>(
    key: K,
    value: OrganizationSettings[K]
  ) => {
    setEdited({ ...draft, [key]: value })
  }
  return (
    <AdminView section="settings">
      <form
        className="u-flex u-flex-column u-maw-7"
        onSubmit={event => {
          event.preventDefault()
          save.mutate(draft)
        }}
      >
        <TextField
          margin="normal"
          multiline
          label={t('admin.maintenanceBanner')}
          helperText={t('admin.maintenanceBannerHelp')}
          value={draft.maintenanceBanner ?? ''}
          onChange={event => {
            set(
              'maintenanceBanner',
              event.target.value.trim() === '' ? null : event.target.value
            )
          }}
        />
        <Typography variant="h5" component="h2" className="u-mt-2">
          {t('admin.features')}
        </Typography>
        <List disablePadding>
          {(['shareRooms', 'presentationUpload', 'canRecord'] as const).map(
            key => (
              <ListItem key={key} disableGutters divider>
                <ListItemText
                  id={`feature-${key}`}
                  primary={t(`admin.${key}`)}
                />
                <Switch
                  edge="end"
                  checked={draft[key]}
                  onChange={(_event, on) => {
                    set(key, on)
                  }}
                  slotProps={{ input: { 'aria-labelledby': `feature-${key}` } }}
                />
              </ListItem>
            )
          )}
        </List>
        <TextField
          type="number"
          margin="normal"
          label={t('admin.roomLimit')}
          value={draft.roomLimit ?? ''}
          onChange={event => {
            set(
              'roomLimit',
              event.target.value === '' ? null : Number(event.target.value)
            )
          }}
          slotProps={{ htmlInput: { min: 1 } }}
        />
        <Typography variant="h5" component="h2" className="u-mt-2">
          {t('admin.recordings')}
        </Typography>
        <Typography
          variant="subtitle1"
          component="h3"
          id="allowed-visibilities"
          className="u-mt-1"
        >
          {t('admin.allowedVisibilities')}
        </Typography>
        <FormGroup row aria-labelledby="allowed-visibilities">
          {VISIBILITIES.map(value => (
            <FormControlLabel
              key={value}
              control={
                <Checkbox
                  checked={draft.allowedVisibilities.includes(value)}
                  onChange={(_event, on) => {
                    set(
                      'allowedVisibilities',
                      on
                        ? [...draft.allowedVisibilities, value]
                        : draft.allowedVisibilities.filter(
                            item => item !== value
                          )
                    )
                  }}
                />
              }
              label={t(`recordings.${value}`)}
            />
          ))}
        </FormGroup>
        <Typography
          variant="subtitle1"
          component="h3"
          id="default-visibility"
          className="u-mt-1"
        >
          {t('admin.defaultVisibility')}
        </Typography>
        <Select
          className="u-flex-self-start"
          value={draft.defaultVisibility}
          onChange={event => {
            set('defaultVisibility', event.target.value)
          }}
          labelId="default-visibility"
        >
          {draft.allowedVisibilities.map(value => (
            <MenuItem key={value} value={value}>
              {t(`recordings.${value}`)}
            </MenuItem>
          ))}
        </Select>
        {save.isError && (
          <Alert severity="error" role="alert" className="u-mt-1">
            {t('app.error')}
          </Alert>
        )}
        <Button
          type="submit"
          variant="contained"
          size="large"
          disabled={save.isPending}
          className="u-mt-2 u-flex-self-start"
        >
          {t('admin.save')}
        </Button>
      </form>
    </AdminView>
  )
}
