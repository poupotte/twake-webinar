# Architecture

```
browser ── bbb.<domain> ── frontend (nginx: SPA, /api proxy) ── backend (Fastify) ── PostgreSQL (RLS)
   │                                                               │   │   └──────── RabbitMQ (events in, outbox out)
   │                                                               │   └──────────── BBB API (checksum SHA-256)
   └── bbb-server.<domain> (BBB html5 client, LiveKit) ── callbacks: /meeting_ended, /recording_ready, presentations
```

## Backend

- **Fastify 5**, zod 4 for every input, pino logs, Prometheus metrics on a
  separate port (`METRICS_PORT`), `/health/live` and `/health/ready`.
- **postgres.js** with plain SQL, and versioned `.sql` migrations applied
  under an advisory lock (`MIGRATE_ON_START` or `src/tools/migrate.ts`). The
  plan named drizzle; plain SQL was kept because every query runs inside a
  tenant transaction and the policies are SQL anyway.
- **Two database roles:** the owner migrates, the serving role owns nothing.
  The backend refuses to start as a superuser, with `BYPASSRLS`, or as the
  owner of a table.
- **Tenancy:** every request runs in one transaction that sets `app.org_id`,
  `app.user_id`, `app.email`, and for a public request `app.room_id`. Row
  level security is forced on every table. B2C rows have a null `org_id` and
  belong to their owner. Public requests learn a room's tenant through the
  `SECURITY DEFINER` function `public_room_tenant`, BBB callbacks through
  `meeting_room_tenant`. `src/rls.test.ts` proves the isolation.
- **Authentication:** the bearer token of the SSO is introspected with the
  confidential client `twake-bbb-backend` (cached 60 s); its audience must be
  the public client `twake-bbb`. The claims give the user, the organization
  and its role. Back-channel logout revokes a session at once.
- **Rights** live in `src/domain/permissions.ts` (`can`, `decideJoin`), pure
  functions with a table of rights under test.
- **Events** (`src/events/`, ADR 067): consumed from `settings`, `b2b`,
  `auth`, `billing` on the quorum queue `twake-bbb` through
  `@linagora/rabbitmq-client`, each in one transaction with its
  deduplication, ordered per object, parked when early, dead lettered to
  `twake-bbb.dlq` when refused; published as CloudEvents through an outbox
  relay on `activity`. See [events](events.md).
- **Poller:** every `POLL_SECONDS`, rooms marked online that BBB no longer
  has are closed (a missed `meeting_ended`), and rooms with recordings in
  progress are synced with `getRecordings`.
- **Waiting room:** a guest who comes before the meeting gets `waiting` and
  listens on `/api/rooms/:id/stream` (SSE). An in-memory hub asks BBB every
  5 s for the rooms that have listeners, and the page polls every 20 s in
  case a proxy cut the stream.

## The contract with BBB

The same as Greenlight 3, which is what migration rests on:

- `friendly_id` `xxx-xxx-xxx-xxx` for the link, a 40 character `meeting_id`,
  BBB's `record_id`.
- `create` with `meta_bbb-origin`, `meta_bbb-context-id/name`,
  `meta_tenant-id`, `meta_bbb-recording-ready-url`, `meetingEndedURL` (our own
  HMAC token), and the presentation as a signed link valid 15 minutes.
- `join` with `createTime`, the avatar, the locale, and `guest=true` when the
  room asks the moderator.
- Recordings: visibility as `publish` + `protect` + `meta_gl-listed`, the five
  Greenlight values. The protected ones stay off until playback with a login
  exists.
- A meeting counts as live while `getMeetingInfo` finds it. Its `running`
  stays false until the first user is in, which made a guest who joined right
  after the start wait for nothing.

## Frontend

React 19, Rsbuild, React Router, TanStack Query, `@linagora/twake-mui`,
`twake-bar` (platform bar and app grid), `twake-oidc` (PKCE with the public
client), `twake-i18n` (English, French, German, Spanish, Italian, Russian,
Vietnamese; `src/locales/locales.spec.ts` checks they have the same keys,
placeholders and plural forms). The join and public recordings pages need no
login: they try a silent sign-in and fall back to a guest form.

The screens follow the other Twake apps rather than Greenlight: the twake-mui
`Layout` with a `Sidebar` (a bottom navigation on mobile), "New room" at the
top of it (a floating button on mobile), the rooms as a list with the room
open in a panel next to it, sharing in a dialog, and the administration
sections under its sidebar entry. Pages use twake-mui components and
twake-css classes only; what twake-mui lacks lives in `src/ds/`, listed in
[twake-mui gaps](twake-mui-gaps.md).

### Save to Drive

A recording goes to the user's Drive as Twake Mail saves an attachment: the
bytes go from server to server. BBB makes an mp4 of each recording (its
"video" format, next to "presentation"), the backend gives its URL and size
(`GET /api/recordings/:recordId/file`), and the frontend sends the UPLOAD
intent of `io.cozy.files` with that URL to the stack of the user's workplace
(`@linagora/twake-sdk` for the token, cozy-interapp for the exchange). The
app that declares it, Drive, runs in a hidden frame and the stack downloads
the file into `Downloads/Meeting Recordings` (`io.cozy.apps/meetings`). The
action shows only when an installed app declares that intent and the
recording has the mp4. The mp4 is served by BBB as its playback is, to
anyone who has the link while the recording is published. The contract is
twake-drive's `docs/upload-intent.md`.

LemonLDAP 2.21 keeps the request of a refused silent sign-in (`prompt=none`)
in its `lemonldappdata` cookie and answers it after the next login, with a
state that is not the expected one. `src/session.ts` restarts the sign-in
once in that case: the SSO session exists by then, so it comes straight back
to the page the user started from. twake-tasks has the same issue in a
browser that has no SSO session yet.
