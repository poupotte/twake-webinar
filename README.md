# Twake Webinar

The Twake front end of [BigBlueButton](https://bigbluebutton.org), in place of
Greenlight: rooms with a permanent link, meetings, recordings, sharing within
an organization, and an administration per organization. It speaks to BBB
exactly as Greenlight does, so rooms and recordings move between the two.

| Folder | What |
|---|---|
| `apps/backend` | Fastify API, BBB client, callbacks, events, migration tools |
| `apps/frontend` | React 19 single page app (twake-mui, TanStack Query, twake-bar) |
| `packages/api-contract` | The zod types both sides share |
| `cozy-app` | The tile of the app on a workplace (cozy-stack container app) |
| `e2e` | Playwright tests against a running stack |

- [Architecture](docs/architecture.md)
- [API](docs/api.md)
- [Events](docs/events.md)
- [Deployment and migration](docs/deploy.md)

## Develop

Node 24 runs the TypeScript sources directly (type stripping).

- Typecheck: `npx tsc --noEmit -p apps/backend` and `-p apps/frontend`.
- Unit tests: `npx vitest run` in `apps/backend`.
- Isolation tests: the same with
  `RLS_DATABASE_URL=postgres://twake_bbb:...@host/twake_bbb`, the serving role.

