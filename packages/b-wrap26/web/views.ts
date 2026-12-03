// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Each screen as markup. Pure: what is shown depends only on what is passed in.

import type { RenderedCard } from '@b-oss/b-wrap26-core';

import { cardUrl, type WrapStatus } from './api.js';
import { button, date, esc, when } from './html.js';
import type { Screen } from './screen.js';

/** What the member is doing on a screen, kept while the figures behind it are refreshed. */
export interface Local {
  card: number;
  chosen: Set<number>;
  /** undefined: still asking. null: could not be had. */
  unread: number | null | undefined;
  /** The total changed between showing the page and pressing Continue. */
  recounted: boolean;
  /** Work under way: buttons that would start more of it are disabled. */
  busy: string | null;
  /** Why the last thing asked for did not happen. */
  failure: string | null;
  canShare: boolean;
  /** A wrap has been seen being made on this visit, so its owner is not just coming back. */
  watched: boolean;
}

const CONTACT = 'https://b-oss.dev/contact';
const SOURCE = 'https://github.com/IanMStevenson/b-oss';

const external = (href: string, label: string): string =>
  `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`;

const signIn = (label: string, again = false): string =>
  `<a class="button go" href="/auth/login${again ? '?again=1' : ''}">${esc(label)}</a>`;

const row = (...items: string[]): string => `<div class="row">${items.join('')}</div>`;

const back = '<p><a class="button" href="#ready">← Back</a></p>';

function welcome(notice: 'declined' | 'failed' | 'unconfirmed' | null): string {
  const said =
    notice === 'declined'
      ? "You didn't give access, so nothing was read."
      : notice === 'failed'
        ? "Sign-in didn't complete."
        : '';
  const examples = [
    ['ex-days', '365', 'days in a row'],
    ['ex-views', '9,214', 'views'],
    ['ex-top', '★', 'blip of the year'],
  ].map(([style, big, small]) => `<div class="example ${style}"><b>${big}</b>${small}</div>`);
  return `${said ? `<div class="box warn">${said}</div>` : ''}<h1>Your 2026 on Blipfoto, as cards you can keep or share</h1>
<div class="examples" aria-hidden="true">${examples.join('')}</div>
<h2>What happens</h2><ol><li>You sign in with Blipfoto (read-only).</li><li>We read your year.</li><li>We draw your cards.</li></ol>
<p class="dim">Nothing is shared unless you share it.</p>${row(signIn(said ? 'Try again' : 'Sign in with Blipfoto'))}
<p class="dim">Made one already? Sign in on any phone or computer to get back to it.</p>`;
}

function refused(refusal: NonNullable<WrapStatus['refusal']>): string {
  if (refusal.refused === 'monthly-cap') return "We've made all the wraps we can this month.";
  if (refusal.refused === 'made-today') {
    return `A wrap can be made again once a day: next after ${when(refusal.again)}.`;
  }
  return `That is enough tries for today: try again after ${when(refusal.again)}.`;
}

const progress = (local: Local): string => {
  const said = local.busy ?? local.failure;
  return said ? `<p role="status">${esc(said)}</p>` : '';
};

function before(status: WrapStatus, local: Local): string {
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
    'access-ended': 'Access to your journal ended before we finished.',
    internal: 'Something went wrong on our side.',
  }[error];
  const label = {
    'no-blips': '',
    unreachable: 'Start again',
    'access-ended': 'Sign in again',
    internal: 'Try again',
  }[error];
  const buttons = [
    label ? signIn(label, status.wrap !== null) : '',
    status.wrap ? button('Back to my wrap', 'dismiss') : button('Sign out', 'sign-out'),
  ];
  return `<h1>${message}</h1>${row(...buttons)}`;
}

function ready(status: WrapStatus, local: Local): string {
  const { wrap, job } = status;
  if (!wrap) return '';
  const choice = (href: string, title: string, use: string): string =>
    `<a class="choice" href="${href}"><b>${title}</b><span>${use}</span></a>`;
  const replacing =
    job && job.state !== 'failed'
      ? '<div class="box">A new wrap is being made. <a href="#">See progress</a></div>'
      : '';
  const heading = local.watched ? 'Your 2026 is wrapped' : `Welcome back, ${esc(status.username)}`;
  return `<h1>${heading}</h1>${replacing}<div class="cover"><a href="#view"><img src="${cardUrl(wrap.id, 1)}" alt="${esc(wrap.cards[0]?.alt ?? 'Your cover card')}"></a><p class="dim">Made on ${date(wrap.madeAt)}. Figures are as they were then.</p></div>
<div class="choices">${choice('#view', 'Look through your cards', 'Enjoy it yourself first. Nothing is shared.')}${choice('#download', 'Download the images', 'For Instagram or Facebook stories, or to keep or print your favourites.')}</div>
<p class="dim">Not sure? Look through your cards first. You can come back here at any time, from any device.</p>
<p class="dim">Sharing by web link and making a video are not available yet.</p>
${status.refusal ? `<p class="dim">${refused(status.refusal)}</p>` : ''}${row(button('Make it again', 'again', { disabled: status.refusal !== null || (job !== null && job.state !== 'failed') }), '<a class="button bad" href="#delete">Delete my wrap</a>', button('Sign out', 'sign-out'))}`;
}

