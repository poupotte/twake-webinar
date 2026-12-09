# Database functions

Row level security reads the tenant of each transaction through SQL functions, and the public requests and BBB callbacks learn the tenant of a room through two `SECURITY DEFINER` lookups. drizzle-kit cannot generate functions, so each one lives here, in `functions/`, in the form PostgreSQL prints it back (`pg_get_functiondef`), ending with a semicolon. The migrations in `../drizzle` still apply every change. `src/sqlSource.test.ts` fails when a file and a migrated database disagree, or when one has a function the other lacks.

- `app_org()`, `app_user()`, `app_email()`, `app_room()`, `app_system()`: the settings `app.org_id`, `app.user_id`, `app.email`, `app.room_id` and `app.system` that `enterTenant` sets for the transaction, empty as null.
- `room_in_tenant(org, owner, id)`: the policy of `rooms`. A room is seen by its organization, by its owner when it has none (B2C), by a public request on it alone, and by system work. The rows of a room follow it through the restrictive policy `room` of each table.
- `public_room_tenant(friendly_id)` and `meeting_room_tenant(meeting_id)`: the id and organization of a room, by its link or its meeting, and nothing else. They run as their owner; `PUBLIC` may not call them, the serving role is granted them at each migration.

What drizzle-kit cannot say about tables is written in the migrations by hand too: `FORCE ROW LEVEL SECURITY` on every table (`src/rls.test.ts` checks it), and the `REVOKE` on the lookups.

To change a function:

1. Edit its file here.
2. Run `npm run db:sql -w @twake-webinar/backend <name>`. It generates a custom migration holding every file here that the branch changed since `origin/main`.
3. Run the database tests. A mismatch prints the expected content of the file; copy it in.
