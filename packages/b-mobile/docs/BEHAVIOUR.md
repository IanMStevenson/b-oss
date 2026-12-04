# b-mobile — current behaviour

What the app does today, derived from reading `packages/b-mobile/src` as of 2026-10-08, to help
agents fix and maintain the working app. If this file and the code disagree, the code wins: fix
this file. Design: [ImplementationSpec/app-architecture.md](ImplementationSpec/app-architecture.md).
Known Blipfoto API limits: [AppLimitations.md](AppLimitations.md). Paths are relative to `src/`.

## Navigation shell (`app/AppShell.tsx`, `app/routes/AppRoutes.tsx`)

- One `IonMenu` (header button only; edge-swipe off) and one router outlet; in-screen tabs are
  component state, not routes. `/` redirects to `/browse`; launch lands on Browse unless a deep
  link, share or push tap routes elsewhere.
- Menu (lucide icons): your account row at the top (avatar + username; opens your own profile) or
  Sign in when signed out · Comments, Notifications (signed in; unread badges, and a red dot on the header menu button while either is unread), New entry
  (read-write only) · Browse, Map, Search · Settings | Help. A muted "b-mobile {version}" footer is
  pinned to the bottom of the drawer (above the safe-area inset) and opens Help. Accounts and
  Hidden members are reached from Settings; the header avatar (2+ accounts) opens the switcher.
  The version is shown only in the menu footer.
- No view stack: leaving a screen unmounts it and Back rebuilds it. `data/resumeCache.ts` (memory,
  10-minute TTL) restores Browse's tab and grid page; `useScrollResume` restores entry scroll.
- The route table is keyed by the active account id: switching account rebuilds the current screen.
- Android Back on `/browse` does nothing (no exit); an open menu or overlay closes first
  (`app/hardwareBack.ts`).
- Header "b-mobile" text is a button: it goes home (Browse) and clears the page stack; on Browse it
  scrolls to the top. Compose, Edit, the description editor and the location picker ask to discard
  first when there are unsaved changes. The header shows ☰ for a screen reached from the menu and ←
  for one reached by tapping something inside another screen (every in-app push marks itself);
  screens never in the menu always show ←, as do Settings and Help (visits, not destinations: Back returns to where the user came from, falling back to Browse with no history). Closing the full-screen photo and saving an edit pop
  history rather than stacking a second Entry.
- Header account indicator: only with 2+ stored accounts. Tap opens the switcher overlay
  (`app/AccountSwitcherOverlay.tsx`): tap to switch instantly; a needs-sign-in account (red) goes to
  `/accounts?reauth=<id>`; Manage accounts row.

## Screens

- **Browse**: 7 tabs — Recent, Following\*, Me\*, Popular, Milestones, New Blippers, Nearby
  (\*signed in). Only the active tab is mounted; choosing a tab starts it at page 1. Recent has a
  fixed 900-entry total; Me shows a calendar and the profile's entry total; Nearby needs location
  ("Allow location" button if refused or no fix). On Android, Nearby, the map's my-location button and
  the location picker request a precise fix (b-oss#1109); approximate access also works.
- **Source-list bar** (b-oss#819): opening an entry from a _source-list_ grid (Browse
  Recent / Following / Popular / Milestones / New Blippers / Nearby, Search entries, Tag entries, a
  profile's Faves — not Me or a journal's own Entries grid, where journal prev/next already does the
  job) shows a bar at the bottom of the entry screen (header green, header depth, above the system
  navigation area, which is painted the same green while it shows; the content scrolls clear of
  it). It steps through the list you came from, not the journal; journal prev/next and swipe work as
  normal. Left arrow = further along the grid's reading order (second result, third…), right arrow =
  back towards the first item, so on a newest-first feed it matches the journal's timeline (older on
  the left). It is defined by list position, so it also works for lists that are not date-ordered.
  Swiping the bar (horizontal only; it overrides the entry's page swipe in its own area via
  `data-no-swipe`) does the same, mirrored like the journal swipe. The first item greys out the
  right arrow; the true end of the list greys out the left; no wrapping. At the last loaded entry it
  fetches the next page (and the previous one when a grid had jumped ahead). The caption reads
  "Navigating: " plus the source ("Recent", "Search Results", "pinetrees Faves", "#tag"). Tapping it
  opens a sheet, with a close (X) at the top right, whose one line is "Navigating: " plus where from ("Recent",
  `Search "@cyclops kittens"`, `Tag #sunset`, "pinetrees Faves"); then Hide navigation bar / Turn off in Settings. It remembers one record: the entry it
  last drew on. It shows whenever the entry screen is on that entry again by any route (Back,
  journal prev/next, links), is cleared by a source-list grid appearing or by Hide, and never changes
  the setting. Settings → Appearance → "Grid View Navigation Bar" (opt-in, off by default) turns it
  on; with it off the bar never shows. Code: `state/sourceNavStore.ts`, `components/SourceNavBar.tsx`.
