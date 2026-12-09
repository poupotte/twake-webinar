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
`docker compose up -d` starts PostgreSQL (roles of `postgres-init.sql`: the
owner migrates, the serving role is no superuser) and RabbitMQ (with the
exchanges of the platform the backend checks), on `127.0.0.1`. With
`--profile app` it also builds and starts the backend (`:8080`) and the
frontend (`:3000`), once `OIDC_CLIENT_SECRET`, `BBB_URL`, `BBB_SECRET` and
`CALLBACK_SECRET` are set, with the SSO settings of `docker-compose.yml`.

- `npm run check`: knip, then for each workspace Rslint, the format check,
  the typecheck, the tests and the build, as the CI does. Lint and format
  settings are in `rstack.config.mjs`; `npm run format` formats.
- Unit tests: `npx vitest run` in `apps/backend`.
- Isolation, event and route tests: the same with
  `RLS_DATABASE_URL=postgres://twake_bbb:...@host/twake_bbb_test`, the serving
  role on a database of their own, migrated like the app's: the event tests
  write to the outbox and the inbox, which the running backend reads.
- Schema changes: edit a `schema.ts`, run `npm run db:generate` in
  `apps/backend` and commit the migration it writes (see
  [deployment](docs/deploy.md#database-migrations)).

## CI

GitHub Actions, as in twake-tasks. A pull request runs the check of each
workspace it touches (`npm audit` of the production dependencies, knip, then
`npm run check` of the workspace) and builds its image. A push to `main`
publishes `ghcr.io/<owner>/twake-webinar-<app>:latest`. A tag
`backend-vX.Y.Z` or `frontend-vX.Y.Z`, whose version matches the app's
`package.json`, publishes that version and a GitHub release with the app's
commits. CodeQL runs on every pull request and every week, `npm audit` every
week (it opens an issue labelled `security`). The end-to-end tests need a
whole Workplace, so the CI does not run them.

## End-to-end tests

`E2E_DOMAIN=<workplace domain> e2e/run.sh [playwright args]` runs them in the
Playwright image against a Workplace where the app is deployed at
`https://bbb.<domain>`, with the users user1, user2 and user3 (password: their
name). `BASE_URL`, `AUTH_URL` and `BBB_SERVER_URL` change the addresses it
derives from the domain. The import test needs
`e2e/fixtures/greenlight-fake.sql` imported first.

Each sign-in creates an OAuth client on the instance for the Twake bar, and
cozy-stack allows 50 of them per instance and per hour. A run signs user1 in
11 times, so about four runs in the same hour make the bar lose its token
(`/auth/token_exchange` answers 404, the Applications button is missing).
Without redis, cozy-stack keeps that counter in memory: wait for the hour to
end, or restart cozy-stack.

## License

GNU Affero General Public License v3.0, see [LICENSE](LICENSE).
