# b-wrap26 — architecture

Design for [b-oss#1087](https://github.com/IanMStevenson/b-oss/issues/1087). Screens are in [SCREENS.md](SCREENS.md).

## Parts

- Styled from the `b-visual` tokens and dark theme.
- A web app of its own at `wrap26.b-oss.dev` (the `b-oss.dev` zone is on Cloudflare), linked from the b-oss website. Package name `b-wrap26`.
- **Worker**: web pages, API, serving stored files.
- **Workflow**: one instance per wrap or video; retries, sleeps and resumes; Cloudflare keeps a finished instance, succeeded or errored, for one day.
- **Render queue**: caps how many containers run at once (a drawing slot each wrap claims in D1, waiting while none is free).
- **Container**: draws cards and encodes video.
- **D1**: small records. **R2**: files, private, served only through the Worker.

## Request-time interfaces (all quick; none does heavy work)

| Route                                                               | Auth           | Does                                                                                                                                    |
| ------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /auth/login`                                                   | none           | Sets a fresh `state` and redirects to Blipfoto to ask for read-only access                                                              |
| `GET /auth/callback`                                                | `state`        | Checks `state`, exchanges the code for a token, confirms it was issued to this app, reads username and privacy, sets an HttpOnly cookie |
| `GET /api/consent`                                                  | cookie         | Current unread comment total, for the page shown before a wrap                                                                          |
| `DELETE /api/session`                                               | cookie         | Sign out on every device; revokes a token not yet consented to (a wrap being made keeps its own)                                        |
| `GET /api/wrap`                                                     | cookie         | State, progress, queue position and estimate, card list                                                                                 |
| `POST /api/wrap`                                                    | cookie         | Queue a wrap (once a day); starts the Workflow                                                                                          |
| `POST /api/wrap/cancel`                                             | cookie         | Stop a running wrap, delete what was read, revoke the token                                                                             |
| `DELETE /api/wrap`                                                  | cookie         | Delete the member's cards, video, link and figures                                                                                      |
| `GET /api/wrap/cards/:n`, `/video`                                  | cookie         | Private files; the video in byte ranges                                                                                                 |
| `POST /api/wrap/video`                                              | cookie         | Request a video for a chosen card set (once a day)                                                                                      |
| `PUT` / `DELETE /api/wrap/share`                                    | cookie         | Create, change or remove the share link                                                                                                 |
| `GET /s/:id`, `/s/:id/wrap.json`, `/s/:id/cards/:n`, `/s/:id/video` | unguessable id | Shared page with link preview, and its files; the video only while the link includes it                                                 |

## Triggered work

| Trigger                | Work                                                                                                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/wrap`       | Workflow: check allowance, list the journal, read entries in checkpointed batches, followers and following, calculate, draw cards, mark ready, revoke any held token |
| `POST /api/wrap/video` | Workflow (the same one): wait for a drawing slot, send the chosen card images to the renderer, store the MP4                                                         |
| Every 15 minutes       | Revoke and delete tokens not consented to within an hour, and any left behind by a wrap that is no longer running                                                    |
| Daily schedule         | Delete expired wraps                                                                                                                                                 |

## Storage

| Where                       | What                                                                                                            | Kept                                                                                                |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| D1 `wraps`                  | username, year, state, progress, protected or not, template version, timestamps                                 | until deleted or expiry                                                                             |
| D1 `shares`, `share_videos` | random id, wrap, chosen cards, when consent was given; which video the link includes, if any                    | as above                                                                                            |
| D1 `tokens`                 | AES-GCM-encrypted read token                                                                                    | from sign-in until the wrap finishes, is cancelled or fails for good; an hour if never consented to |
| D1 `videos`, `video_jobs`   | a wrap's video and any being made: wrap, cards, state, timestamps                                               | until deleted, replaced or expiry                                                                   |
| D1 `accounts`               | keyed hash of the username; the time before which its sessions no longer count                                  | until 31 March 2027, **including after Delete** (which writes nothing to it)                        |
| D1 `usage`, `video_usage`   | keyed hash of the username, today's starts and when a wrap (or video) last finished; a count of wraps per month | until 31 March 2027, **including after Delete**                                                     |
| R2 `raw/`                   | fetched batches (resume points)                                                                                 | deleted when the wrap is ready                                                                      |
| R2 `wraps/`                 | stats JSON, card images, link-area manifest, videos                                                             | until deleted or expiry                                                                             |
| Render queue                | waiting wraps                                                                                                   | transient                                                                                           |
| Device                      | session cookie                                                                                                  | session                                                                                             |

Expiry: 31 March 2027.

## Credentials

- All data for a wrap is read with the member's own read-only token, for public and protected journals alike.
- Request limits are per access token ([API notes](../../packages/b-api/docs/api-general.md#rate-limits)): 450 per 15 minutes ([figure](../../packages/b-api/docs/integration-testing.md#rate-limits)). A year needs about 350 to 390 calls, so each wrap runs within its member's own allowance. The app has a separate allowance.
- Reading an entry with its comments clears that member's unread comment notifications for the entry ([API reference](../../packages/b-api/docs/api-reference.md)). The member is warned, and shown the unread total (`messages/totals/unread`, which has no side effect), before anything is read.
- Sign-in uses Blipfoto's **web app** type with an `https` return address and the authorisation-code flow ([API notes](../../packages/b-api/docs/api-general.md#oauth-for-web-apps)). The token goes from Blipfoto to the Worker and never reaches the browser. The client secret is not sent on the first redirect.
- The Worker confirms a new token was issued to this app (`GET oauth/token`) before trusting the username, and revokes and refuses one whose granted scope includes write access. The token is stored encrypted, for as long as the storage table says, then revoked. A returning member with a finished wrap needs no token, so theirs is revoked at once, unless they signed in through **Make it again**: `GET /auth/login` records that intent against the `state`, and the callback then keeps the token and goes to the consent page.

## Returning members

- A wrap is keyed by username, which is the only account identifier available.
- Because a username can change hands, a sign-in that matches a stored wrap is checked before the wrap is shown: blips recorded in the wrap are read with the new token, without comments. Up to three are tried (fewer if the wrap has fewer), stopping at the first clear answer.

| Result                                                                                            | Meaning                    | Action                                                                                                                         |
| ------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| A tried blip reads and belongs to the signed-in username                                          | same member                | show the wrap                                                                                                                  |
| A tried blip reads and belongs to a different username                                            | the name has changed hands | delete the old wrap and its link; the member starts afresh                                                                     |
| No clear answer: Blipfoto unreachable or rate limiting, or every tried blip deleted or unreadable | unknown                    | neither show nor delete; say we could not confirm the wrap, revoke the token, and offer to sign in again later or get in touch |

- A wrap with recorded blips is only ever deleted by this check on proof of a different owner.
- A wrap with no recorded blips (waiting, failed early, or no blips in the year) has no blips to check and no content to keep. If it is still running, its progress is shown only after the token it holds is confirmed to be for the same username (`GET oauth/token`); otherwise, and in every other such case, the record is discarded and the member goes to the consent page.
- The check happens before the token of a returning member is revoked.

## Sharing and revocation

- Wraps are private until the owner creates a link, after a privacy warning, with extra wording for protected journals.
- Changing or revoking a link needs the owner's session: a Blipfoto sign-in on this site, not since ended by signing out. A revoked link stops working at once.
- A shared journal's privacy setting is not re-checked afterwards.

## Limits and failure

- A year is about 350-390 calls, inside one member's allowance. No shared API queue.
- On a rate-limit reply: keep what was read, sleep until reset, resume. No action from the member. An HTTP 429 with no JSON body is waited out too, 15 minutes at a time.
- A request to Blipfoto is given 30 seconds; one that takes longer counts as unreachable.
- Simultaneous wraps queue only for containers, up to a configured cap; the member sees progress and can close the page.
- If Blipfoto is unreachable: retry with backoff; give up after 24 hours with a clear message.
- If no renderer can be started or answers: retry with backoff; give up after about two hours as our fault. A renderer that is only busy is waited for.
- A run that has written nothing for about three hours, and is not due to wake later, is given up as our fault.
- Each wrap or video marked failed writes one log line (job id, reason, stage; no username).
- Caps on concurrent containers and on wraps per month. Once a day and the monthly cap are enforced from `usage`, so deleting a wrap does not reset them. Only a wrap that finishes counts against either; failed and cancelled ones do not, up to three starts a day. Videos have the same daily rules of their own, and no monthly cap.
- Videos share the drawing slots and give way to wraps: no video takes a slot while a wrap is waiting for one, and where there is more than one slot, videos never hold them all. A renderer takes one job at a time.
- While a video is encoding, its container is allowed a longer idle time (15 minutes instead of 2).
- No e-mail in the first version; a possible later feature.
