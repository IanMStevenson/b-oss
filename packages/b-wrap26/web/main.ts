// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Fetches where the member stands, shows the matching screen and acts on what they press.

import {
  load,
  loadAdmin,
  send,
  sendContact,
  unreadTotal,
  type Loaded,
  type WrapStatus,
} from './api.js';
import { fetched } from './prefetch.js';
import { header } from './chrome.js';
import { mountInvite } from './invite-page.js';
import {
  canShareImages,
  canShareVideos,
  fetchCard,
  fetchVideo,
  saveCard,
  saveZip,
  shareFiles,
} from './save.js';
import { screenFor, type Screen } from './screen.js';
import { linkAddress } from './link-views.js';
import { render, type Local } from './views.js';
import { videoMaking } from './video-views.js';
import { unlocker } from './unlock.js';
import { onSteps } from './viewer.js';

const POLL_MS = 3000;

const part = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Page lacks #${id}`);
  return found;
};

let loaded: Loaded = { kind: 'signed-out' };
let screen: Screen = { name: 'welcome', notice: null };
const testers = unlocker(() => window.localStorage);
const local: Local = {
  card: 0,
  unlocked: testers.unlocked(),
  chosen: new Set(),
  understood: false,
  canShareVideo: canShareVideos(),
  videoFile: null,
  cardFiles: new Set(),
  unread: undefined,
  recounted: false,
  busy: null,
  failure: null,
  canShare: canShareImages(),
  canShareLink: typeof navigator.share === 'function',
  canCopy: window.isSecureContext && 'clipboard' in navigator,
  origin: location.origin,
  watched: false,
  admin: undefined,
  range: '14',
  contact: 'form',
};
let shown = '';
/** The screen last arrived at, and the wrap it was showing. */
let arrived = '';
let timer: ReturnType<typeof setTimeout> | undefined;
const cardsToShare = fetched();
const videoToShare = fetched();
/** The wrap and the video those are for. */
let cardsOf = '';
let videoOf = '';

const status = (): WrapStatus | null => (loaded.kind === 'signed-in' ? loaded.status : null);

function draw(): void {
  screen = screenFor(loaded, location.hash, location.search);
  const { bar, drawer } = header(screen);
  const body = render(screen, local, Date.now());
  document.body.classList.toggle('viewing', screen.name === 'view');
  document.body.classList.toggle('inviting', screen.name === 'invite');
  // Redrawn only on a change, so that a poll does not disturb focus or reload images.
  const next = `${bar}\n${drawer}\n${body}`;
  if (next === shown) return;
  shown = next;
  part('bar').innerHTML = bar;
  part('drawer').innerHTML = drawer;
  const playing = part('main').querySelector<HTMLVideoElement>('video[data-keep]');
  part('main').innerHTML = body;
  // A video already on the page is put back, so that a redraw does not stop it.
  if (playing) {
    part('main')
      .querySelector(`video[data-keep="${CSS.escape(playing.dataset['keep'] ?? '')}"]`)
      ?.replaceWith(playing);
  }
  const invite = document.getElementById('invite');
  const mine = status();
  if (invite && mine) void mountInvite(invite, mine.username, mine.protected);
}

/** Fetches what the screen offers to share, so that it is in hand when Share is tapped. */
function prefetch(): void {
  const mine = status();
  const wrap = mine?.wrap;
  if (!mine || !wrap) return;
  if (screen.name === 'download' && local.canShare) {
    if (cardsOf !== wrap.id) local.cardFiles = new Set();
    cardsOf = wrap.id;
    const all = wrap.cards.map((_, i) => i + 1);
    cardsToShare.want(
      wrap.id,
      all,
      (n) => fetchCard(mine, n),
      (n, ok) => {
        if (ok) local.cardFiles.add(n);
        else local.failure = "Some cards couldn't be fetched to share. Go back and try again.";
        draw();
      },
    );
  }
  const video = mine.video;
  if (screen.name === 'video' && video && local.canShareVideo && !videoMaking(mine)) {
    if (videoOf !== video.id) local.videoFile = null;
    videoOf = video.id;
    if (local.videoFile === 'ready') return;
    local.videoFile = 'getting';
    videoToShare.want(
      video.id,
      [0],
      () => fetchVideo(mine),
      (_, ok) => {
        local.videoFile = ok ? 'ready' : 'failed';
        if (!ok) local.failure = "The video couldn't be fetched to share. Go back and try again.";
        draw();
      },
    );
    draw();
  }
}

