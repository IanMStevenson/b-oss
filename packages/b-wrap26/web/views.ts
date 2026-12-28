// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Each screen as markup. Pure: what is shown depends only on what is passed in.

import { cardUrl, type WrapStatus } from './api.js';
import { chooser } from './chooser.js';
import { button, date, esc, when } from './html.js';
import { adminPage } from './admin-views.js';
import { contactPage } from './contact-views.js';
import { inviteScreen } from './invite-views.js';
import { createLink, manageLink } from './link-views.js';
import { back, progress, row, titled, type Local } from './parts.js';
import type { Screen } from './screen.js';
import { videoMaking, videoScreen } from './video-views.js';
import { viewer } from './viewer.js';

export type { Local } from './parts.js';

const SOURCE = 'https://github.com/IanMStevenson/b-oss';

const external = (href: string, label: string): string =>
  `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`;

const inviteChoice = (icon: string): string =>
  `<div class="choices"><a class="choice" href="#invite">${icon}<span class="text"><b>Help promote Blipfoto</b><span>Cards with your 2026 photos, to post and ask people to join in 2027.</span></span></a></div>`;

const signIn = (label: string, again = false): string =>
  `<a class="button go" href="/auth/login${again ? '?again=1' : ''}">${esc(label)}</a>`;

function welcome(notice: 'declined' | 'failed' | 'unconfirmed' | null, unlocked: boolean): string {
  const said =
    notice === 'declined'
      ? "You didn't give access, so nothing was read."
      : notice === 'failed'
        ? "Sign-in didn't complete."
        : '';
  const examples = [
    ['days', 'Days blipped'],
    ['views', 'Views'],
    ['blip', 'Blip of the year'],
  ].map(
    ([file, title]) =>
      `<img src="/examples/${file}.jpg" width="405" height="720" alt="Example card: ${title}">`,
  );
  return `${said ? `<div class="box warn">${said}</div>` : ''}<h1 class="knock" data-act="knock">Your 2026 on Blipfoto, as cards you can keep or share</h1>
<div class="examples">${examples.join('')}</div>
<h2>What happens</h2><ol><li>You sign in with Blipfoto (read-only).</li><li>We read your year.</li><li>We draw your cards.</li></ol>
<p class="dim">Nothing is shared unless you share it.</p>${
    unlocked
      ? `${row(signIn(said ? 'Try again' : 'Sign in with Blipfoto'))}
<p class="dim">Made one already? Sign in on any phone or computer to get back to it.</p>${inviteChoice(icon('invite'))}`
      : '<p class="soon">Coming Soon!</p>'
  }`;
}

function refused(refusal: NonNullable<WrapStatus['refusal']>): string {
  if (refusal.refused === 'monthly-cap') return "We've made all the wraps we can this month.";
  if (refusal.refused === 'made-today') {
    return `A wrap can be made again once a day: next after ${when(refusal.again)}.`;
  }
  return `That is enough tries for today: try again after ${when(refusal.again)}.`;
}

function beforeBody(status: WrapStatus, local: Local): string {
  const head = `<h1>Before we start</h1><p>Signed in as <b>${esc(status.username)}</b>.</p>`;
  const cancel = button('Cancel and sign out', 'sign-out');
  if (status.refusal)
    return `${head}<div class="box">${refused(status.refusal)}</div>${row(cancel)}`;
  if (!status.consentPending) {
    return `${head}<p>To read your journal we need you to sign in with Blipfoto again.</p>${row(signIn('Sign in with Blipfoto', status.wrap !== null), button('Sign out', 'sign-out'))}`;
  }
  const count =
    local.unread === undefined
      ? '<p class="dim">Checking your unread comments…</p>'
      : local.unread === null
        ? "<p><b>We couldn't check how many unread comments you have just now.</b></p>"
        : local.unread > 0
          ? `<p><b>You currently have ${local.unread} unread comments in total.</b> ${external('https://www.blipfoto.com/', 'Read my comments first')}</p>`
          : '';
  const recounted = local.recounted
    ? '<p><b>This has changed since the page was shown. Press Continue again if you are happy.</b></p>'
    : '';
  return `${head}<h2>What we read</h2><p>Your 2026 blips, their figures, camera details and comments; your followers and who you follow.</p>
<div class="box warn">${count}<p>Unread comments on your 2026 blips will be marked as read. Comments that arrive while this runs may be marked as read too.</p>${recounted}</div>
${status.protected ? '<div class="box">Your journal is protected. Your wrap is private unless you choose to share it.</div>' : ''}
${progress(local)}${row(button('Continue', 'start', { style: 'go', disabled: local.unread === undefined || local.busy !== null }), cancel)}`;
}

