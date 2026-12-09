# Deployment and migration

## Images

- `apps/backend/Dockerfile`: Node 24, runs as uid 1000, health check on `/health/ready`.
- `apps/frontend/Dockerfile`: nginx unprivileged on 8080, read-only root; it
  writes `/.env.js`, the upstream and the CSP from its environment at start.

Build from the repository root: `docker build -f apps/<app>/Dockerfile .`

## Backend environment

| Variable                                                                                                             |                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `APP_URL`                                                                                                            | Public URL of the app, also the base of the BBB callbacks                                                        |
| `CALLBACK_URL`                                                                                                       | Another base for the callbacks, when BBB reaches the app elsewhere                                               |
| `DATABASE_URL`                                                                                                       | Serving role: not owner, not superuser                                                                           |
| `DATABASE_MIGRATION_URL`, `MIGRATE_ON_START`                                                                         | Owner role, to migrate at start                                                                                  |
| `RABBITMQ_URL`, `RABBITMQ_QUEUE`, `RABBITMQ_ACTIVITY_EXCHANGE`                                                       |                                                                                                                  |
| `RABBITMQ_MAX_ATTEMPTS`, `RABBITMQ_DELIVERY_LIMIT`                                                                   | Attempts of a failing event before its dead letter queue (10), deliveries before the broker dead letters it (20) |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_AUDIENCE`                                               | Confidential client for introspection; the audience is the public client                                         |
| `BBB_URL`, `BBB_SECRET`                                                                                              | `https://<bbb>/bigbluebutton` and its shared secret                                                              |
| `CALLBACK_SECRET`                                                                                                    | 32 characters or more; signs `meeting_ended` and the presentation links                                          |
| `CONTACTS_SEARCH_URL`, `CONTACTS_SEARCH_SECRET`                                                                      | Optional people search                                                                                           |
| `B2C_ROOM_LIMIT`, `B2C_CAN_RECORD`, `PRESENTATION_MAX_BYTES`, `JOIN_RATE_PER_MINUTE`, `POLL_SECONDS`, `METRICS_PORT` |                                                                                                                  |

## Frontend environment

`API_UPSTREAM`, `SSO_BASE_URL`, `SSO_CLIENT_ID`, `SSO_SCOPE`,
`SSO_REDIRECT_URI`, `SSO_POST_LOGOUT_REDIRECT`, and `CSP_CONNECT_SRC` (the
workplace stacks the bar talks to).

`SENTRY_DSN` turns on error reporting to Sentry, with `SENTRY_ENVIRONMENT`;
the origin of the DSN joins `connect-src`. `SENTRY_FEEDBACK_ENABLED=true`
adds the feedback button. Without a DSN nothing leaves the browser. A
`frontend-vX.Y.Z` release uploads the source maps to the `twake-webinar`
Sentry project when the repository has a `SENTRY_AUTH_TOKEN` secret.

## Upgrading to the quorum queue

Before 003_events, the queue `twake-bbb` was a classic queue and
`twake-bbb.dlx` a fanout exchange; RabbitMQ refuses to declare them again with
other arguments. Once the backend is stopped and the queues are empty, delete
`twake-bbb`, `twake-bbb.dlq` and `twake-bbb.dlx`: the backend declares them
again at start, as a quorum queue and a topic exchange.

## SSO clients

- `twake-bbb`: public, PKCE, redirect `https://<app>/auth/callback`,
  back-channel logout to the backend, claims `org_id`, `org_role`, `uuid`,
  `workplaceFqdn`.
- `twake-bbb-backend`: confidential, for introspection.

## From Greenlight

```sh
GREENLIGHT_DATABASE_URL=postgres://<read-only>@<greenlight-db>/greenlight \
DATABASE_MIGRATION_URL=postgres://twake_bbb_owner:...@<db>/twake_bbb \
node src/tools/importGreenlight.ts --storage /path/to/greenlight/storage [--organization <org_id>] [--dry-run]
```

Rooms wait in `imported_rooms` and go to their owner, by email, at their
first sign-in, into the organization the SSO gives. Shares become invites.
Recordings stay in BBB and come back by meeting id. `--organization` also
imports the site settings and the room configuration. Running it again
imports only new rooms. Not imported: passwords, sessions, Greenlight roles,
and the branding (color, logo, help and legal links), which Twake Workplace
gives to every app.

## To Greenlight

```sh
node src/tools/exportOrganization.ts <org_id> > export.json
# in the Greenlight container:
bundle exec rails runner tools/import.rb /tmp/export.json
bundle exec rake server_recordings_sync
```

`src/tools/greenlight/import.rb` has not been run against a real Greenlight.

## Cutover

The app and Greenlight can share a BBB. Room links survive if the app takes
the host name of Greenlight or if that host redirects to it. Meetings running
during the switch end well if the app answers `/meeting_ended` and
`/recording_ready` on that host.
