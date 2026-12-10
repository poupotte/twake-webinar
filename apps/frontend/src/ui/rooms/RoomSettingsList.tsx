import {
  Copy,
  Hand,
  Icon,
  Key,
  Lock,
  Password,
  Shield,
  Sound,
  Videos
} from '@linagora/twake-icons'
import {
  Alert,
  Button,
  Chip,
  IconButton,
  Tooltip,
  useAlert
} from '@linagora/twake-mui'
import type { ReactElement } from 'react'

import {
  isAccessCode,
  isForced,
  isHidden,
  isSettingOn,
  switchedSetting,
  type RoomDetails,
  type RoomSettingName
} from '@/domain/room'
import { PlayIcon } from '@/ds/PlayIcon/PlayIcon'
import {
  SettingsOption,
  SettingsOptionGroup,
  SettingsSwitch
} from '@/ds/SettingsOption/SettingsOption'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { useChangeSetting, useGenerateAccessCode } from '@/ui/queries/rooms'

// As the Preferences of Twake Mail: the settings grouped by what they are
// about, each with its icon and what it does
const GROUPS: { key: string; names: RoomSettingName[] }[] = [
  {
    key: 'access',
    names: [
      'glRequireAuthentication',
      'guestPolicy',
      'glViewerAccessCode',
      'glModeratorAccessCode'
    ]
  },
  {
    key: 'meeting',
    names: ['muteOnStart', 'glAnyoneCanStart', 'glAnyoneJoinAsModerator']
  },
  { key: 'recording', names: ['record'] }
]

const ICONS: Record<RoomSettingName, typeof Lock> = {
  glRequireAuthentication: Lock,
  guestPolicy: Hand,
  glViewerAccessCode: Key,
  glModeratorAccessCode: Password,
  muteOnStart: Sound,
  glAnyoneCanStart: PlayIcon,
  glAnyoneJoinAsModerator: Shield,
  record: Videos
}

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
  const { showAlert } = useAlert()
  const copyCode = (code: string) => {
    void navigator.clipboard.writeText(code)
    showAlert({ message: t('settings.codeCopied'), severity: 'success' })
  }

  const option = (name: RoomSettingName): ReactElement => {
    const forced = isForced(name, configuration)
    const value = room.settings[name]
    const common = {
      title: t(`settings.${name}`),
      description: t(`settings.descriptions.${name}`),
      note: forced ? t('settings.forced') : undefined,
      icon: ICONS[name],
      'data-testid': `setting-${name}`
    }
    if (!isAccessCode(name)) {
      return (
        <SettingsSwitch
          key={name}
          {...common}
          disabled={forced}
          checked={isSettingOn(name, value)}
          onChange={on => {
            update.mutate({ name, value: switchedSetting(name, on) })
          }}
        />
      )
    }
    return (
      <SettingsOption
        key={name}
        {...common}
        control={({ titleId }) => (
          <>
            {value && (
              <>
                <Chip label={value} data-testid={`code-${name}`} />
                <Tooltip title={t('settings.copyCode')}>
                  <IconButton
                    size="small"
                    className="u-mr-half"
                    aria-label={t('settings.copyCode')}
                    aria-describedby={titleId}
                    onClick={() => {
                      copyCode(value)
                    }}
                  >
                    <Icon icon={Copy} />
                  </IconButton>
                </Tooltip>
              </>
            )}
            <Button
              variant="outlined"
              size="small"
              onClick={() => {
                generate.mutate(name)
              }}
              aria-describedby={titleId}
            >
              {t('settings.regenerate')}
            </Button>
            {value && !forced && (
              <Button
                variant="outlined"
                size="small"
                color="error"
                className="u-ml-half"
                onClick={() => {
                  update.mutate({ name, value: '' })
                }}
                aria-describedby={titleId}
              >
                {t('common.remove')}
              </Button>
            )}
          </>
        )}
      />
    )
  }

  return (
    <div data-testid="room-settings">
      {GROUPS.map(group => {
        const names = group.names.filter(
          name => !isHidden(name, configuration, canRecord)
        )
        if (names.length === 0) return null
        return (
          <SettingsOptionGroup
            key={group.key}
            title={t(`settings.groups.${group.key}`)}
          >
            {names.map(option)}
          </SettingsOptionGroup>
        )
      })}
      {update.isError && (
        <Alert severity="error" role="alert" className="u-mt-half">
          {t('app.error')}
        </Alert>
      )}
    </div>
  )
}