/** Things to do on arriving at a screen. */
function arrive(): void {
  // A wrap made again counts as arriving afresh: ticks and consent given for the old cards must not
  // carry over to the new ones, which have the same numbers.
  // So does a new video: it may not be what was agreed to for the old one.
  const here = `${screen.name} ${status()?.wrap?.id ?? ''} ${status()?.video?.id ?? ''}`;
  if (here === arrived) return;
  arrived = here;
  if (screen.name === 'making') local.watched = true;
  if (screen.name === 'contact' && local.contact === 'sent') local.contact = 'form';
  if (screen.name === 'admin') {
    local.admin = undefined;
    void loadAdmin().then((stats) => {
      local.admin = stats;
      draw();
    });
  }
  window.scrollTo(0, 0);
  local.failure = null;
  if (screen.name === 'view') local.card = 0;
  if (screen.name === 'download')
    local.chosen = new Set(status()?.wrap?.cards.map((_, i) => i + 1));
  if (screen.name === 'create-link') {
    const { wrap, share } = screen.status;
    // What is already shared, or else every card that names nobody else.
    local.chosen = new Set(
      share?.cards ?? wrap?.cards.flatMap((card, i) => (card.namesOthers ? [] : [i + 1])),
    );
    local.understood = false;
  }
  if (screen.name === 'video' || screen.name === 'video-cards') {
    const { wrap, video, videoJob } = screen.status;
    // What was chosen last, or else every card that names nobody else: a video is for sharing.
    local.chosen = new Set(
      videoJob?.cards ??
        video?.cards ??
        wrap?.cards.flatMap((card, i) => (card.namesOthers ? [] : [i + 1])),
    );
  }
  // What was just drawn may show what was left from last time.
  draw();
  if (screen.name === 'before' && screen.status.consentPending && !screen.status.refusal) {
    local.unread = undefined;
    local.recounted = false;
    draw();
    void unreadTotal().then((n) => {
      local.unread = n;
      draw();
    });
  }
}

function update(): void {
  draw();
  arrive();
  prefetch();
  clearTimeout(timer);
  const mine = status();
  const job = mine?.job;
  if ((job && job.state !== 'failed') || (mine && videoMaking(mine))) {
    timer = setTimeout(() => void refresh(), POLL_MS);
  }
}

async function refresh(): Promise<void> {
  const next = await load();
  // A poll that fails changes nothing; the next one may not.
  if (!(next.kind === 'offline' && loaded.kind === 'signed-in')) loaded = next;
  update();
}

async function working(message: string, work: () => Promise<void>): Promise<void> {
  if (local.busy) return;
  local.busy = message;
  local.failure = null;
  draw();
  try {
    await work();
  } catch (error) {
    // Closing the share sheet is not a failure.
    if (!(error instanceof Error && error.name === 'AbortError')) {
      local.failure = "That didn't work. Try again.";
    }
  } finally {
    local.busy = null;
    draw();
  }
}

function goTo(hash: string): void {
  history.replaceState(null, '', `/${hash}`);
}

async function leave(method: 'POST' | 'DELETE', path: string, hash: string): Promise<void> {
  if (!(await send(method, path))) window.alert("That didn't work. Try again.");
  else goTo(hash);
  await refresh();
}

/** Continue on "Before we start": the unread total is checked again first. */
const start = (): Promise<void> =>
  working('Starting…', async () => {
    const now = await unreadTotal();
    if (now !== local.unread) {
      local.unread = now;
      local.recounted = true;
      return;
    }
    await leave('POST', '/api/wrap', '');
  }).then(update);

const chosen = (): number[] => [...local.chosen].sort((a, b) => a - b);

const saveLink = (wrap: string): Promise<void> =>
  working('Saving…', async () => {
    const body = { wrap, cards: chosen(), understood: local.understood };
    if (!(await send('PUT', '/api/wrap/share', body))) {
      // The wrap may have been made again meanwhile: show what there is now.
      await refresh();
      throw new Error('share');
    }
    goTo('#link');
    await refresh();
  });

const makeVideo = (wrap: string, cards: number[]): Promise<void> =>
  working('Starting…', async () => {
    const asked = await send('POST', '/api/wrap/video', { wrap, cards });
    if (asked) goTo('#video');
    await refresh();
    if (!asked) throw new Error('video');
  }).then(update);

const address = (): string => {
  const share = status()?.share;
  return share ? linkAddress(location.origin, share.id) : '';
};

function step(by: number): void {
  const last = (status()?.wrap?.cards.length ?? 1) - 1;
  local.card = Math.max(0, Math.min(last, local.card + by));
  draw();
}

function say(message: string): void {
  local.failure = message;
  draw();
}