/** Someone who came only to help promote gets back to it from here. */
const before = (status: WrapStatus, local: Local): string =>
  `${beforeBody(status, local)}${inviteChoice(icon('invite'))}`;

const PAUSES = {
  limit: "Pausing for Blipfoto's request limit. Resuming",
  unreachable: "We can't reach Blipfoto just now. Trying again",
  renderer: "We're having trouble drawing cards just now. Trying again",
};

function making(status: WrapStatus, now: number): string {
  const job = status.job;
  if (!job) return '';
  const at = { waiting: 0, reading: 1, people: 2, queued: 3, drawing: 3, failed: 0 }[job.state];
  const counted = job.total ? ` (${Math.min(job.read, job.total)} of ${job.total})` : '';
  const stages = [
    'Waiting to start',
    `Reading your blips${counted}`,
    'Followers and comments',
    'Drawing your cards',
  ];
  const share = job.total ? Math.min(1, job.read / job.total) : 0;
  const progress = [4, 5 + Math.round(share * 70), 80, job.state === 'drawing' ? 92 : 84][at] ?? 4;
  const minutes = job.resumeAt ? Math.ceil((job.resumeAt - now) / 60_000) : 0;
  // A wrap whose drawing failed is queued again, and should say why rather than that it queues.
  const trouble = job.resumeWhy === 'unreachable' || job.resumeWhy === 'renderer';
  const paused = job.resumeAt !== null && job.resumeAt > now && (minutes > 1 || trouble);
  const waiting = paused
    ? `${PAUSES[job.resumeWhy ?? 'limit']} ${minutes > 1 ? `in about ${minutes} minutes` : 'shortly'}.`
    : job.state !== 'queued'
      ? ''
      : job.ahead > 0
        ? `${job.ahead} ${job.ahead === 1 ? 'wrap' : 'wraps'} ahead of yours.`
        : 'Waiting for room to draw your cards.';
  const current = status.wrap ? '<p><a href="#ready">Back to your current wrap</a></p>' : '';
  return `<h1>Making your wrap</h1><div class="progress"><b style="width:${progress}%"></b></div>
<ol class="stages">${stages.map((s, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}">${s}</li>`).join('')}</ol>
${waiting ? `<p>${waiting}</p>` : ''}<p>This usually takes a minute or two. You can close this page; sign in again to see it.</p>${current}${row(button('Cancel', 'cancel-wrap'))}`;
}

function problem(status: WrapStatus): string {
  const error = status.job?.error ?? 'internal';
  const message = {
    'no-blips': 'There are no 2026 blips in your journal yet.',
    unreachable: "We couldn't reach Blipfoto, so your wrap wasn't finished.",
    photo: "We couldn't fetch one of your photos, so your wrap wasn't finished.",
    'access-ended': 'Access to your journal ended before we finished.',
    internal: 'Something went wrong on our side.',
  }[error];
  const label = {
    'no-blips': '',
    unreachable: 'Start again',
    photo: 'Start again',
    'access-ended': 'Sign in again',
    internal: 'Try again',
  }[error];
  const buttons = [
    label ? signIn(label, status.wrap !== null) : '',
    status.wrap ? button('Back to my wrap', 'dismiss') : button('Sign out', 'sign-out'),
  ];
  return `<h1>${message}</h1>${row(...buttons)}`;
}

const ICONS = {
  look: '<rect x="8" y="3" width="12" height="18" rx="2"/><path d="M4 6v12"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7L12 7"/><path d="M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7L12 17"/>',
  video: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 10.5 21 7v10l-6-3.5"/>',
  invite: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0M18 8v6M15 11h6"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
};

const icon = (name: keyof typeof ICONS): string =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

function ready(status: WrapStatus, local: Local): string {
  const { wrap, job } = status;
  if (!wrap) return '';
  const choice = (href: string, drawn: keyof typeof ICONS, title: string, use: string): string =>
    `<a class="choice" href="${href}">${icon(drawn)}<span class="text"><b>${title}</b><span>${use}</span></span></a>`;
  const replacing =
    job && job.state !== 'failed'
      ? '<div class="box">A new wrap is being made. <a href="#">See progress</a></div>'
      : '';
  const heading = local.watched ? 'Your 2026 is wrapped' : `Welcome back, ${esc(status.username)}`;
  const video = videoMaking(status)
    ? ' <em>Being made</em>'
    : status.video
      ? ' <em>Video ready</em>'
      : '';
  return `<h1>${heading}</h1>${replacing}<div class="cover"><a href="#view"><img src="${cardUrl(wrap.id, 1)}" alt="${esc(wrap.cards[0]?.alt ?? 'Your cover card')}"></a><p class="dim">Made on ${date(wrap.madeAt)}. Figures are as they were then.</p></div>
