# API

JSON over HTTPS. Authenticated routes take `Authorization: Bearer <access
token of the twake-webinar client>`. Errors are `{ "error": "<code>" }`. The
shapes are the zod schemas of `packages/api-contract`.

## Session

| Route                               |                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `GET /api/me`                       | The user, organization and role, `isAdmin`, limits, room configuration, maintenance banner, preferences |
| `GET /api/people?q=`                | People of the organization to share with (members seen here, then the contacts service if configured)   |
| `POST /api/auth/backchannel-logout` | OIDC back-channel logout (form `logout_token`)                                                          |

## Rooms

| Route                                          |                                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `GET /api/rooms?q=`                            | Own rooms and rooms shared with the user, with BBB's participant count of the running ones |
| `POST /api/rooms` `{name}`                     | `201`; `409 room_limit`                                                                    |
| `GET /api/rooms/:fid`                          | Details: settings, members, invites, presentation                                          |
| `PATCH /api/rooms/:fid` `{name}`               | Rename                                                                                     |
| `DELETE /api/rooms/:fid`                       | Deletes the room and its recordings in BBB                                                 |
| `PUT /api/rooms/:fid/settings` `{name, value}` | `409 forced_by_organization`                                                               |
| `POST /api/rooms/:fid/access-codes/:name`      | New viewer or moderator code                                                               |
| `POST /api/rooms/:fid/members` `{emails}`      | Share; unknown people become invites until their first sign-in                             |
| `DELETE /api/rooms/:fid/members/:userId`       | Unshare, or leave a room shared with you                                                   |
| `DELETE /api/rooms/:fid/invites/:email`        |                                                                                            |
| `PUT /api/rooms/:fid/presentation?filename=`   | Raw body: PDF, office document or image, up to `PRESENTATION_MAX_BYTES`                    |
| `DELETE /api/rooms/:fid/presentation`          |                                                                                            |

## Meetings

| Route                                                                |                                                                                                                                                                                                       |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/rooms/:fid/public`                                         | What the join page shows, without login                                                                                                                                                               |
| `POST /api/rooms/:fid/start`                                         | For those who may start: `{status: 'joined', url}`; `423 organization_blocked`                                                                                                                        |
| `POST /api/rooms/:fid/join` `{name?, accessCode?, recordingConsent}` | With or without login, rate limited: `joined` with the BBB URL, `waiting`, or `refused` with `authentication_required`, `access_code`, `recording_consent`, `name_required` or `organization_blocked` |
| `GET /api/rooms/:fid/stream`                                         | SSE `status` events `{online}` for the waiting page                                                                                                                                                   |
| `GET /api/presentations/:roomId?expires&token`                       | For BBB: the presentation, on a signed link                                                                                                                                                           |

## Recordings

| Route                                                    |                                                                                                                                              |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/rooms/:fid/recordings`                         |                                                                                                                                              |
| `POST /api/rooms/:fid/recordings/resync`                 | Reads them again from BBB                                                                                                                    |
| `GET /api/recordings?q=`                                 | All recordings of the user's rooms                                                                                                           |
| `PATCH /api/recordings/:recordId` `{name?, visibility?}` | `409 visibility_not_allowed`                                                                                                                 |
| `DELETE /api/recordings/:recordId`                       | Also in BBB                                                                                                                                  |
| `GET /api/recordings/:recordId/file`                     | `{url, size}` of the mp4 of BBB's "video" format, for Drive to download; `409 no_file` when BBB made none or does not serve it (unpublished) |
| `GET /api/rooms/:fid/public-recordings`                  | Public ones, without login                                                                                                                   |

## Administration (organization admins and owners)

| Route                                                      |                                                                   |
| ---------------------------------------------------------- | ----------------------------------------------------------------- |
| `GET /api/admin/rooms?q=`                                  | All rooms of the organization                                     |
| `GET /api/admin/recordings?q=`                             |                                                                   |
| `GET`, `PUT /api/admin/settings`                           | Maintenance banner, switches, limits, visibilities                |
| `GET`, `PUT /api/admin/room-configuration` `{name, value}` | `true`, `false`, `optional` or `default_enabled` per room setting |

## BBB callbacks (same paths as Greenlight)

| Route                                 |                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET /meeting_ended?meeting_id&token` | `token` is our HMAC of the meeting id                                                       |
| `POST /recording_ready`               | Form `signed_parameters`: a JWT HS256 signed with the BBB secret, `{meeting_id, record_id}` |