function act(name: string, arg: string): void {
  const mine = status();
  switch (name) {
    case 'knock':
      if (!local.unlocked && testers.knock()) {
        local.unlocked = true;
        draw();
      }
      break;
    case 'reload':
      void refresh();
      break;
    case 'start':
      void start();
      break;
    case 'sign-out':
      void leave('DELETE', '/api/session', '');
      break;
    case 'cancel-wrap':
      if (window.confirm('Cancel this wrap? What was read is deleted.')) {
        void leave('POST', '/api/wrap/cancel', '');
      }
      break;
    case 'dismiss':
      void leave('POST', '/api/wrap/cancel', '#ready');
      break;
    case 'delete':
      void leave('DELETE', '/api/wrap', '');
      break;
    case 'again':
      if (
        window.confirm(
          "Make it again? Once a day. You'll sign in with Blipfoto again, and your current wrap stays until the new one is ready.",
        )
      ) {
        location.assign('/auth/login?again=1');
      }
      break;
    case 'range':
      if (arg === '14' || arg === '30' || arg === 'all') local.range = arg;
      draw();
      break;
    case 'step':
      step(Number(arg));
      break;
    case 'pick':
      if (!local.chosen.delete(Number(arg))) local.chosen.add(Number(arg));
      draw();
      break;
    case 'all':
      local.chosen = new Set(mine?.wrap?.cards.map((_, i) => i + 1));
      draw();
      break;
    case 'none':
      local.chosen = new Set();
      draw();
      break;
    case 'understood':
      local.understood = !local.understood;
      draw();
      break;
    case 'make-video':
      if (mine?.wrap) void makeVideo(mine.wrap.id, chosen());
      break;
    case 'retry-video':
      if (mine?.wrap && mine.videoJob) void makeVideo(mine.wrap.id, mine.videoJob.cards);
      break;
    case 'send-video': {
      const files = videoToShare.take([0]);
      if (files) {
        void send('POST', '/api/stats/share');
        void working('Sharing…', () => shareFiles(files));
      }
      break;
    }
    case 'share-link':
      if (mine?.wrap && local.understood) void saveLink(mine.wrap.id);
      break;
    case 'copy':
      void navigator.clipboard.writeText(address()).then(
        () => say('Copied.'),
        () => say("That didn't work. Select the link and copy it."),
      );
      break;
    case 'send-link':
      void working('Sharing…', () => navigator.share({ url: address() }));
      break;
    case 'unshare':
      if (
        window.confirm(
          'Turn off the link? It stops working at once. A new link would have a new address.',
        )
      ) {
        void leave('DELETE', '/api/wrap/share', '#ready');
      }
      break;
    case 'save-card':
      if (mine)
        void saveCard(mine, Number(arg)).catch(() => window.alert("That didn't work. Try again."));
      break;
    case 'zip':
      if (mine) void working('Gathering your cards…', () => saveZip(mine, chosen()));
      break;
    case 'share': {
      const files = cardsToShare.take(chosen());
      if (files) {
        void send('POST', '/api/stats/share');
        void working('Sharing…', () => shareFiles(files));
      }
      break;
    }
  }
}

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const pressed = target?.closest<HTMLElement>('[data-act]');
  const menu = pressed?.dataset['act'] === 'menu';
  document.body.classList.toggle('menu', menu);
  if (pressed && !menu) act(pressed.dataset['act'] ?? '', pressed.dataset['arg'] ?? '');
});

document.addEventListener('submit', (event) => {
  const form = event.target instanceof HTMLFormElement ? event.target : null;
  if (!form || form.id !== 'contact-form') return;
  event.preventDefault();
  if (local.contact === 'sending' || !form.reportValidity()) return;
  const data = new FormData(form);
  const field = (name: string): string => {
    const value = data.get(name);
    return typeof value === 'string' ? value : '';
  };
  const said = form.querySelector<HTMLElement>('[role="status"]');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  // The form is not redrawn while sending, so that what was typed survives a failure.
  local.contact = 'sending';
  if (button) button.disabled = true;
  if (said) said.textContent = 'Sending…';
  void sendContact({
    name: field('name'),
    email: field('email'),
    message: field('message'),
    botcheck: form.querySelector<HTMLInputElement>('[name="botcheck"]')?.checked ?? false,
  }).then((result) => {
    local.contact = result === 'sent' ? 'sent' : 'form';
    if (result === 'sent') {
      draw();
      return;
    }
    if (button) button.disabled = false;
    if (said) {
      said.textContent = "That didn't send. Try again in a little while.";
    }
  });
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') document.body.classList.remove('menu');
});

onSteps(() => screen.name === 'view', step);

window.addEventListener('hashchange', update);
void refresh();
