import {
  Alert,
  Button,
  Chip,
  List,
  ListItem,
  ListItemText,
  Switch
} from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import {
  isAccessCode,
  isForced,
  isHidden,
  isSettingOn,
  ROOM_SETTING_NAMES,
  switchedSetting,
  type RoomDetails
} from '@/domain/room'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { useChangeSetting, useGenerateAccessCode } from '@/ui/queries/rooms'
import { DetailSection } from '@/ui/rooms/DetailSection'

/** The settings of the room the organization leaves to its owner */
export function RoomSettingsList({
  room
}: {
  room: RoomDetails
}): ReactElement {
  const t = useT()
  const me = useMe()
  const configuration = me.data?.configuration ?? null
  const canRecord = me.data?.limits.canRecord !== false
  const update = useChangeSetting(room.friendlyId)
  const generate = useGenerateAccessCode(room.friendlyId)
  const forcedNote = (forced: boolean) =>
    forced ? t('settings.forced') : undefined
  return (
    <DetailSection title={t('settings.title')}>
      <List disablePadding data-testid="room-settings">
        {ROOM_SETTING_NAMES.filter(
          name => !isHidden(name, configuration, canRecord)
        ).map(name => {
          const forced = isForced(name, configuration)
          const value = room.settings[name]
          const labelId = `setting-${name}`
          if (isAccessCode(name)) {
            return (
              <ListItem
                key={name}
                disableGutters
                divider
                className="u-flex-wrap"
              >
                <ListItemText
                  id={labelId}
                  primary={t(`settings.${name}`)}
                  secondary={forcedNote(forced)}
                />
                <div className="u-flex u-flex-items-center">
                  {value && (
                    <Chip
                      label={value}
                      data-testid={`code-${name}`}
                      className="u-mr-half"
                    />
                  )}
                  <Button
                    variant="outlined"
                    size="small"
                    onClick={() => {
                      generate.mutate(name)
                    }}
                    aria-describedby={labelId}
                  >
                    {t('settings.regenerate')}
                  </Button>
                  {value && !forced && (
                    <Button
                      variant="outlined"
                      size="small"
                      color="error"
                      onClick={() => {
                        update.mutate({ name, value: '' })
                      }}
                      aria-describedby={labelId}
                    >
                      {t('common.remove')}
                    </Button>
                  )}
                </div>
              </ListItem>
            )
          }
          return (
            <ListItem key={name} disableGutters divider>
              <ListItemText
                id={labelId}
                primary={t(`settings.${name}`)}
                secondary={forcedNote(forced)}
              />
              <Switch
                edge="end"
                checked={isSettingOn(name, value)}
                disabled={forced || update.isPending}
                slotProps={{ input: { 'aria-labelledby': labelId } }}
                onChange={(_event, on) => {
                  update.mutate({ name, value: switchedSetting(name, on) })
                }}
              />
            </ListItem>
          )
        })}
      </List>
      {update.isError && (
        <Alert severity="error" role="alert" className="u-mt-half">
          {t('app.error')}
        </Alert>
      )}
    </DetailSection>
  )
}
