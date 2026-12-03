// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Fetches where the member stands, shows the matching screen and acts on what they press.

import { load, send, unreadTotal, type Loaded, type WrapStatus } from './api.js';
import { header } from './chrome.js';
import { canShareImages, saveCard, saveZip, shareCards } from './save.js';
import { screenFor, type Screen } from './screen.js';
import { linkAddress } from './link-views.js';
import { render, type Local } from './views.js';
import { onSteps } from './viewer.js';

const POLL_MS = 3000;

const part = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Page lacks #${id}`);
  return found;
};

let loaded: Loaded = { kind: 'signed-out' };
let screen: Screen = { name: 'welcome', notice: null };
const local: Local = {
  card: 0,
  chosen: new Set(),
  understood: false,
  unread: undefined,
  recounted: false,
  busy: null,
  failure: null,
  canShare: canShareImages(),
  canShareLink: typeof navigator.share === 'function',
  canCopy: window.isSecureContext && 'clipboard' in navigator,
  origin: location.origin,
  watched: false,
};
let shown = '';
/** The screen last arrived at, and the wrap it was showing. */
let arrived = '';
let timer: ReturnType<typeof setTimeout> | undefined;

const status = (): WrapStatus | null => (loaded.kind === 'signed-in' ? loaded.status : null);

function draw(): void {
  screen = screenFor(loaded, location.hash, location.search);
  const { bar, drawer } = header(screen);
  const body = render(screen, local, Date.now());
  document.body.classList.toggle('viewing', screen.name === 'view');
  // Redrawn only on a change, so that a poll does not disturb focus or reload images.
  const next = `${bar}\n${drawer}\n${body}`;
  if (next === shown) return;
  shown = next;
  part('bar').innerHTML = bar;
  part('drawer').innerHTML = drawer;
  part('main').innerHTML = body;
}

/** Things to do on arriving at a screen. */
function arrive(): void {
  // A wrap made again counts as arriving afresh: ticks and consent given for the old cards must not
  // carry over to the new ones, which have the same numbers.
  const here = `${screen.name} ${status()?.wrap?.id ?? ''}`;
  if (here === arrived) return;
  arrived = here;
  if (screen.name === 'making') local.watched = true;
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
  clearTimeout(timer);
  const job = status()?.job;
  if (job && job.state !== 'failed') timer = setTimeout(() => void refresh(), POLL_MS);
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
    case 'share':
      if (mine) void working('Gathering your cards…', () => shareCards(mine, chosen()));
      break;
  }
}

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const pressed = target?.closest<HTMLElement>('[data-act]');
  const menu = pressed?.dataset['act'] === 'menu';
  document.body.classList.toggle('menu', menu);
  if (pressed && !menu) act(pressed.dataset['act'] ?? '', pressed.dataset['arg'] ?? '');
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') document.body.classList.remove('menu');
});

onSteps(() => screen.name === 'view', step);

window.addEventListener('hashchange', update);
void refresh();
