# Twake Webinar

The Twake front end of [BigBlueButton](https://bigbluebutton.org), in place of
Greenlight: rooms with a permanent link, meetings, recordings, sharing within
an organization, and an administration per organization. It speaks to BBB
exactly as Greenlight does, so rooms and recordings move between the two.

| Folder                  | What                                                            |
| ----------------------- | --------------------------------------------------------------- |
| `apps/backend`          | Fastify API, BBB client, callbacks, events, migration tools     |
| `apps/frontend`         | React 19 single page app (twake-mui, TanStack Query, twake-bar) |
| `packages/api-contract` | The zod types both sides share                                  |
| `cozy-app`              | The tile of the app on a workplace (cozy-stack container app)   |
| `e2e`                   | Playwright tests against a running stack                        |

- [Architecture](docs/architecture.md)
- [API](docs/api.md)
- [Events](docs/events.md)
- [Deployment and migration](docs/deploy.md)

## Develop

Node 24 runs the TypeScript sources directly (type stripping).

- `npm run check`: knip, then for each workspace Rslint, the format check,
  the typecheck, the tests and the build, as the CI does. Lint and format
  settings are in `rstack.config.mjs`; `npm run format` formats.
- Unit tests: `npx vitest run` in `apps/backend`.
- Isolation and event tests: the same with
  `RLS_DATABASE_URL=postgres://twake_bbb:...@host/twake_bbb_test`, the serving
  role on a database of their own, migrated like the app's: the event tests
  write to the outbox and the inbox, which the running backend reads.

Each sign-in creates an OAuth client on the instance for the Twake bar, and
cozy-stack allows 50 of them per instance and per hour. A run signs user1 in
11 times, so about four runs in the same hour make the bar lose its token
(`/auth/token_exchange` answers 404, the Applications button is missing).
Without redis, cozy-stack keeps that counter in memory: wait for the hour to
end, or restart `cozyt`.
