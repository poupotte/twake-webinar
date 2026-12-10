import {
  Alert,
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogTitle,
  MemberAutocomplete,
  MemberList,
  Typography,
  type Member
} from '@linagora/twake-mui'
import { useId, useState, type ReactElement } from 'react'

import { initials, type Person, type RoomDetails } from '@/domain/room'
import { useT } from '@/ui/i18n/useI18n'
import { useMe, useSearchPeople } from '@/ui/queries/account'
import {
  useRemoveInvite,
  useShareRoom,
  useUnshareRoom
} from '@/ui/queries/rooms'

/** What a row of the members list stands for, given back on removal */
type Access =
  { kind: 'member'; userId: string } | { kind: 'invite'; email: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function toMember(person: Person): Member {
  return {
    id: person.email,
    name: person.name ?? person.email,
    subtitle: person.email,
    email: person.email,
    initials: initials(person)
  }
}

/** The addresses of a typed or pasted text, as members to invite */
function membersFromText(text: string): Member[] {
  return text
    .split(/[\s,;]+/)
    .filter(part => EMAIL.test(part))
    .map(email => toMember({ userId: null, name: null, email }))
}

/**
 * Who the room is shared with, and the field to share it with more people,
 * built from the sharing blocks of twake-mui as the other Twake apps.
 */
function ShareMembers({ room }: { room: RoomDetails }): ReactElement {
  const t = useT()
  const me = useMe()
  const searchPeople = useSearchPeople()
  const [picked, setPicked] = useState<Member[]>([])
  const share = useShareRoom(room.friendlyId, () => {
    setPicked([])
  })
  const unshare = useUnshareRoom(room.friendlyId)
  const uninvite = useRemoveInvite(room.friendlyId)
  const known = new Set([
    room.owner.email,
    ...room.members.map(member => member.email),
    ...room.invites
  ])
  const fetchSuggestions = async (text: string) =>
    (await searchPeople(text))
      .filter(person => !known.has(person.email))
      .map(toMember)

  const members: Member[] = [
    {
      ...toMember(room.owner),
      id: `owner:${room.owner.email}`,
      isOwner: true,
      isCurrentUser: room.owner.email === me.data?.email
    },
    ...room.members.map(person => {
      const name = person.name ?? person.email
      return {
        ...toMember(person),
        canRemove: person.userId !== null,
        removeLabel: t('share.removeWho', { name }),
        data: { kind: 'member', userId: person.userId ?? '' } satisfies Access
      }
    }),
    ...room.invites.map(email => ({
      ...toMember({ userId: null, name: null, email }),
      subtitle: t('share.invited'),
      canRemove: true,
      removeLabel: t('share.removeWho', { name: email }),
      data: { kind: 'invite', email } satisfies Access
    }))
  ]

  return (
    <>
      <MemberAutocomplete
        title={t('share.invite')}
        placeholder={t('share.search')}
        value={picked}
        fetchSuggestions={fetchSuggestions}
        getMembersFromText={membersFromText}
        minQueryLength={2}
        disabled={share.isPending}
        onChange={setPicked}
        onSubmit={() => {
          share.mutate(picked.flatMap(member => member.email ?? []))
        }}
      />
      {share.isError && (
        <Alert severity="error" role="alert" className="u-mt-1">
          {t('app.error')}
        </Alert>
      )}
      <div data-testid="members" className="u-mt-1">
        <MemberList
          members={members}
          roles={[]}
          showEmptyState
          onRoleChange={() => undefined}
          onRemove={member => {
            const access = member.data as Access
            if (access.kind === 'member') unshare.mutate(access.userId)
            else uninvite.mutate(access.email)
          }}
        />
      </div>
    </>
  )
}

/** The sharing of a room, in a dialog opened from its menu */
export function ShareDialog({
  room,
  open,
  onClose
}: {
  room: RoomDetails
  open: boolean
  onClose: () => void
}): ReactElement {
  const t = useT()
  const titleId = useId()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="medium"
      aria-labelledby={titleId}
    >
      <DialogCloseButton onClick={onClose} />
      <DialogTitle id={titleId}>
        {t('share.title', { name: room.name })}
      </DialogTitle>
      {/* No actions below: the content keeps a margin at the bottom */}
      <DialogContent className="u-pb-1-half">
        <Typography variant="body2" color="textSecondary" className="u-mb-1">
          {t('share.description')}
        </Typography>
        <ShareMembers room={room} />
      </DialogContent>
    </Dialog>
  )
}
