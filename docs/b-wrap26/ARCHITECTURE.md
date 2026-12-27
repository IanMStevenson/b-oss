# b-wrap26 — architecture

Design for [b-oss#1087](https://github.com/IanMStevenson/b-oss/issues/1087). Screens are in [SCREENS.md](SCREENS.md).

Look and branding (b-oss#1160): the pages and the share page share one top bar and footer line (`packages/b-wrap26/src/brand.ts`) and one copy of the logo (`BLIPFOTO_LOGO`, `b-wrap26-core`, also drawn on cards). The Blipfoto colours are local to `web/styles.css`.

## Parts

- Styled from the `b-visual` tokens and dark theme.
- A web app of its own at `wrap26.b-oss.dev` (the `b-oss.dev` zone is on Cloudflare). Package name `b-wrap26`.
- **Worker**: web pages, API, serving stored files.
- **Workflow**: one instance per wrap or video; retries, sleeps and resumes. Cloudflare keeps a finished instance, succeeded or errored, for one day.
- **Drawing slots**: cap how many renders run at once. Each wrap or video claims one in D1, and waits while none is free; there is no separate queue service.
- **Container**: draws cards and encodes video.
- **D1**: small records. **R2**: files, private, served only through the Worker.

## Request-time interfaces (all quick; none does heavy work)

"cookie" means a [session cookie](#credentials). Under `/api/`, any request but a `GET` must also come from the site's own pages (its `Origin` is checked). After 31 March 2027 the routes answer 410.

| Route                                                             | Auth                                    | Does                                                                                                                                                                                         |
| ----------------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /auth/login`                                                 | none                                    | Sets a fresh `state` in a short-lived cookie and redirects to Blipfoto to ask for read-only access                                                                                           |
| `GET /auth/login?to=invite`                                       | none                                    | The same sign-in, for [invite cards](#invite-cards): the callback reads the 2026 journal list and keeps no token                                                                             |
| `GET /api/invite`, `/photos/:n`                                   | cookie                                  | The member's blip count, and photo `n` of their own kept list                                                                                                                                |
| `POST /api/invite/download`                                       | cookie, and a current list              | Counts one card downloaded                                                                                                                                                                   |
| `GET /auth/callback`                                              | `state`                                 | Checks `state`, exchanges the code for a token, confirms it was issued to this app, reads username and privacy, deals with a [returning member](#returning-members), sets an HttpOnly cookie |
| `GET /api/consent`                                                | cookie, token awaiting consent          | Current unread comment total, for the page shown before a wrap                                                                                                                               |
| `DELETE /api/session`                                             | cookie                                  | Sign out on every device; revokes a token not yet consented to (a wrap being made keeps its own). Succeeds, clearing the cookie, if the session has already ended                            |
| `GET /api/wrap`                                                   | cookie                                  | Where the member stands: any refusal to start, wrap and card list, link, video, and any wrap or video being made (state, progress, when it resumes and why, error, number of wraps ahead)    |
| `POST /api/wrap`                                                  | cookie, token awaiting consent          | Checks the daily limits and the monthly cap, records a job and starts the Workflow                                                                                                           |
| `POST /api/wrap/cancel`                                           | cookie                                  | Stops a wrap being made (or clears a failed one), deletes what was read, revokes the token. A finished wrap stays                                                                            |
| `DELETE /api/wrap`                                                | cookie                                  | Deletes the member's cards, video, link, figures, any job and token, and clears the cookie in that browser. Some [records are kept](#storage)                                                |
| `GET /api/wrap/cards/:n`, `/video`                                | cookie                                  | Private files; the video in byte ranges. `?use=download` marks a save, which is counted (see [daily counts](#daily-counts))                                                                  |
| `GET /api/admin/stats`                                            | cookie, and the username is in `ADMINS` | The [daily counts](#daily-counts), all time and by day. Anyone else is answered as for a missing page                                                                                        |
| `POST /api/stats/share`                                           | cookie, and a finished wrap             | Counts a share started: the page calls it when Share is tapped for cards or a video, which it had already fetched                                                                            |
| `POST /api/wrap/video`                                            | cookie                                  | Checks the daily limits and starts the Workflow to make a video of a chosen card set                                                                                                         |
| `PUT` / `DELETE /api/wrap/share`                                  | cookie                                  | Create, change or remove the share link                                                                                                                                                      |
| `GET` (or `HEAD`) `/s/:id`, `/s/:id/wrap.json`, `/s/:id/cards/:n` | unguessable id                          | Shared page with link preview, and its files                                                                                                                                                 |

## Triggered work

| Trigger                              | Work                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/wrap`                     | Workflow: list the journal, read entries in checkpointed batches, followers and following, calculate, draw cards, record the wrap, then delete what was read and any wrap and video it replaces, and revoke the token                                                                                                                 |
| `POST /api/wrap/video`               | Workflow (the same one): wait for a drawing slot, send the chosen card images to the renderer, store the MP4 in place of any earlier one                                                                                                                                                                                              |
| Every 15 minutes (the only schedule) | Revoke and delete tokens not consented to within an hour, and any left behind by a wrap that is no longer being made; mark as failed any wrap or video that has stopped making progress; delete any `accounts` row still keyed by a plain username. After 31 March 2027, instead: revoke every token and delete all files and records |

## Job states

A wrap being made has one row in `jobs`, whose `state` is one of these. There is no finished state: the row is deleted, and the row in `wraps` is the record of the wrap. Cancelling deletes the row too.

| `state`   | Meaning                                                                               | Set by                                                                                   | Read by (besides showing progress on the pages)                                                                            |
| --------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `waiting` | accepted, nothing read yet                                                            | `POST /api/wrap`                                                                         |                                                                                                                            |
| `reading` | listing the journal and reading blips                                                 | the Workflow's listing and reading steps                                                 |                                                                                                                            |
| `people`  | reading followers and following, then calculating                                     | the Workflow's `people` step                                                             |                                                                                                                            |
| `queued`  | waiting for a drawing slot, or to try drawing again                                   | the drawing step, when no slot is free or an attempt fails                               | the count of wraps ahead; videos give way to a wrap waiting for a slot                                                     |
| `drawing` | holds a drawing slot; stays so while the wrap is recorded and cleared up              | claiming a slot                                                                          | the count of slots in use; the count of wraps ahead                                                                        |
| `failed`  | given up; `error` is `no-blips`, `unreachable`, `photo`, `access-ended` or `internal` | the Workflow giving up; `POST /api/wrap` if the Workflow cannot start; the 15-minute run | the Workflow, which stops; the Problem screen; sign-in and the 15-minute run, which treat the wrap as no longer being made |

While a job pauses, `resume_at` says until when and `resume_why` why: `limit` (Blipfoto's request limit, or waiting for a slot or a busy renderer), `unreachable` (Blipfoto, or a photo that could not be fetched) or `renderer`.

A video being made has a row in `video_jobs` with the states `waiting`, `queued`, `drawing` and `failed`, set the same way (`POST /api/wrap/video` in place of `POST /api/wrap`). It has no `error`; the row is deleted once the video is recorded.

## Storage

D1 tables are defined in [`schema.sql`](../../packages/b-wrap26/src/schema.sql). `member` is the lower-cased username, except in `accounts`. "Expiry" is the removal of everything after 31 March 2027.

| D1 table               | Columns                                                                                                                                       | Holds                                                                                                      | Kept                                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `accounts`             | `member`, `sessions_from`                                                                                                                     | a keyed hash of the username; the time before which its sessions no longer count                           | until expiry, **including after Delete** (which writes nothing to it)                                        |
| `wraps`                | `member`, `id`, `username`, `protected`, `made_at`                                                                                            | a finished wrap                                                                                            | until replaced, deleted, found to belong to a previous holder of the name, or expiry                         |
| `jobs`                 | `member`, `id`, `username`, `protected`, `state`, `blips_read`, `blips_total`, `resume_at`, `resume_why`, `error`, `created_at`, `updated_at` | a wrap being made, or one that failed                                                                      | until the wrap is made, cancelled, deleted, discarded at a later sign-in, replaced by a new start, or expiry |
| `shares`               | `member`, `id`, `cards`, `consented_at`                                                                                                       | the share link: its random id, the chosen cards by key, when consent was given                             | until the link is turned off, the wrap is deleted, or expiry                                                 |
| `tokens`               | `member`, `ciphertext`, `nonce`, `purpose`, `created_at`                                                                                      | the read token, AES-GCM encrypted; `purpose` is `consent` or `job`                                         | from sign-in until the wrap is made, is cancelled or fails for good; about an hour if never consented to     |
| `videos`               | `member`, `id`, `wrap_id`, `cards`, `made_at`                                                                                                 | a wrap's finished video                                                                                    | until replaced, its wrap is replaced or deleted, or expiry                                                   |
| `video_jobs`           | `member`, `id`, `wrap_id`, `cards`, `state`, `resume_at`, `resume_why`, `created_at`, `updated_at`                                            | a video being made, or one that failed                                                                     | until the video is made, another is asked for, its wrap is replaced or deleted, or expiry                    |
| `usage`, `video_usage` | `member_hash`, `starts_day`, `starts`, `finished_at`                                                                                          | a keyed hash of the username, the starts on the latest day, and when a wrap (or video) last finished       | until expiry, **including after Delete**                                                                     |
| `months`               | `month`, `wraps`                                                                                                                              | how many wraps finished in each month; nothing about members                                               | until expiry                                                                                                 |
| `invites`              | `member`, `count`, `photos`, `made_at`                                                                                                        | what a member's invite cards are drawn from: the 2026 blip count and up to 144 thumbnail addresses         | seven days, or until sign out, Delete, a new owner of the name, or expiry                                    |
| `invite_users`         | `member_hash`                                                                                                                                 | a keyed hash of each username that has signed in for invite cards, to count each once                      | until expiry, **including after Delete**                                                                     |
| `daily_counts`         | `day`, `measure`, `count`                                                                                                                     | how many times each of the [counted things](#daily-counts) happened on each UTC day; nothing about members | **after expiry too, and after Delete**; the only table `wipe` leaves                                         |

| Elsewhere             | What                                                                                                                                                                                  | Kept                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Workflow instance     | the job id, `member` and the small results of its steps                                                                                                                               | while it runs, and one day after it finishes, **including after Delete**                        |
| R2 `raw/{job id}/`    | what has been read: the list of blips, batches of entries, followers and following                                                                                                    | until the wrap is made, fails or is cancelled                                                   |
| R2 `wraps/{wrap id}/` | figures (`stats.json`), card images, `manifest.json` (card titles, descriptions and links), the video                                                                                 | until the wrap fails, is cancelled, replaced or deleted (a video also when replaced), or expiry |
| Device                | session cookie (7 days); sign-in `state` cookie (10 minutes); cards and video in the browser's private cache (up to an hour); until launch, a note that the welcome page was unlocked | as shown                                                                                        |

## Invite cards

Cards that invite people to Blipfoto (b-oss#1191), for any member, with or without a wrap. Sign-in reads only the journal list (`entries/journal`), so nothing is marked as read, and the token is ended straight away. (A member with a stored wrap has up to three blips read, without comments, to check the name is still theirs.) The pages draw the cards on a canvas and save them as PNGs: no Workflow, container or stored image. Blipfoto's image host sends no CORS header, and a canvas holding its images could not be saved, so the Worker passes each photo through. It takes no address from the browser, only a number into the member's own list. This adds the `invites` and `invite_users` tables.

## Daily counts

For the admin screen (b-oss#1138): one row of `daily_counts` per day and measure, added to as things happen. A count that cannot be kept is logged and never stops what was being counted. Nothing in them says who, so they stay after Delete and after expiry.

| Measure            | Counted when                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `new-users`        | a wrap is started by a member with no `usage` record, which outlives Delete: their first ever start                                                                               |
| `wraps`            | a wrap is recorded, remakes included                                                                                                                                              |
| `videos`           | a video is recorded                                                                                                                                                               |
| `card-downloads`   | a card is fetched with `use=download`. The pages put it on the first card of what is saved only (a single card, or a zip), so a zip counts once. Looking at a card is not counted |
| `video-downloads`  | the video is fetched with `use=download`, as a whole or from its start: not the later pieces of one download, nor playing it                                                      |
| `shares`           | `POST /api/stats/share`: Share was tapped for cards or a video. The files are fetched before the tap, so a fetch cannot tell, and whether the share was sent is not known         |
| `links`            | a link is created, not changed                                                                                                                                                    |
| `link-views`       | `GET` of a link's page `/s/:id`, not its cards, nor a `HEAD`                                                                                                                      |
| `invite-users`     | a member signs in for Help promote Blipfoto for the first time ever                                                                                                               |
| `invite-downloads` | a card is downloaded on that screen                                                                                                                                               |

**The admin screen** is the page at `/#admin`, with no link to it. It needs a sign-in as a username in `ADMINS` (`wrangler.toml`, lower-cased on use). The Worker answers `GET /api/admin/stats` for those only; the page asks for it on opening and shows a graph for each measure, a range switch (14 days, 30 days, All) and the all-time totals. All, once there are more than 45 days of counts, draws a column for each week.

## Credentials

- All data for a wrap is read with the member's own read-only token, for public and protected journals alike.
- Request limits are per access token ([API notes](../../packages/b-api/docs/api-general.md#rate-limits)): 450 per 15 minutes ([figure](../../packages/b-api/docs/integration-testing.md#rate-limits)). A year needs about 350 to 390 calls, so each wrap runs within its member's own allowance. The app has a separate allowance.
- Reading an entry with its comments clears that member's unread comment notifications for the entry ([API reference](../../packages/b-api/docs/api-reference.md)). The member is warned, and shown the unread total (`messages/totals/unread`, which has no side effect), before anything is read.
- Sign-in uses Blipfoto's **web app** type with an `https` return address and the authorisation-code flow ([API notes](../../packages/b-api/docs/api-general.md#oauth-for-web-apps)). The token goes from Blipfoto to the Worker and never reaches the browser. No client secret is used: the Worker holds none, and neither the redirect nor the code exchange sends one.
- The Worker confirms a new token was issued to this app (`GET oauth/token`) before trusting the username, and revokes and refuses one whose granted scope includes write access. The token is stored encrypted, for as long as the storage table says, then revoked. A returning member with a finished wrap needs no token, so theirs is revoked at once, unless they signed in through **Make it again**: `GET /auth/login` records that intent against the `state`, and the callback then keeps the token and goes to the consent page.
- The session is a signed cookie holding the username and whether the journal is protected, good for 7 days from sign-in. **Sign out** ends the member's sessions on every device, copies of the cookie included. Deleting the wrap only clears the cookie in that browser. Sessions are also ended when a later sign-in keeps its token for consent without a stored wrap having confirmed whose the name is. The time they were ended is kept in `accounts`.

## Returning members

- A wrap is keyed by username, which is the only account identifier available.
- Because a username can change hands, a sign-in that matches a stored wrap is checked before the wrap is shown: blips recorded in the wrap are read with the new token, without comments. Up to three are tried (fewer if the wrap has fewer), stopping at the first clear answer.

| Result                                                                                            | Meaning                    | Action                                                                                                                         |
| ------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| A tried blip reads and belongs to the signed-in username                                          | same member                | show the wrap                                                                                                                  |
| A tried blip reads and belongs to a different username                                            | the name has changed hands | delete the old wrap and its link; the member starts afresh                                                                     |
| No clear answer: Blipfoto unreachable or rate limiting, or every tried blip deleted or unreadable | unknown                    | neither show nor delete; say we could not confirm the wrap, revoke the token, and offer to sign in again later or get in touch |

- A wrap with recorded blips is only ever deleted by this check on proof of a different owner.
- With no finished wrap, only one being made or failed, there are no recorded blips to check and no content to keep. If it is still running, its progress is shown only after the token it holds is confirmed to be for the same username (`GET oauth/token`); otherwise, and in every other such case, the record is discarded and the member goes to the consent page.
- The check happens before the token of a returning member is revoked.

## Sharing and revocation

- Wraps are private until the owner creates a link, after a privacy warning, with extra wording for protected journals.
- Creating, changing or revoking a link needs the owner's session: a Blipfoto sign-in on this site within the last 7 days, not since ended by signing out. No fresh sign-in is asked for. A revoked link stops working at once.
- A link follows the member's current wrap, keeping the choice of cards.
- A shared journal's privacy setting is not re-checked afterwards.

## Limits and failure

- A year is about 350-390 calls, inside one member's allowance. No shared API queue.
- On a rate-limit reply: keep what was read, wait, resume. No action from the member. While reading blips the wait is until the reset Blipfoto reports; otherwise 15 minutes. An HTTP 429 with no JSON body is waited out too, 15 minutes at a time.
- A request to Blipfoto is given 30 seconds; one that takes longer counts as unreachable.
- Simultaneous wraps queue only for containers, up to a configured cap; the member sees progress and can close the page.
- If Blipfoto is unreachable: retry with backoff; give up after 24 hours with a clear message.
- If a photo cannot be fetched while drawing: retry with backoff; after about an hour of such waits, end the wrap with a message of its own.
- If no renderer can be started or answers: retry with backoff; give up after about two hours as our fault. A renderer that is only busy is waited for.
- A run that has written nothing for about three hours, and is not due to wake later, is given up as our fault.
- Each wrap or video marked failed writes one log line (job id, reason, stage; no username).
- Caps on concurrent renders (`MAX_RENDERS`) and on wraps per month (`MONTHLY_CAP`, checked when a wrap is started). A wrap can be made again 24 hours after one finishes, and started at most three times in a day (UTC). Failed and cancelled wraps count only towards the three starts. The daily limits are enforced from `usage` and the monthly cap from `months`, so deleting a wrap resets neither. Videos have the same daily rules of their own (`video_usage`), and no monthly cap. Usernames in `ADMINS` are not held to the daily rules; the monthly cap still applies to them.
- Videos share the drawing slots and give way to wraps: no video takes a slot while a wrap is waiting for one, and where there is more than one slot, videos never hold them all. A renderer takes one job at a time.
- A renderer container is left running for 20 seconds after its last job, and allowed 15 minutes while it has one in hand.
- No e-mail in the first version; a possible later feature.
