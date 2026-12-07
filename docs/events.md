# Events

## Published

CloudEvents 1.0 on the `activity` topic exchange, routing key = `type`,
`source: twake://bbb`, `twakeorg` = organization, `twakeactorid` = who did it.
They go through an outbox table written in the same transaction as the
change; a relay publishes them with publisher confirms.

| Type | Subject | Data |
|---|---|---|
| `com.twake.bbb.meeting.started.v1` | room id | `room {id, friendlyId, name}`, `url` |
| `com.twake.bbb.meeting.ended.v1` | room id | `room` |
| `com.twake.bbb.recording.ready.v1` | record id | `recording {id, name}`, `room`, `url`, `recipients: [{uuid, email, reason: 'owner'}]` |
| `com.twake.bbb.room.shared.v1` | room id | `room`, `url`, `recipients: [{uuid, email, reason: 'shared'}]` |

`room.shared` goes out when a known member is added, or, for a share made to
an email, when that person signs in for the first time and the invite turns
into a share.

## Consumed

Queue `twake-bbb`, dead letters through `twake-bbb.dlx` to `twake-bbb.dlq`
after 5 attempts. A message that does not parse is logged and dropped. Each
message id is applied once.

| Exchange | Routing key | Effect |
|---|---|---|
| `settings` | `user.settings.updated` | Language, time zone, theme, avatar, name; an older `version` is ignored |
| `b2b` | `b2b.member.role.changed` | Role in the organization (wins over the token claim from then on) |
| `b2b` | `b2b.member.disabled`, `b2b.member.enabled` | A disabled member's token is refused |
| `b2b` | `domain.user.deleted` | Their rooms (and recordings in BBB), shares and invites are deleted |
| `b2b` | `domain.organization.deleted` | Everything of the organization is deleted |
| `auth` | `user.deleted` | A B2C user's rooms and preferences are deleted |
| `billing` | `organization.blocked`, `organization.unblocked` | No meeting starts while blocked |
