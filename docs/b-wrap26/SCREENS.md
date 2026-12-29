# b-wrap26 — screens

Design for [b-oss#1087](https://github.com/IanMStevenson/b-oss/issues/1087).
How it works underneath is in [ARCHITECTURE.md](ARCHITECTURE.md). Wording in quotes is draft copy.

## Rules for every page

- The service is **b-wrap26**, a web app of its own at `wrap26.b-oss.dev`.
- Called Blipfoto Wrap26 in text (the bar shows the Blipfoto logo and "Wrap26"), an experimental project from Blipfoto: every page says so, and links to **About and privacy**.
- One web app for phones and desktops. Cards are 9:16 images drawn on the server and scaled to fit.
- A sign-in on this site lasts 7 days. A wrap can be made again once a day.
- Signed-in pages need a Blipfoto sign-in. The only page about someone's journal that works without one is a shared page.
- Signed-in pages show the username and **Sign out**.
- A wrap covers the signed-in member's own journal, for 2026.

## Look

b-wrap26 should look like part of Blipfoto. The colours are local to b-wrap26 (`web/styles.css`); the shared `b-visual` tokens are not changed.

- The dark theme b-mobile uses: the `b-visual` tokens and themes with `data-theme="dark"`, and Roboto.
- A dark top bar (`#212121`) with the Blipfoto logo in pure white (`#FFFFFF`) on the left, linking to blipfoto.com, then "b-wrap26", linking to this site's home. On a wide window it carries My wrap, About, Contact and Sign out; on a narrow one a menu drawer holds My wrap, About and privacy, Contact and Sign out. The logo is one copy, `BLIPFOTO_LOGO` in `b-wrap26-core`, shared with the cards.
- Accents from the Blipfoto website: blue `#0096D5` for buttons, links and progress; green `#6CB33F` for finished steps; orange `#E08F27` for warnings. Dark page, as before.
- A footer: the experiment notice and end date together; links aligned right (About and privacy, Contact). No link to b-oss.
- Page titles are centred. **Back**, where a page has it, is a small `‹ Back` to the left of the title, which wraps onto a second line if it must.
- Cards are viewed on a black background (View and Shared page). Cards keep their own colours.

## Coming back, on any device

A wrap is held by the service against the member's Blipfoto account, not on a device. Signing in with Blipfoto on any phone or computer reaches it; there is no pairing step or code.

| On return the wrap is                 | They land on                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| Ready                                 | 7, headed "Welcome back, {username}", showing the state of any link and video |
| Being made                            | 5, with current progress                                                      |
| Failed                                | 6                                                                             |
| Never started, deleted, or never made | 4                                                                             |

- Signing in on one device does not usually sign out another. It does when the sign-in goes on to 4 without a finished wrap having confirmed whose the username is (none stored, or the name has changed hands). **Sign out** signs out every device.
- Welcome says: "Made one already? Sign in on any phone or computer to get back to it."
- A member who has changed their Blipfoto username since making a wrap will not find it under the new name. They can make a new one; to have the old one and its link removed before it expires, they get in touch.

## Map

```
1 Welcome → 2 Blipfoto sign-in → 3 Returning
                                   ├─ no wrap yet → 4 Before we start → 5 Making it → 7 Your wrap is ready
                                   └─ has a wrap, once confirmed as theirs ────────→ 7 ready, 5 being made, or 6 failed
7 Your wrap is ready → 8 View · 9 Download images · 10 Video · 11 Create link → 12 Manage link · 13 Delete
Visitor with a link → 14 Shared page, or 15 Link not available
Any time: 6 Problem · 16 About and privacy · Contact (`#contact`: name, email, message; posted from the browser to Web3Forms, which passes it to the maintainer; the Worker never sees it) · 17 Closed · 18 Admin (by address only)
```

## 1. Welcome

**Who:** anyone not signed in.

- Heading and one line: your 2026 on Blipfoto, as a set of cards you can keep or share.
- Three example cards: renderer output using photos from the `bmobiledemo` journal, with made-up figures.
- "What happens": you sign in with Blipfoto (read-only), we read your year, we draw your cards. Nothing is shared unless you share it.
- Button: **Sign in with Blipfoto**.
- Until launch (#1119): a **Coming Soon!** banner stands in place of the button and the "Made one already?" line. Both come back for everyone at 7am UK time on 18 December 2026, by the browser's clock (a page already open needs a reload). Before then, tapping the heading 10 times restores them, remembered by that browser. Not access control.
- Footer: the experiment notice, About and privacy, "Available until 31 March 2027".

## 2. Blipfoto sign-in

Blipfoto's own page, asking for read-only access. We design nothing here.

## 3. Returning from sign-in

- A spinner and "Signing you in".
- **Declined:** "You didn't give access, so nothing was read." → Welcome.
- **Failed or stale request:** "Sign-in didn't complete." Button: **Try again**.
- **Has a wrap:** it is first checked to be theirs (see Coming back); if that cannot be confirmed → 6.
- **Has a finished wrap:** the new token is revoked at once → Your wrap is ready. Except when signing in through **Make it again**, which keeps it → Before we start.
- **No wrap:** → Before we start.

## 4. Before we start

**Purpose:** consent before any journal data is read.

- "Signed in as {username}."
- What we read: your 2026 blips, their figures, camera details and comments; your followers and who you follow.
- Unread warning: "Unread comments on your 2026 blips will be marked as read. Comments that arrive while this runs may be marked as read too."
- Only when the unread total is above zero: "You currently have **{N}** unread comments in total." Link: **Read my comments first** (opens Blipfoto in a new tab). The count is checked again on Continue.
- Protected journals also see: "Your journal is protected. Your wrap is private unless you choose to share it."
- Buttons: **Continue** · **Cancel** (revokes the token and signs out).
- Left for an hour without choosing: the token is revoked; signing in again returns here.

## 5. Making it

- Stages, with the current one marked: Waiting to start · Reading your blips (**{n} of {total}**) · Followers and comments · Drawing your cards.
- "This usually takes a minute or two. You can close this page; sign in again to see it."
- When waiting for drawing capacity: "{n} wraps ahead of yours."
- When paused on the request limit: "Pausing for Blipfoto's request limit. Resuming in about {m} minutes."
- Button: **Cancel** (confirm; deletes what was read and revokes the token).
- Finishes by moving to Your wrap is ready.

## 6. Problems

One layout: what happened, what was kept, one button.

| Case                               | Message                                                                                                   | Button                                             |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| No blips in 2026                   | "There are no 2026 blips in your journal yet."                                                            | Sign out                                           |
| Blipfoto unreachable for 24 hours  | "We couldn't reach Blipfoto, so your wrap wasn't finished."                                               | Start again                                        |
| Photo not fetched in about an hour | "We couldn't fetch one of your photos, so your wrap wasn't finished."                                     | Start again                                        |
| Access withdrawn part way          | "Access to your journal ended before we finished."                                                        | Sign in again                                      |
| Stored wrap not confirmed as yours | "We couldn't confirm this wrap is yours just now. Nothing has been changed." "Get in touch" link beneath. | Try again (signs in afresh; the token is not kept) |
| Our fault                          | "Something went wrong on our side."                                                                       | Try again                                          |
| Monthly cap reached                | "We've made all the wraps we can this month."                                                             | none                                               |

"Our fault" includes a renderer that could not be had for about two hours; until then Making it says "We're having trouble drawing cards just now."

While a pause or retry is still running, the member stays on **Making it**.

A wrap that fails or is cancelled does not use up the day's wrap; there is a limit of three starts a day.

## 7. Your wrap is ready

**Purpose:** choose what to do with it. The landing page for any member who has a wrap.

- "Your 2026 is wrapped", the cover card (centred), and "Made on {date}. Figures are as they were then."
- Four choices, each with an icon and an idea of what it is good for:

| Choice                      | Goes to                                     | Suggested use                                                                                                  |
| --------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Look through your cards** | 8 View                                      | "Enjoy it yourself first. Nothing is shared."                                                                  |
| **Share a web link**        | 11 Create link, or 12 Manage link once made | "Send to friends and family by message or e-mail, or post it on Facebook. They can tap through to your blips." |
| **Make a video**            | 10 Video                                    | "For Instagram Reels, TikTok or a WhatsApp status. Add music in the app you post from."                        |
| **Download the images**     | 9 Download images                           | "For Instagram or Facebook stories, or to keep or print your favourites."                                      |

- Each choice shows its state: "Link is on", "Video being made" as "Being made", "Video ready".
- "Not sure? Look through your cards first. You can come back here at any time."
- Smaller actions: **Make it again** · **Delete my wrap** · **Sign out**.
- **Make it again:** once a day. Needs a fresh Blipfoto sign-in and goes through Before we start. The current wrap stays until the new one is ready. A live link then shows the new cards, with the same selection.

## 8. View

**Purpose:** private viewing.

- Card viewer: one card at a time, progress bars; previous and next arrows beside the card (below it on narrow screens), swipe or arrow keys.
- Linked areas on cards: a photo opens its blip, a member's name opens their journal, each cover thumbnail opens its blip. A click or tap elsewhere does nothing. Links open in a new tab.
- Each card has a text description for screen readers.
- **Back** to Your wrap is ready; **Download this card**, centred under the card.

### Cards

Cards without enough data are left out.

Cards carry the wrapped journal's name (for example "{username}'s 2026, wrapped" on the cover). The closing Top blips card is headed "2026 on Blipfoto - Wrapped".

| Card                                        | Shown when                                            | Names other members | Links to            |
| ------------------------------------------- | ----------------------------------------------------- | ------------------- | ------------------- |
| Cover                                       | always                                                | no                  | blips (thumbnails)  |
| Days blipped and streak                     | always                                                | no                  |                     |
| Views, stars, hearts, comments              | always                                                | no                  |                     |
| Milestone: coming up, or passed             | passed during 2026; or, until 31 Dec, within 60 blips | no                  | the blip, if passed |
| Most viewed / starred / hearted / commented | figure above zero and not won by the blip of the year | no                  | the blip            |
| Hidden gem                                  | a suitable blip with 5 or more stars                  | no                  | the blip            |
| Your kit                                    | camera details on 5 or more blips                     | no                  |                     |
| Best day of the week                        | enough blips on at least 5 weekdays                   | no                  |                     |
| Biggest fans                                | anyone else has commented                             | **yes**             | journals            |
| Your circle                                 | 3 or more commenters                                  | **yes**             | journals            |
| Biggest month                               | blips in 2 or more months                             | no                  |                     |
| Year in words                               | 5 or more frequent words                              | no                  |                     |
| Blip of the year: teaser                    | always                                                | no                  |                     |
| Blip of the year                            | always                                                | no                  | the blip            |
| Top blips                                   | always                                                | no                  | the blips           |
| Blipfoto (last)                             | always                                                | no                  | blipfoto.com        |

## Choosing cards (used by 9, 10 and 11)

A grid of small cards with ticks. **Select all** / **Clear**. Cards that name other members carry a label and start **unticked** when the result is for sharing (video and link); for downloads everything starts ticked.

## 9. Download images

- Card chooser.
- **Download** (one zip, 1080×1920 images).
- **Share** where the device can hand files to other apps; hidden otherwise.
- "To save a single card, open it in View and use Download this card."

## 10. Video

- Made only when asked for.
- **None yet:** card chooser (cards naming others start unticked), estimated length (about 3 seconds a card), **Make video**. "The video has no sound. You can add music in the app you post it to."
- **Making:** "Making your video, usually a minute or two. You can close this page." Says so if it is waiting for room or having trouble.
- **Ready:** player, **Download**, **Share** (where supported), **Choose different cards**.
- **Failed:** message, **Try again** (same cards) and **Choose different cards**. An earlier video, if there is one, stays below.
- One video is kept per wrap; making another replaces it, once the new one is ready. Making the wrap again removes it.
- A video can be made once a day. As with a wrap, only one that finishes counts, there is a limit of three starts a day, and Delete does not reset either. The screen says when the next can be made.

## 11. Create link

- Card chooser. A link shows cards only; a video is for downloading and posting elsewhere.
- Privacy warning, always: "Anyone with this link can see the cards you've chosen, including your photos, blip titles and figures, without signing in. They can pass the link on. You can turn it off at any time, but copies people have saved stay with them."
- Added when a card naming other members is ticked: "These cards show other members' names."
- Added for protected journals: "Your journal is protected. Anyone with this link will see these cards and photos without being your follower."
- Tick box: "I understand who can see this." **Create link** stays disabled until ticked.

## 12. Manage link

- The link, **Copy**, **Share** (where supported), **Open**.
- How many cards it shows, and **Change** (same address; the warning and tick box appear again).
- **Turn off link** (confirm). It stops working at once. A link created later has a new address.
- "This link stops working on 31 March 2027."
- Reached only after Blipfoto sign-in, so only the journal's owner can change or revoke a link.

## 13. Delete my wrap

Confirmation: "This deletes your cards, video and link. It can't be undone. We keep a record of when you last made a wrap, so you can make a new one a day after that." **Delete** · **Keep**. Then Welcome, signed out.

## 14. Shared page

**Who:** anyone with the link. No sign-in.

- The card viewer with the same linked areas. Just the card: no caption and no visible title ("{username}'s 2026 on Blipfoto" is the page's title and in link previews).
- The card fills the screen but for a tenth above and below (more on a narrow screen). The page opens scrolled to it: the header is just above the screen and the footer below.
- **Make your own**, as small grey text below the card, on the first and last cards only.
- On narrow screens the arrows are dimmed, below the card.
- No download, share-management or other owner controls.
- Footer: the experiment notice, About and privacy, **Make your own**.
- Link previews show the title and the cover card (or the first chosen card).
- Asks search engines not to list it.

## 15. Link not available

"This wrap isn't available. The owner may have turned the link off, or it has expired." **Make your own.** The same page for every reason.

## 16. About and privacy

Who runs it (Blipfoto Wrap26, an experimental project from Blipfoto, run by the Wrap26 team; data held on behalf of Blipfoto, with service providers such as Cloudflare and Web3Forms; the Wrap26 team can be contacted directly for support, through Contact; a link to blipfoto.com); what is read; what is stored and for how long, including the usage record kept after deletion; the anonymous daily counts, which stay; that the access token is held only from sign-in until the wrap is made; what a link exposes; how to delete ("Our database keeps a recovery history, so deleted records (not your cards or video) can remain in it for up to 30 days."); what Contact messages are (passed to the maintainer, not kept); how to get in touch (the in-app Contact page); the open-source code.

## 17. Closed

After the end date, every address shows: "b-wrap26 has closed. Stored wraps have been deleted."

## 18. Admin (not linked)

Opened only by its address, `/#admin`, after signing in as one of the names in `ADMINS`. Anyone else sees "There is nothing here." It needs no wrap. The same names have no once-a-day limit on wraps or videos.

A graph for each of ten counts, from new users to cards downloaded for Help promote Blipfoto: the all-time total large at the top right, columns by day below it, each graph on its own scale with the top value at the left, the first day at the foot and today's count on the right. Touching or hovering a column gives its day (or week) and count. Today's column is a different shade. Above them a switch: 14 days (the default), 30 days, All; All draws a column for each week once there are more than 45 days. What each count means is in a note under the graphs ([daily counts](ARCHITECTURE.md#daily-counts)).

## Not in the first version

E-mail when a wrap is ready; year-on-year comparison; places and tags cards; posting directly to social platforms.

## 19. Help promote Blipfoto

**Who:** anyone, at `#invite`. Offered on Welcome, Before we start and Your wrap is ready. No wrap needed.

- Signed out, or nothing read yet: what the cards are and what is read, and **Sign in with Blipfoto**.
- Three controls: **Card shape suitable for** (Facebook / Instagram, 4:5, chosen to start; or WhatsApp / Stories, 9:16), **Posts shown** (the member's number to date, or 365; not offered when it is 365) and **Photos on your phone** (a number; blank says "Thousands").
- A note to add https://blipfoto.com to the post's text.
- Four cards, each a grid of the member's thumbnails fading into the text, each with **Download PNG** (1080×1350 or 1080×1920). Four across on a wide window, one column on a phone.
- A protected journal is told the cards show its photos to anyone they are sent to.
- Signing in here without a finished wrap signs out other devices, as going on to 4 does.
