import {
  CircularProgress,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Select,
  Typography
} from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import { CONFIGURATION_VALUES, ROOM_SETTING_NAMES } from '@/domain/room'
import { AdminView } from '@/ui/admin/AdminView'
import { useT } from '@/ui/i18n/useI18n'
import {
  useConfigureRoomSetting,
  useRoomConfiguration
} from '@/ui/queries/admin'

export function ConfigurationAdmin(): ReactElement {
  const t = useT()
  const configuration = useRoomConfiguration()
  const update = useConfigureRoomSetting()
  return (
    <AdminView section="configuration">
      <Typography color="text.secondary" className="u-mb-1">
        {t('admin.configurationHelp')}
      </Typography>
      {!configuration.data ? (
        <CircularProgress aria-label={t('app.loading')} />
      ) : (
        <List
          disablePadding
          className="u-maw-7"
          data-testid="room-configuration"
        >
          {ROOM_SETTING_NAMES.map(name => (
            <ListItem key={name} disableGutters divider className="u-flex-wrap">
              <ListItemText
                id={`config-${name}`}
                primary={t(`settings.${name}`)}
                className="u-miw-4"
              />
              <Select
                size="small"
                value={configuration.data[name]}
                labelId={`config-${name}`}
                onChange={event => {
                  update.mutate({
                    name,
                    value: event.target.value
                  })
                }}
              >
                {CONFIGURATION_VALUES.map(value => (
                  <MenuItem key={value} value={value}>
                    {t(`admin.configuration.${value}`)}
                  </MenuItem>
                ))}
              </Select>
            </ListItem>
          ))}
        </List>
      )}
    </AdminView>
  )
}