- **Search**: Entries and People tabs, debounced. **Tag entries**: one paged grid. **Map**
  (Leaflet raster tiles, lazy; a top-right button switches to a satellite view with labels and back — Map and location picker; it opens on the road map each time): one page per debounced viewport; `?entry=` opens its popup
  (only that pin); tapping a popup opens the entry; zoom buttons and a my-location button (a blue
  dot). Known Mercator limit: a pin beyond about ±85.05° latitude is drawn on the map's top or
  bottom edge, with its true coordinates in the detail. Location picker: tap to place a draggable pin.
- **Entry**: b-view `EntryDetail` plus app slots. Prev/next replaces the route. Journal prev/next
  treats entries as a timeline, oldest left and newest right: the left arrow (and ←) goes to the
  older entry, the right arrow to the newer, and a swipe is mirrored like a page turn (swipe left =
  newer, swipe right = older). Grids are inverted from this: newest first, top-left, older to the
  right and below. Star and Favourite
  are one-way (no unstar). Inline comment/reply/edit composers, with unsent text kept in memory per
  target (`data/commentDrafts.ts`). Reply/Edit/Delete per comment follow the API's `actions` flags;
  Report and Hide member (same confirmation as Hide user) on others' comments. Author block with Follow/Following/Requested. Others' entries: Report
  and Hide user in the star/favourite pill, and again as muted underlined "Report" / "Hide user"
  text links at the foot of the page. Own entries: Download photo (read-only too; own journal only, `flows/downloadFlow.ts`),
  Edit and Delete (read-write). Tags → `/tag`, location → `/map?entry=`, fullscreen button or
  double-tap → `/photo`. Calendar and ±1-year history need a signed-in account. Extra photos (b-oss#941):
  after the entry loads, its extras are read from the public entry page (`data/entryExtras.ts`, b-api's
  `fetchEntryExtras`, page text via `platform/siteText.ts`) and shown as thumbnails; cached for the session,
  nothing and no error when there are none or the fetch fails (retried next open). Standard resolution only.
- **Photo**: b-view Lightbox, zoom/pan, retry on image error. Opens on the main photo, with any extras after it (standard resolution); the arrows, keys and swipes step through them only and never move to another entry (hidden for a single image). The main photo's fullscreen button, a double-tap and every extra's thumbnail all open this same screen, on the tapped photo. **New entry**: Take / Choose photo, or a shared photo.
- **Compose details**, **Location picker**: see Compose. **Edit entry**: title, description, tags,
  date (same picker as a new entry; taken days are greyed out; sent only if changed), location, replace photo, Delete entry; Save sends the change and waits
  ("Saving your changes… Please don't leave the app until the upload completes."), then returns to
  the entry. If it fails, the form stays with the edits intact, the error shown and the button
  reading Retry (b-oss#730).
  **A replacement photo with a thumbnail the member chose** (b-oss#1062): Blipfoto's API ignores a
  thumbnail selection when an entry's photo is replaced (the website applies it), so Save does not send
  it. If the member changed the selection from the default, Save shows a decision screen instead: "The
  Blipfoto API has a bug and doesn't accept thumbnail edits on replacement images", a link to the entry's
  edit page on the website, and three choices: (1) continue with the default thumbnail (saved without
  the selection); (2) delete the current entry and post the edits as a new entry (asked once more,
  being irreversible: likes, hearts, comments, view count and existing extras are lost; the new entry
  gets the same photo, details, date, position, selection and any extras just added; the delete runs
  first, and if the post fails after it the edits are kept as a new-entry draft with the reason);
  (3) cancel the edits, which asks the usual "Discard changes?" first. The default is a solid button and the other two are outlined; only the second goes on to a screen of its own, in red. No decision screen when only the photo is replaced, or the selection is still
  the default (`flows/thumbnailDecision.ts`).
  In Edit, turning "Add to map" on for an entry whose position the app doesn't hold (the entry's
  `location` is hidden while the map is off, though Blipfoto keeps the co-ordinates) looks it up
  immediately, not queued (`data/entryLocation.ts`): map on without a position, read the entry
  back, map off again, then the picker opens at that position; confirming and saving switches the
  map on for good. With no stored position the picker opens empty; if the entry can't be hidden
  again the screen says it is showing on the map, and Save switches it off.
- **Biography editor** (`/compose/description`, despite the path): from Settings → Profile.
- **Report** (entry, comment, member): read-write accounts get the in-app form: five reasons (at
  least one required) plus note. The API accepts reports only with a read-write user token, so
  signed out or read-only, Report shows "Blipfoto requires reports via Zendesk unless you are
  signed in using Read/Write mode" (Cancel / Continue), and Continue opens Blipfoto's support
  request form (`blipfoto.zendesk.com/hc/en-gb/requests/new`) (`flows/useReport.tsx`). A comment report
  uses the entry endpoint with a prefilled note `<user>'s comment: "<excerpt>"`; a member report
  (profile Flag, only when they have a visible latest entry) is sent against their latest entry with
  `Reporting the member <user>, not just this entry: `. Afterwards offers to hide.
- **Profile** (`/me`, `/user/:u`, one component): tabs About, Entries, Faves, Followers, Following; opens on Entries.
  Stat row: entries; Follow/Following/Request sent (others) or Pending requests (own, protected
  journal); Awards. Report (when they have a visible entry) and Hide/Unhide for others. Tapping the profile picture opens it full size in an overlay (natural size, shrunk to fit; tap or Android Back closes).
- **Followers/Following**: people list; Remove follower on your own followers. **Pending
  requests**: Approve/Refuse, then offers to hide. **Refused followers**: Allow, immediate.
- **Awards**: whole catalogue from the API; earned = `added_stamp !== null`; `secret` → "Secret".
- **Settings**: hub reachable signed out. App settings (always enabled): Appearance (theme, account
  picture style with two or more accounts, thumbnail grid zoom bar / pagination / margins, entry
  photo size, and a captioned Links section with the open-blipfoto.com-links-in-app toggle),
  Reminders (daily reminder, per read-write account), Accounts (also holds the confirm-account
  toggle, with two or more accounts), Hidden members. Blipfoto account settings: Details & journal
  (real name, country, language, find-me-by-name, journal title, protected, comments: one form, one
  Save, one `saveUserSettings` call, one discard prompt), Profile, Notification settings (all
  disabled signed out), Refused followers (protected journal only; stays in Settings). Server-backed
  sections use Save/Cancel; device settings apply at once. Pages are `/settings/{appearance,
reminders,details,profile,notifications}`; the old `/settings/{general,journal,app,browsing}`
  redirect to `details` / `appearance`.
- **Theme** (App settings → Appearance): System (default), Light, Dark, Mid. System
  follows Android's dark-theme setting and picks Light or Dark, never Mid. Stored in device prefs and
  mirrored to `localStorage` so `index.html` can apply it before first paint. The theme is the
  `data-theme` attribute on `<html>`, which b-visual's opt-in `themes.css` re-points the colour
  tokens for (`src/theme/theme.ts`); Mid counts as dark for the system bars, `color-scheme` and Android's night mode (`ThemePlugin`, which
  also paints the window/WebView background natively at launch). The map is always the light style and
  doesn't change with the theme.
- **Help & about**: static (icon guide, safety & privacy, licences). **Hidden members**: Unhide.
- **Accounts**: list, tap to switch, Add account (→ `/sign-in`); row menu: switch read-only/
  read-write, Disconnect account, Delete account (explains, then opens blipfoto.com settings —
  there is no delete API). Rows show mode and notification status (on / off / needs sign-in).

## Read-only mode and write gating

- The only write test is `useCanWrite()`: the active account's granted scope is `read,write`
  (`state/accountsStore.ts`). The scope comes from `GET oauth/token`, never the requested scope.
- `WriteGuardRoute` wraps `/compose`, `/entry/:id/edit`, `/entry/:id/report` (Report itself never
  routes there without write access; see Report above). Signed out: the sign-in prompt (see Sign-in
  and accounts) — Sign in now goes to `/sign-in` and back to the screen afterwards, Cancel goes
  Back. Read-only: upgrade prompt "This account is read-only" — Switch to read-write goes to
  `/accounts?upgrade=<id>`, which opens that account's switch-to-read-write confirmation straight
  away (and returns Back on success); Not now goes Back.
- Entry page: star, favourite, comment, follow, Edit and Delete are hidden for a read-only
  account. Signed out, tapping star, favourite, comment or follow (also Follow on a profile) shows
  the sign-in prompt; nothing else happens until the user is signed in and taps again.
- Profile Follow, request/refused actions and Remove follower show for read-only accounts but
  open the upgrade prompt. Settings sections show values disabled: "This account is read-only."
- `/compose/details`, `/compose/location`, `/compose/description` are not route-guarded.
- Optional "Confirm account before star, favourite or comment" (on by default; needs 2+
  accounts) shows an account picker before those three actions (`flows/useAccountConfirmGate.tsx`).
- Comments off on a journal (`actions.comment === 0`): "Comments are turned off for this journal."

## Hidden members (`state/hiddenMembersStore.ts`)

- Device-local and installation-wide (one list whichever account is active, signed out too), keyed
  by username; never sent anywhere. A list stored per account by an earlier build is merged on load.
- Grids: mid-grey tile with a white image glyph, labelled "hidden user" (no title or image). Entry: "You've hidden this member." + Unhide.
  Their comments and reply subtrees are removed. Comments inbox: exact filter. Notifications inbox:
  best-effort, from profile links in `content_html`. Map: no marker. People lists: "(Hidden)".

## Compose and upload (`flows/composeFlow.ts`)

- Photo check (`data/photoValidation.ts`): JPEG or PNG, one edge ≥ 600 px, 1 KB–20 MB. Avatars:
  one edge ≥ 300 px, picked file ≤ 40 MB (cropped and re-encoded before upload).
- Date defaults to the day the photo was taken (b-oss#989): EXIF DateTimeOriginal, else DateTimeDigitized,
  else DateTime (calendar date as written, no time-zone conversion), else the file's modified time, else
  today. Camera and webcam captures use now. Publish is enabled only when
  `journal/day` says the date is free; otherwise "You already have an entry for that day." (with
  View that entry), "That date is in the future.", "That date is too far in the past." or "You
  can't publish an entry for that date." (`data/journal.ts`).
- Title max 50, tags max 255, inline BBCode description. Crop only for members
  (`details.member === 1`), by tapping the thumbnail ("Choose thumbnail" overlay), then "Cancel" or "Use thumbnail", sent as `thumbnail_crop`. "Add to map" is off by default and opens the location picker.
  "Choose from device" uses the native `PhotoPick` plugin, which returns the photo's embedded GPS
  (Android 17+: the system's "Include location info?" prompt; Android 10-16: an
  `ACCESS_MEDIA_LOCATION` prompt; else none). The position is kept in the draft and sent with the
  entry (`lat`/`lon`) but shown on the map only once the user turns "Add to map" on (the picker
  then opens at it). Turning it off keeps the position. The phone's own location is never used.
  "Take a photo" first asks for precise location access (approximate also works; a refusal still takes the photo): the
  system camera embeds where the photo was taken only when the requesting app holds a location
  permission. That embedded position is read from the capture the same way.
  Back with changes asks "Discard this entry?".
- Publish happens in place (`flows/composeFlow.ts`, b-oss#730): the form shows "Publishing your
  entry… Please don't leave the app until the upload completes." and the call goes to Blipfoto
  with the draft account's token, straight from the picked photo. On success the screen becomes a
  completion view: "Your entry has been published", the photo, "You now have N entries" (from one
  profile call after publishing; left out if that call fails), **View entry** and **Add another**
  (back to `/compose`). The account's reminder is rescheduled to skip today. On failure the form
  stays with the draft intact, the error (with its cause) shown and the button reading Retry; a
  retry after Blipfoto had in fact accepted the entry fails, since the date is taken. A rejected
  token is a forced logout. There is no queue and no Uploads screen; an older version's saved
  queue and copied photos are deleted unsent at launch (`discardLegacyUploadQueue`).
- Extra photos (b-oss#1037, members only, Android and the desktop shell): the API has no extras
  upload for our app type, so after the entry is published through the API the app adds extras by
  driving Blipfoto's own edit page (`flows/extrasFlow.ts`, `platform/siteExtrasScripts.ts`,
  `platform/siteSession.ts`): an off-screen WebView (Android `SiteSessionPlugin`) or hidden window
  (shell `site-window.ts`) loads `/entry/<id>/edit`, hands the page's own uploader the photos,
  presses its Save, then reloads the page and counts the extras (the save is not trusted). Compose
  details shows an "Extra photos" block (up to 10). The first **Add an extra photo** checks the
  stored website session; if there is none (or it is another member) it asks "Do you sign in to
  Blipfoto with an email address and password?": Yes opens Blipfoto's own sign-in page (the password
  never passes through the app; the cookie stays in the WebView's store); No explains that a Facebook
  or Twitter member can set a password with "Forgotten your details?" (their social sign-in keeps
  working) and offers the sign-in page. After publishing, the completion view shows "Adding your
  extra photos…" and then the count added. Any failure (not signed in, another member, no
  membership, an unexpected page, a timeout, not kept, or a partial result) says what happened and
  offers **Open the edit page** in the system browser; the entry itself is never affected.
  Signing in to the app in the in-app browser (Android's WebView, the desktop sign-in window) also logs
  the member into the website, and that login is kept as the account's website session, so the
  question above is only asked when there is no such session (a sign-in in the system browser, or a
  session that has ended). It is adopted only once the round is known to be for that member
  (b-oss#1064, site-session.md).
  The website session is kept in the WebView's (or the shell window's) own cookie store, not the
  OS keystore, and reused until Blipfoto says it has ended (its "remember me" cookie survives an
  app restart). The desktop shell keeps one session per account (a partition named for it), so one
  member's session is never in use while another is selected; removing an account deletes its
  session (`forgetSiteSession`). Every page script is given the member the app is acting for and
  refuses to do anything unless the page says exactly that member is signed in (otherwise the
  extras block says the website is signed in as someone else and offers to sign in as the right
  one); this is checked in the same page load as the action, on every platform. Cached extras are
  per account.
  Edit entry (b-oss#1041) has the same block (`ExtraPhotosEditor`): the entry's current extras are
  read from its website edit page (needs the session; else the same "Extras require a web login"
  notice), each with a × that marks it for removal (a ↺ undoes it) and a + tile that adds more.
  Nothing is sent until **Save**: the entry is saved through the API first, then the removals and
  additions are applied through the edit page's own controls and its own Save, and confirmed by a
  read-back. If any change fails the screen says "Your changes are saved" with what went wrong and
  **Open the edit page**. The remaining allowance (100 a year) is shown only when the website has
  been read; it is hidden otherwise.
- Share intent (`platform/shareIntent.ts`): `AppShell` reads the shared image once, caches it and
  opens `/compose`; New entry starts a draft from it once the write gate has passed.

## Sign-in and accounts (`flows/accountsFlow.ts`, `flows/oauthRound.ts`)

- OAuth implicit grant to `bmobile://oauth/`, fresh `state` per round (mismatch = silent cancel).
- Gated sign-in (FLW-01, `useSignInPrompt`, `SignInRequiredAlert`): a signed-out user who taps a
  gated action or reaches a write- or account-gated route sees "You must be signed in to do this"
  with Sign in now and Cancel. No sign-in starts until they choose Sign in now, which replaces the
  current screen with `/sign-in?return=<that screen>`. After a successful sign-in (and Back from
  that screen) they go to the return target instead of `/accounts`; only in-app paths are accepted
  (`app/routes/signInReturn.ts`), anything else is ignored. A shared photo stays cached, so New entry
  picks it up afterwards. Cancel: nothing on the entry and profile screens, Back on write routes,
  Browse on the inboxes. `/sign-in`: Read-write (default)
  or Read-only; Get notifications (disabled without push support); Use browser to sign in (on for
  the first account, off once one exists; off = in-app WebView with cookies cleared, which always
  asks for a password). First-run explainer shown once.
- Read-write + notifications needs a second, read-only round, preceded by an explainer; skipping
  or cancelling leaves the account signed in without notifications. Read-only reuses one token.
- Every round for an existing account must return the same username (case-insensitive). Otherwise
  the token is revoked (unless already held), nothing is stored, and a mismatch alert offers a retry
  in the in-app browser. Later rounds for an account default to the in-app browser if it has ever
  signed in through it (`usesInAppBrowser`, b-oss#375), or if there are 2+ accounts.
- Switching is local and instant; an account without an app token goes to reauth instead.
  Disconnect revokes tokens, deregisters push, cancels its reminder; the first
  remaining account (or anonymous) becomes active.
- Forced logout clears one token, never the account. Code 50/51 on any app-token call triggers it
  (`data/client.ts`); if the active account becomes unusable, the next usable one (or anonymous)
  becomes active. Sign in again (`reauthorizeAccount`) checks the app token, re-runs the app round
  at the remembered scope, then the notifications round if they were on.

## Notifications (`flows/pushFlow.ts`, `flows/reminderFlow.ts`)

- b-push, per account, two streams (New comments, New notifications) in Settings → Notification settings;
  no master switch. Turning the first on: permission check (before any OAuth), read round if
  read-write, registration. Changing one while the other is on is a PATCH; turning the last off
  deregisters (confirm first for read-write). Blipfoto's six `feed_*` settings save separately; its
  `push_*` settings are never read or written (not available to our app type). The check-interval
  control is hidden (`SHOW_POLLING_INTERVAL = false`).
- On launch and every resume, per account with notifications: OS permission not granted → turned
  off; b-push status `read-token-invalid` → service token forced out ("needs sign-in"). FCM token
  rotation is sent to every registration.
- Foreground push refreshes unread counts; `reauth-required` forces out the service token. Tap:
  switch to that account, open `/comments` or `/notifications`; unknown or needs-reauth account →
  `/accounts`; `reauth-required` → `/accounts?reauth=<id>`. Unread counts are memory only,
  refreshed on launch, account switch and push, and zeroed on opening an inbox. They are also
  refreshed when the menu opens, every minute while it is visible (drawer open, or the menu beside
  the page) and on app resume, skipping any of those if a fetch started under a minute ago (b-oss#1021).
- On Android, opening an inbox, or a refresh that finds that stream's total at 0, removes that stream's delivered tray notifications for the active account (matched by the push tag `<accountId>:<stream>`); other streams, other accounts and reauth alerts stay (b-oss#1020).
- Desktop shell (`capabilities().notifications.mechanism === 'polling'`, b-oss#610): the same two
  per-account switches, but a setting only: no permission prompt, no read round, no b-push, no
  second token. The shell polls every 5 minutes with the account's app token and shows an OS
  notification on every rise, focused or not (`flows/pollingNotifications.ts` keeps the shell's
  watched set in step with the accounts store; `hasServiceToken` means "notifications on" there).
  Same payloads and tap routing; a dead token shows one "sign in again" notification and
  `reauth-required` forces out the **app** token. Settings explains the tray: while notifications
  are on the shell starts with the user's login and the window's close button hides to the tray. No launch backstop check on desktop.
- Inboxes: the API marks items read when fetched (comments: all of them), so "new" rows come from
  the first response only; pull-to-refresh fetches newer items only, and so does the app resuming while the inbox is open (b-oss#821; resumed arrivals are marked new). Notification tap → entry,
  profile, follow requests, or external link. Comment rows: Reply (opens the entry with the reply
  composer open) and a menu with Delete (if allowed), Report, Hide this member.
- Daily reminder: local notification per read-write account (on/off + time). A publish or edit
  through the app skips today. Cancelled on removal or switch to read-only. Tap switches to that
  account if possible and opens `/compose`. On the desktop shell the shell's main process runs the
  clock (`flows/reminderSync.ts` sends it the reminders that are on; b-oss#894): one toast at the chosen
  local time while the app is running (window hidden in the tray is fine), none for a day already
  published on, a time that passed while the app was off or the PC asleep is shown when it is back, the same day only.

## Errors and network (`data/errors.ts`, `data/client.ts`)

- `mapApiError`: network → `transport`; HTTP error → "Blipfoto had a server error (N)…" /
  "…unexpected response (N)"; 50/51 → `forced-logout`; 11 → "Please wait a moment and try
  again."; 16 → upgrade-prompt text; 101, 102, 104, 202, 205, 240, 250–252, 303–306, 516/517,
  525–528 → copy-deck text (`strings/deck.ts` `ERR.*`); otherwise the API's own message.
- Star 221 / favourite 222 ("already") count as success; 223 → daily favourite limit. Optimistic
  star/favourite/follow roll back on failure. Entry load maps 104 and 202 to their own messages.
- A feed that fails to load shows `components/LoadFailed` with swipe-down-to-refresh (plus a "Try
  again" button). A transport failure (`usePagedResource.errorIsTransport`) asks
  `platform/connectivity.ts` — a DNS-over-HTTPS query to 1.1.1.1, 4 s timeout — and reads "You seem
  to be offline" or "Can't reach Blipfoto" (the latter adds "Is Blipfoto down? Check the unofficial
  status page", opening `https://b-oss.dev/b-status`; Help & about carries an always-there "Blipfoto
  status (unofficial)" row to the same page); any other failure shows the error's own message. No
  offline mode or banner. Upload failures add detail (HTTP status and body start, 413 "too large",
  network cause).
- Rate limit: public browsing (Recent, Popular, Milestones, New Blippers, Nearby, tag, entry and
  people search, map) retries once with the anonymous app credential; identity-bound calls don't.
- Images are cached on disk by URL for 15 minutes (`platform/imageCache.ts`); data is not cached.
- Map and location picker (`components/leafletMap.ts`): if the map can't be created, or its first
  four tiles all fail to load and none has, they say "The map couldn't be displayed on this
  device." (cleared once a tile loads). Tiles come from Geoapify (`osm-liberty`) and need
  `VITE_GEOAPIFY_KEY`; without it they say the map isn't available. Attribution is on the map and
  its links open in the in-app browser.
- Deep links (`flows/deepLinkResolver.ts`): `bmobile://entry/<id>`, `bmobile://user/<name>`; and
  blipfoto.com entry, profile and follow-request URLs only when "Open blipfoto.com links in this
  app" is on (default off).

## Deliberate changes from the desktop work that reach Android

Recorded so they are not mistaken for defects (b-oss#781, review b-oss#768).

- **Keyboard scrolling** (`app/keyboardScroll.ts`): input-driven, not platform-gated, on purpose. A
  tablet with a hardware keyboard behaves like a PC with one: arrows, PageUp/PageDown, Home and End
  scroll the page. Controls that use those keys themselves (inputs, sliders, maps, Ionic overlays)
  are excluded. New for hardware-keyboard Android users; not a regression.
- **Fonts** (`b-visual` `fonts.css`): Roboto 600 and 700 now ship on all platforms, so headings use
  real bold instead of synthesised bold. Expect heading-weight differences in screenshot
  comparisons; not a defect unless something else is wrong.
- **Wording**: the location prompt in Browse says "device settings", not "phone settings".

## ID index

Source comments cite these ids; the AppSpec that defined them has been removed.

| SCR | Screen, route                                          | SCR   | Screen, route                                          |
| --- | ------------------------------------------------------ | ----- | ------------------------------------------------------ |
| 01  | Sign in `/sign-in`                                     | 16    | Report entry/comment `/entry/:id/report`               |
| 02  | Browse `/browse`                                       | 17/18 | My / user profile `/me`, `/user/:username`             |
| 03  | Search `/search`                                       | 19    | Followers/Following `/user/:u/followers`, `/following` |
| 04  | Map `/map`                                             | 20    | Pending requests `/me/requests`                        |
| 05  | Tag entries `/tag/:tag`                                | 21    | Refused followers `/me/refused`                        |
| 06  | Entry detail `/entry/:id`                              | 22    | Awards `/me/awards`, `/user/:u/awards`                 |
| 07  | Full-screen photo `/entry/:id/photo`                   | 23    | Notifications inbox `/notifications`                   |
| 08  | Retired (was Entry metadata; EXIF is inline on SCR-06) | 24    | Comments inbox `/comments`                             |
| 09  | New entry `/compose`                                   | 25    | Settings `/settings[/:section]`                        |
| 10  | Compose details `/compose/details`                     | 29    | Help & about `/help[/:section]`                        |
| 11  | Biography editor `/compose/description`                | 30    | Accounts `/accounts`                                   |
| 12  | Location picker `/compose/location`                    | 31    | Hidden members `/hidden`                               |
| 13  | Edit entry `/entry/:id/edit`                           | 15    | Retired (was New comment; now inline on SCR-06)        |
| 14  | Retired (was Upload progress `/uploads`; b-oss#730)    | 26–28 | Do not exist                                           |

| FLW | Flow — main code                                                            | FLW | Flow — main code                                                     |
| --- | --------------------------------------------------------------------------- | --- | -------------------------------------------------------------------- |
| 01  | Gated sign-in — `useSignInPrompt`, `WriteGuardRoute`                        | 12  | Compose/publish — `composeFlow.ts`                                   |
| 02  | Remove account / forced logout — `handleForcedLogout`, `reauthorizeAccount` | 13  | Edit/delete entry — `SCR-13-edit-entry`, `entries.ts` `deleteEntry`  |
| 04  | Search — `SCR-03-search`                                                    | 14  | Browse map — `SCR-04-map`, `data/map.ts`                             |
| 05  | View entry — `SCR-06-entry-detail`                                          | 15  | Inboxes — `SCR-23`, `SCR-24`, `data/notifications.ts`                |
| 06  | Star/favourite — `reactionsFlow.ts`                                         | 16  | Receive push — `pushFlow.ts`, `AppShell` `PushListener`              |
| 07  | Comment/reply — `commentsFlow.ts`, `useCommentComposers.ts`                 | 17  | Edit settings — `SCR-25-settings/sections/*`, `data/settings.ts`     |
| 08  | Follow/unfollow — `reactionsFlow.ts`                                        | 18  | Daily reminder — `reminderFlow.ts`, `platform/localNotifications.ts` |
| 09  | Approve/refuse requests, restore access — `connectionsFlow.ts`              | 20  | Add account — `signInDeliberate`, `SCR-01`                           |
| 10  | Hide/unhide — `hiddenMembersStore.ts`                                       | 21  | Switch account — `switchAccount`, `AccountSwitcherOverlay.tsx`       |
| 11  | Report — `reactionsFlow.ts` `reportEntry`, `SCR-16`                         | 22  | Change mode / remove — `changeAccountMode`, `removeAccount`          |

Account functions above are in `flows/accountsFlow.ts`. FLW-03 and FLW-19 are not referenced in code.