function linkAreas(card: RenderedCard): string {
  const pc = (v: number): string => `${(v * 100).toFixed(2)}%`;
  return card.links
    .map(
      (l) =>
        `<a class="area" href="${esc(l.href)}" target="_blank" rel="noopener" aria-label="${esc(l.label)}" title="${esc(l.label)}" style="left:${pc(l.x)};top:${pc(l.y)};width:${pc(l.w)};height:${pc(l.h)}"></a>`,
    )
    .join('');
}

function view(status: WrapStatus, local: Local): string {
  const wrap = status.wrap;
  const at = Math.min(local.card, (wrap?.cards.length ?? 1) - 1);
  const card = wrap?.cards[at];
  if (!wrap || !card) return '';
  const bars = wrap.cards.map((_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('');
  return `${back}<div class="stage"><div class="bars">${bars}</div><img src="${cardUrl(wrap.id, at + 1)}" alt="${esc(card.alt)}">
<button class="tap previous" data-act="step" data-arg="-1" aria-label="Previous card"></button><button class="tap next" data-act="step" data-arg="1" aria-label="Next card"></button>${linkAreas(card)}</div>
<p class="dim centred">Card ${at + 1} of ${wrap.cards.length}: ${esc(card.title)}. Tap right for next, left for back.</p>
${progress(local)}${row(button('Download this card', 'save-card', { arg: String(at + 1), disabled: local.busy !== null }))}`;
}

function download(status: WrapStatus, local: Local): string {
  const wrap = status.wrap;
  if (!wrap) return '';
  const cards = wrap.cards.map((card, i) => {
    const on = local.chosen.has(i + 1);
    return `<button class="pick ${on ? 'on' : ''}" data-act="pick" data-arg="${i + 1}" aria-pressed="${on}" aria-label="${esc(card.title)}"><img src="${cardUrl(wrap.id, i + 1)}" alt="">${card.namesOthers ? '<em>names others</em>' : ''}</button>`;
  });
  const none = local.chosen.size === 0 || local.busy !== null;
  return `${back}<h1>Download images</h1>${row(button('Select all', 'all'), button('Clear', 'none'))}<div class="grid">${cards.join('')}</div>
<p class="dim">${local.chosen.size} of ${wrap.cards.length} cards chosen.</p>${progress(local)}
${row(button('Download (zip)', 'zip', { style: 'go', disabled: none }), local.canShare ? button('Share', 'share', { disabled: none }) : '')}
<p class="dim">To save a single card, open it in View and use Download this card.</p>`;
}

const remove = (): string =>
  `<h1>Delete my wrap?</h1><p>This deletes your cards. It can't be undone. We keep only a record of when you last made a wrap, so you can make a new one a day after that.</p>${row(button('Delete', 'delete', { style: 'bad' }), '<a class="button go" href="#ready">Keep</a>')}`;

function about(status: WrapStatus | null): string {
  const section = (title: string, body: string): string => `<h2>${title}</h2><p>${body}</p>`;
  return `<p><a class="button" href="${status ? '#ready' : '#'}">← Back</a></p><h1>About and privacy</h1>
${section('Who runs it', 'b-wrap26 is part of b-oss, a set of open-source tools for Blipfoto users. It is unofficial: it is not run by or endorsed by Blipfoto.')}
${section('What is read', 'With your permission, read-only: your 2026 blips with their figures, camera details and comments, your followers and who you follow, and your total of unread comments. Reading a blip with its comments marks your unread comments on it as read.')}
${section('What is stored', 'The figures worked out from your year and the card images, until you delete them or until 31 March 2027. What is read along the way is deleted as soon as your cards are drawn.')}
${section('Your sign-in', 'The key Blipfoto gives us is stored encrypted only while your wrap is being made, then ended. If you sign in and do not go on, it is ended within about an hour. A cookie keeps you signed in to this site for 7 days.')}
${section('Limits', 'So that we can allow one wrap a day, we keep a scrambled form of your username with the date you last made one. It stays until 31 March 2027, even if you delete your wrap.')}
${section('Deleting', 'Sign in and choose Delete my wrap. If you have changed your username since making it, or cannot sign in, get in touch.')}
<h2>Get in touch</h2><p>${external(CONTACT, 'Contact b-oss')}</p><h2>The code</h2><p>${external(SOURCE, 'b-wrap26 is open source')} (GPL-3.0).</p>`;
}

export function render(screen: Screen, local: Local, now: number): string {
  switch (screen.name) {
    case 'welcome':
      return welcome(screen.notice);
    case 'unconfirmed':
      return `<h1>We couldn't confirm this wrap is yours just now. Nothing has been changed.</h1>${row(signIn('Try again'))}<p>${external(CONTACT, 'Get in touch')}</p>`;
    case 'before':
      return before(screen.status, local);
    case 'making':
      return making(screen.status, now);
    case 'problem':
      return problem(screen.status);
    case 'ready':
      return ready(screen.status, local);
    case 'view':
      return view(screen.status, local);
    case 'download':
      return download(screen.status, local);
    case 'delete':
      return remove();
    case 'about':
      return about(screen.status);
    case 'closed':
      return '<h1>b-wrap26 has closed.</h1><p>Stored wraps have been deleted.</p>';
    case 'offline':
      return `<h1>We can't reach b-wrap26 just now.</h1>${row(button('Try again', 'reload', { style: 'go' }))}`;
  }
}