<div class="choices">${choice('#view', 'look', 'Look through your cards', 'Enjoy it yourself first. Nothing is shared.')}${choice('#link', 'link', status.share ? 'Share a web link <em>Link is on</em>' : 'Share a web link', 'Send to friends and family by message or e-mail, or post it on Facebook. They can tap through to your blips.')}${choice('#video', 'video', `Make a video${video}`, 'For Instagram Reels, TikTok or a WhatsApp status. Add music in the app you post from.')}${choice('#download', 'download', 'Download the images', 'For Instagram or Facebook stories, or to keep or print your favourites.')}</div>
<p class="dim">Not sure? Look through your cards first. You can come back here at any time, from any device.</p>${inviteChoice(icon('invite'))}
${status.refusal ? `<p class="dim">${refused(status.refusal)}</p>` : ''}${row(button('Make it again', 'again', { disabled: status.refusal !== null || (job !== null && job.state !== 'failed') }), '<a class="button bad" href="#delete">Delete my wrap</a>', button('Sign out', 'sign-out'))}`;
}

function view(status: WrapStatus, local: Local): string {
  const wrap = status.wrap;
  if (!wrap) return '';
  const at = Math.min(local.card, wrap.cards.length - 1);
  return `<div class="titled">${back()}</div>${viewer(wrap.cards, at, (n) => cardUrl(wrap.id, n))}
${progress(local)}<div class="row middle">${button('Download this card', 'save-card', { arg: String(at + 1), disabled: local.busy !== null })}</div>`;
}

function download(status: WrapStatus, local: Local): string {
  const wrap = status.wrap;
  if (!wrap) return '';
  const none = local.chosen.size === 0 || local.busy !== null;
  const fetching = [...local.chosen].some((n) => !local.cardFiles.has(n));
  return `${titled('Download images')}${chooser(wrap.cards, local.chosen, (n) => cardUrl(wrap.id, n))}${progress(local)}
${row(button('Download (zip)', 'zip', { style: 'go', disabled: none }), local.canShare ? button(fetching && !none ? 'Getting ready to share…' : 'Share', 'share', { disabled: none || fetching }) : '')}
<p class="dim">To save a single card, open it in View and use Download this card.</p>`;
}

const remove = (): string =>
  `<h1>Delete my wrap?</h1><p>This deletes your cards, video and link. It can't be undone. We keep a record of when you last made a wrap, so you can make a new one a day after that.</p>${row(button('Delete', 'delete', { style: 'bad' }), '<a class="button go" href="#ready">Keep</a>')}`;

