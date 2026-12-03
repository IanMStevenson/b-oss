# b-wrapped — architecture

Design draft for [b-oss#1087](https://github.com/IanMStevenson/b-oss/issues/1087). Nothing here is built. Screens are in [SCREENS.md](SCREENS.md).

## Parts

- **Worker**: web pages, API, serving stored files.
- **Workflow**: one instance per wrap; retries, sleeps and resumes.
- **Render queue**: caps how many containers run at once.
- **Container**: draws cards and encodes video.
- **D1**: small records. **R2**: files, private, served only through the Worker.

## Request-time interfaces (all quick; none does heavy work)

| Route                                           | Auth           | Does                                                                                           |
| ----------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------- |
| `GET /auth/callback`                            | none           | Static page: reads the token from the address fragment, checks `state`, posts it               |
| `POST /api/session`                             | Blipfoto token | Confirms the token was issued to this app, reads username and privacy, sets an HttpOnly cookie |
| `DELETE /api/session`                           | cookie         | Sign out                                                                                       |
| `GET /api/wrap`                                 | cookie         | State, progress, queue position and estimate, card list                                        |
| `POST /api/wrap`                                | cookie         | Queue a wrap (once a day); starts the Workflow                                                 |
| `DELETE /api/wrap`                              | cookie         | Delete everything held for this member                                                         |
| `GET /api/wrap/cards/:n`, `/video`              | cookie         | Private files                                                                                  |
| `POST /api/wrap/video`                          | cookie         | Request a video for a chosen card set                                                          |
| `PUT` / `DELETE /api/wrap/share`                | cookie         | Create, change or remove the share link                                                        |
| `GET /s/:id`, `/s/:id/cards/:n`, `/s/:id/video` | unguessable id | Shared page with link preview, and its files                                                   |

## Triggered work

| Trigger                | Work                                                                                                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/wrap`       | Workflow: check allowance, list the journal, read entries in checkpointed batches, followers and following, calculate, draw cards, mark ready, revoke any held token |
| `POST /api/wrap/video` | Encode in the container (once per card set)                                                                                                                          |
| Daily schedule         | Delete expired wraps and stale tokens                                                                                                                                |

## Storage

| Where        | What                                                                            | Kept                           |
| ------------ | ------------------------------------------------------------------------------- | ------------------------------ |
| D1 `wraps`   | username, year, state, progress, protected or not, template version, timestamps | until deleted or expiry        |
| D1 `shares`  | random id, wrap, chosen cards, when consent was given                           | as above                       |
| D1 `tokens`  | AES-GCM-encrypted read token, only while a wrap runs                            | minutes; swept after 24 h      |
| R2 `raw/`    | fetched batches (resume points)                                                 | deleted when the wrap is ready |
| R2 `wraps/`  | stats JSON, card images, link-area manifest, videos                             | until deleted or expiry        |
| Render queue | waiting wraps                                                                   | transient                      |
| Device       | session cookie                                                                  | session                        |

Expiry: 31 March 2027.

## Credentials

- All data for a wrap is read with the member's own read-only token, for public and protected journals alike.
- Request limits are per access token ([API notes](../../packages/b-api/docs/api-general.md#rate-limits)): 450 per 15 minutes ([figure](../../packages/b-api/docs/integration-testing.md#rate-limits)). A year needs about 350 to 390 calls, so each wrap runs within its member's own allowance. The app has a separate allowance.
- Reading an entry with its comments clears that member's unread comment notifications for the entry ([API reference](../../packages/b-api/docs/api-reference.md)). The member is warned, and shown the unread total (`messages/totals/unread`, which has no side effect), before anything is read.
- The session endpoint confirms the token was issued to this app before trusting the username. The token is stored encrypted only until the wrap finishes, is cancelled, fails for good, or an hour passes without consent; then it is revoked.

## Sharing and revocation

- Wraps are private until the owner creates a link, after a privacy warning, with extra wording for protected journals.
- Changing or revoking a link needs a Blipfoto sign-in as the owner. A revoked link stops working at once.
- A shared journal's privacy setting is not re-checked afterwards.

## Limits and failure

- A year is about 350-390 calls, inside one member's allowance. No shared API queue.
- On a rate-limit reply: keep what was read, sleep until reset, resume. No action from the member.
- Simultaneous wraps queue only for containers, up to a configured cap; the member sees progress and can close the page.
- If Blipfoto is unreachable: retry with backoff; give up after 24 hours with a clear message.
- Caps on concurrent containers and on wraps per month.
- No e-mail in the first version; a possible later feature.
