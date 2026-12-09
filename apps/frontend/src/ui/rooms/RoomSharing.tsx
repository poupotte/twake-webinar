import { Icon, Share } from '@linagora/twake-icons'
import { Avatar, AvatarGroup, Button, Typography } from '@linagora/twake-mui'
import { useState, type ReactElement } from 'react'

import { initials, sharedWith, type RoomDetails } from '@/domain/room'
import { useT } from '@/ui/i18n/useI18n'
import { useMe } from '@/ui/queries/account'
import { DetailSection } from '@/ui/rooms/DetailSection'
import { ShareDialog } from '@/ui/rooms/ShareDialog'

/** Who the room is shared with, and the button of the sharing dialog */
export function RoomSharing({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const [open, setOpen] = useState(false)
  if (!me.data?.organizationId) {
    return (
      <DetailSection title={t('share.section')}>
        <Typography variant="body2" color="text.secondary">
          {t('share.b2c')}
        </Typography>
      </DetailSection>
    )
  }
  if (!me.data.limits.shareRooms) {
    return (
      <DetailSection title={t('share.section')}>
        <Typography variant="body2" color="text.secondary">
          {t('share.disabled')}
        </Typography>
      </DetailSection>
    )
  }
  const people = sharedWith(room)
  return (
    <DetailSection
      title={t('share.section')}
      action={
        <Button
          variant="outlined"
          size="small"
          startIcon={<Icon icon={Share} />}
          onClick={() => {
            setOpen(true)
          }}
        >
          {t('share.open')}
        </Button>
      }
    >
      {people.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t('share.none')}
        </Typography>
      ) : (
        <div className="u-flex u-flex-items-center">
          <AvatarGroup max={5}>
            {people.map(person => (
              <Avatar key={person.email} alt={person.name ?? person.email}>
                {initials(person)}
              </Avatar>
            ))}
          </AvatarGroup>
          <Typography variant="body2" className="u-ml-1 u-ellipsis">
            {people.map(person => person.name ?? person.email).join(', ')}
          </Typography>
        </div>
      )}
      <ShareDialog
        room={room}
        open={open}
        onClose={() => {
          setOpen(false)
        }}
      />
    </DetailSection>
  )
}
