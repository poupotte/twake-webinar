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
week (it opens an issue labelled `security`). The end-to-end tests need the
whole Workplace and do not run in CI.

