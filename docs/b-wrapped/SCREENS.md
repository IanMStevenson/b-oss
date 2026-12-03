# b-wrapped — screens

Design draft for [b-oss#1087](https://github.com/IanMStevenson/b-oss/issues/1087). Nothing here is built.
How it works underneath is in [ARCHITECTURE.md](ARCHITECTURE.md). Wording in quotes is draft copy.

## Rules for every page

- Unofficial service: every page says it is not run by or endorsed by Blipfoto, and links to **About and privacy**.
- One web app for phones and desktops. Cards are 9:16 images drawn on the server and scaled to fit.
- Signed-in pages need a Blipfoto sign-in. The only page about someone's journal that works without one is a shared page.
- Signed-in pages show the username and **Sign out**.
- A wrap covers the signed-in member's own journal, for 2026.

## Map

```
1 Welcome → 2 Blipfoto sign-in → 3 Returning
                                   ├─ no wrap yet → 4 Before we start → 5 Making it → 7 Your wrap
                                   └─ has a wrap ──────────────────────────────────→ 7 Your wrap
7 Your wrap → 8 Download images · 9 Video · 10 Create link → 11 Manage link · 12 Delete
Visitor with a link → 13 Shared page, or 14 Link not available
Any time: 6 Problem · 15 About and privacy · 16 Closed
```

## 1. Welcome

**Who:** anyone not signed in.

- Heading and one line: your 2026 on Blipfoto, as a set of cards you can keep or share.
- Two or three example cards (made-up journal).
- "What happens": you sign in with Blipfoto (read-only), we read your year, we draw your cards. Nothing is shared unless you share it.
- Button: **Sign in with Blipfoto**.
- Footer: unofficial notice, About and privacy, "Available until 31 March 2027".

## 2. Blipfoto sign-in

Blipfoto's own page, asking for read-only access. We design nothing here.

## 3. Returning from sign-in

- A spinner and "Signing you in".
- **Declined:** "You didn't give access, so nothing was read." → Welcome.
- **Failed or stale request:** "Sign-in didn't complete." Button: **Try again**.
- **Has a wrap:** the new token is revoked at once → Your wrap. Except when signing in through **Make it again**, which keeps it → Before we start.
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
- Finishes by moving to Your wrap.

## 6. Problems

One layout: what happened, what was kept, one button.

| Case                              | Message                                                     | Button        |
| --------------------------------- | ----------------------------------------------------------- | ------------- |
| No blips in 2026                  | "There are no 2026 blips in your journal yet."              | Sign out      |
| Blipfoto unreachable for 24 hours | "We couldn't reach Blipfoto, so your wrap wasn't finished." | Start again   |
| Access withdrawn part way         | "Access to your journal ended before we finished."          | Sign in again |
| Our fault                         | "Something went wrong on our side."                         | Try again     |
| Monthly cap reached               | "We've made all the wraps we can this month."               | none          |

While a pause or retry is still running, the member stays on **Making it**.

A wrap that fails or is cancelled does not use up the day's wrap; there is a limit of three starts a day.

## 7. Your wrap

**Purpose:** private viewing, and the hub for everything else.

- Card viewer: one card at a time, progress bars, swipe, tap or arrow keys.
- Linked areas on cards: a photo opens its blip, a member's name opens their journal, each cover thumbnail opens its blip. A tap elsewhere moves on. Links open in a new tab.
- Each card has a text description for screen readers.
- Actions: **Share a link** (or **Manage your link**) · **Download images** · **Video** · **Make it again** · **Delete my wrap**.
- "Made on {date}. Figures are as they were then."
- **Make it again:** once a day. Needs a fresh Blipfoto sign-in and goes through Before we start. The current wrap stays until the new one is ready. A live link then shows the new cards, with the same selection.

### Cards

Cards without enough data are left out.

| Card                                        | Shown when                                            | Names other members | Links to            |
| ------------------------------------------- | ----------------------------------------------------- | ------------------- | ------------------- |
| Cover                                       | always                                                | no                  | blips (thumbnails)  |
| Days blipped and streak                     | always                                                | no                  |                     |
| Views, stars, hearts, comments              | always                                                | no                  |                     |
| Milestone: coming up, or passed             | within 60 blips, or passed this year                  | no                  | the blip, if passed |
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

## Choosing cards (used by 8, 9 and 10)

A grid of small cards with ticks. **Select all** / **Clear**. Cards that name other members carry a label and start **unticked** when the result is for sharing (video and link); for downloads everything starts ticked.

## 8. Download images

- Card chooser.
- **Download** (one zip, 1080×1920 images).
- **Share** where the device can hand files to other apps; hidden otherwise.
- "To save a single card, open it and use Download this card."

## 9. Video

- **None yet:** card chooser, estimated length (about 3 seconds a card), **Make video**. "The video has no sound. You can add music in the app you post it to."
- **Making:** "Making your video, usually a minute or two. You can close this page."
- **Ready:** player, **Download**, **Share** (where supported), **Choose different cards**.
- **Failed:** message and **Try again**.
- One video is kept per wrap; making another replaces it.

## 10. Create link

- Card chooser, plus "Include my video" when there is one, with a note if its cards include any that are unticked here.
- Privacy warning, always: "Anyone with this link can see the cards you've chosen, including your photos, blip titles and figures, without signing in. They can pass the link on. You can turn it off at any time, but copies people have saved stay with them."
- Added when a card naming other members is ticked: "These cards show other members' names."
- Added for protected journals: "Your journal is protected. Anyone with this link will see these cards and photos without being your follower."
- Tick box: "I understand who can see this." **Create link** stays disabled until ticked.

## 11. Manage link

- The link, **Copy**, **Share** (where supported), **Open**.
- Which cards it shows, and **Change** (same address; the warning and tick box appear again).
- **Turn off link** (confirm). It stops working at once. A link created later has a new address.
- "This link stops working on 31 March 2027."
- Reached only after Blipfoto sign-in, so only the journal's owner can change or revoke a link.

## 12. Delete my wrap

Confirmation: "This deletes your cards, video and link. It can't be undone. We keep only a record of when you last made a wrap, so you can make a new one a day after that." **Delete** · **Keep**. Then Welcome, signed out.

## 13. Shared page

**Who:** anyone with the link. No sign-in.

- "{username}'s 2026 on Blipfoto", the card viewer with the same linked areas, and the video if included.
- No download, share-management or other owner controls.
- Footer: unofficial notice, About and privacy, **Make your own**.
- Link previews show the title and the cover card (or the first chosen card).
- Asks search engines not to list it.

## 14. Link not available

"This wrap isn't available. The owner may have turned the link off, or it has expired." **Make your own.** The same page for every reason.

## 15. About and privacy

Who runs it and that it is unofficial; what is read; what is stored and for how long, including the usage record kept after deletion; that the access token is held only from sign-in until the wrap is made; what a link exposes; how to delete; how to get in touch; the open-source code.

## 16. Closed

After the end date, every address shows: "b-wrapped has closed. Stored wraps have been deleted."

## Not in the first version

E-mail when a wrap is ready; year-on-year comparison; places and tags cards; posting directly to social platforms.

## Open questions

1. The public name and web address.
2. Whether the video is made only on request (assumed above).
3. How long a sign-in lasts on this site (suggested: 7 days).
4. Whether "once a day" is the right limit for making it again.
