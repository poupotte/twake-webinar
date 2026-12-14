# Events

## Published

CloudEvents 1.0 on the `activity` topic exchange, routing key = `type`,
`source: twake://bbb`, `twakeorg` = organization, `twakeactorid` = who did it.
They go through an outbox table written in the same transaction as the
change. Every 500 ms a relay publishes the pending rows in id order, with
publisher confirms and the AMQP message id equal to the CloudEvent `id`. It
holds a Postgres advisory lock, so one replica relays at a time, and stops at
the first failure, retried on its next pass. Sent rows are kept one day.

| Type                               | Subject   | Data                                                                                  |
| ---------------------------------- | --------- | ------------------------------------------------------------------------------------- |
| `com.twake.bbb.meeting.started.v1` | room id   | `room {id, friendlyId, name}`, `url`                                                  |
| `com.twake.bbb.meeting.ended.v1`   | room id   | `room`                                                                                |
| `com.twake.bbb.recording.ready.v1` | record id | `recording {id, name}`, `room`, `url`, `recipients: [{uuid, email, reason: 'owner'}]` |
| `com.twake.bbb.room.shared.v1`     | room id   | `room`, `url`, `recipients: [{uuid, email, reason: 'shared'}]`                        |

`recording.ready` goes to the owner of the room, and its `url` opens the
Recordings tab of the room's page.

`room.shared` goes out when a known member is added, or, for a share made to
an email, when that person signs in for the first time and the invite turns
into a share. Its `url` opens the room among those shared with the member.

## Consumed

One quorum queue, `twake-webinar` (`RABBITMQ_QUEUE`), with single active
consumer and prefetch 1, bound to every routing key below
(`src/events/topology.ts`). The exchanges belong to the platform: the app
checks that they exist and never declares them. Its dead letters go through
the topic exchange `twake-webinar.dlx` to `twake-webinar.dlq`, for someone to look at,
never replayed by the app.

Each event is handled in one transaction that first claims its key in
`processed_events`, so it applies once in effect: `('amqp', message id)`, else
the `request_id` of its body (common settings sends no message id), else the
hash of its content.

| What happens                                                                                         | Outcome                                                                                                      |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Not JSON                                                                                             | Dead lettered                                                                                                |
| No handler for its routing key                                                                       | Acknowledged (`unrouted`)                                                                                    |
| Seen before                                                                                          | Acknowledged (`duplicate`)                                                                                   |
| Malformed for its handler (`MalformedEventError`)                                                    | Logged and dropped                                                                                           |
| Contradicts the copy (`RejectedEventError`), or refused by Postgres for its data (classes 22 and 23) | Dead lettered                                                                                                |
| About an object a later event may bring (`NotYetKnownError`)                                         | Parked in `parked_events`, retried every 5 s by one replica, dead lettered after 5 minutes                   |
| Any other failure                                                                                    | Retried in the process from 1 s, doubling up to 60 s, `RABBITMQ_MAX_ATTEMPTS` times (10), then dead lettered |

The queue's delivery limit (`RABBITMQ_DELIVERY_LIMIT`, 20) dead letters a
message that keeps crashing the process.

Events come out of order. An event is dated by the `timestamp` of its body,
else by the AMQP timestamp of its message. `last_changes` keeps, for each
object, the time of the last event applied to it: an older event about the
same object is ignored. Deletions leave markers there that outlive the object
(the person by uuid and by email, the organization), so an event older than a
deletion cannot bring it back. An undated event cannot be ordered and
applies.

| Exchange   | Routing key                                      | Effect                                                                                                                  |
| ---------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `settings` | `user.settings.updated`                          | Language, time zone, theme, avatar, name; an older `version`, or settings older than the person's deletion, are ignored |
| `b2b`      | `b2b.member.role.changed`                        | Role in the organization (wins over the token claim from then on); ordered per member                                   |
| `b2b`      | `b2b.member.disabled`, `b2b.member.enabled`      | A disabled member's token is refused; ordered per member                                                                |
| `b2b`      | `domain.user.deleted`                            | Their rooms (and recordings in BBB), shares and invites are deleted                                                     |
| `b2b`      | `domain.organization.deleted`                    | Everything of the organization is deleted                                                                               |
| `auth`     | `user.deleted`                                   | A B2C user's rooms and preferences are deleted                                                                          |
| `billing`  | `organization.blocked`, `organization.unblocked` | No meeting starts while blocked; ordered per organization                                                               |

## Observability

Each event handled logs one line with its exchange, routing key, `source` and
`id`, and the organization and person it was about. On `METRICS_PORT`:
`events_total{outcome}` (handled, duplicate, unrouted, dropped, rejected,
parked, failed), `events_dead_lettered_total{reason}`, `events_parked`,
`outbox_pending` and `outbox_oldest_pending_seconds`. `/health/live` turns
503 when a handler has run for 5 minutes, the subscription is lost, or the
broker has been unreachable for a minute; the client reconnects on its own
meanwhile.

Worth an alert: messages in `twake-webinar.dlq`, `outbox_oldest_pending_seconds`
over 60, and the liveness.