function about(status: WrapStatus | null): string {
  const section = (title: string, body: string): string => `<h2>${title}</h2><p>${body}</p>`;
  return `${titled('About and privacy', status ? '#ready' : '#')}
${section('Who runs it', 'Blipfoto Wrap26 is an experimental project from Blipfoto, run by the Wrap26 team. Your data is held on behalf of Blipfoto, with the help of service providers such as Cloudflare (hosting) and Web3Forms (Contact messages). You can contact the Wrap26 team directly for support, through Contact. For more about Blipfoto, see <a href="https://www.blipfoto.com/" target="_blank" rel="noopener">blipfoto.com</a>.')}
${section('What is read', 'With your permission, read-only: your 2026 blips with their figures, camera details and comments, your followers and who you follow, and your total of unread comments. Reading a blip with its comments marks your unread comments on it as read.')}
${section('Help promote Blipfoto', 'If you make cards to help promote Blipfoto we read the list of your 2026 blips, keeping the number of them and the addresses of up to 144 thumbnails for up to seven days, or until you sign out. No comments are read, so nothing is marked as read. The cards are drawn in your browser.')}
${section('What is stored', 'The figures worked out from your year, the card images and your video if you make one, until you delete them or until 31 March 2027. What is read along the way is deleted as soon as your cards are drawn.')}
${section('Your sign-in', 'The key Blipfoto gives us is stored encrypted only while your wrap is being made, then ended. If you sign in and do not go on, it is ended within about an hour. A cookie keeps you signed in to this site for 7 days.')}
${section('Shared links', 'Nothing is shared unless you make a link. Anyone with it can see the cards you chose, without signing in, until you turn it off. If you make your wrap again, the link shows the new cards.')}
${section('Limits', 'So that we can allow one wrap and one video a day, we keep a scrambled form of your username with the dates you last made them. It stays until 31 March 2027, even if you delete your wrap.')}
${section('Contact messages', "What you write in Contact (your name, email address and message) is sent from your browser to Web3Forms, a form service, which passes it to the Wrap26 team, who reply by email. It does not go through Wrap26's own server, is not kept by it and is not linked to your Blipfoto account.")}
${section('Counts', 'So that we can see how the service is used, we keep daily totals of how many wraps and videos were made, saved or shared, and how many links were made and opened. We also count how many people made cards to help promote Blipfoto, and how many cards were downloaded. They are plain counts and hold nothing about you, so they stay after 31 March 2027 and when you delete your wrap. To count each person once, we keep a scrambled form of your username until 31 March 2027.')}
${section('Deleting', 'Sign in and choose Delete my wrap. If you have changed your username since making it, or cannot sign in, use Contact. Our database keeps a recovery history, so deleted records (not your cards or video) can remain in it for up to 30 days.')}
<h2>Get in touch</h2><p><a href="#contact">Contact the Wrap26 team</a></p><h2>The code</h2><p>${external(SOURCE, 'Blipfoto Wrap26 is open source')} (GPL-3.0).</p>`;
}

export function render(screen: Screen, local: Local, now: number): string {
  switch (screen.name) {
    case 'welcome':
      return welcome(screen.notice, local.unlocked);
    case 'unconfirmed':
      return `<h1>We couldn't confirm this wrap is yours just now. Nothing has been changed.</h1>${row(signIn('Try again'))}<p><a href="#contact">Get in touch</a></p>`;
    case 'before':
      return before(screen.status, local);
    case 'making':
      return making(screen.status, now);
    case 'problem':
      return problem(screen.status);
    case 'invite':
      return inviteScreen(screen.status !== null);
    case 'ready':
      return ready(screen.status, local);
    case 'view':
      return view(screen.status, local);
    case 'download':
      return download(screen.status, local);
    case 'video':
      return videoScreen(screen.status, local, false);
    case 'video-cards':
      return videoScreen(screen.status, local, true);
    case 'create-link':
      return createLink(screen.status, local);
    case 'manage-link':
      return manageLink(screen.status, local);
    case 'delete':
      return remove();
    case 'about':
      return about(screen.status);
    case 'contact':
      return contactPage(screen.status, local);
    case 'admin':
      return adminPage(local.admin, local.range, now);
    case 'closed':
      return '<h1>Blipfoto Wrap26 has closed.</h1><p>Stored wraps have been deleted.</p>';
    case 'offline':
      return `<h1>We can't reach Blipfoto Wrap26 just now.</h1>${row(button('Try again', 'reload', { style: 'go' }))}`;
  }
}
