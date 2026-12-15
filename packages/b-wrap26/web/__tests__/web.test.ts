// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it } from 'vitest';

import type { Loaded, WrapStatus } from '../api.js';
import { header } from '../chrome.js';
import { screenFor } from '../screen.js';
import { render, type Local } from '../views.js';
import { crc32, zip } from '../zip.js';

const card = {
  file: '01.jpg',
  kind: 'cover' as const,
  title: 'Cover',
  alt: 'The "cover"',
  namesOthers: false,
  links: [{ x: 0.1, y: 0.2, w: 0.3, h: 0.4, href: 'https://x.test/?a="b"', label: '<i>' }],
};

const base: WrapStatus = {
  username: '<owner>',
  protected: false,
  consentPending: false,
  refusal: null,
  wrap: null,
  share: null,
  job: null,
  video: null,
  videoJob: null,
  videoRefusal: null,
};
const wrap = { id: 'w1', madeAt: Date.parse('2026-12-03T10:00:00Z'), cards: [card, card] };
const job = {
  state: 'reading' as const,
  read: 50,
  total: 300,
  resumeAt: null,
  resumeWhy: null,
  error: null,
  ahead: 0,
};

const local = (over: Partial<Local> = {}): Local => ({
  card: 0,
  unlocked: false,
  chosen: new Set([1]),
  unread: 3,
  recounted: false,
  busy: null,
  failure: null,
  canShare: false,
  canShareLink: false,
  canCopy: false,
  origin: 'https://wrap.test',
  understood: false,
  canShareVideo: false,
  videoFile: null,
  cardFiles: new Set(),
  watched: false,
  admin: undefined,
  range: '14',
  contact: 'form',
  ...over,
});

const signedIn = (over: Partial<WrapStatus>): Loaded => ({
  kind: 'signed-in',
  status: { ...base, ...over },
});

const name = (loaded: Loaded, hash = '', query = '') => screenFor(loaded, hash, query).name;

const page = (loaded: Loaded, hash = '', over: Partial<Local> = {}) =>
  render(screenFor(loaded, hash, ''), local(over), 0);

describe('screenFor', () => {
  it('lands each kind of visitor where the design says', () => {
    expect(name({ kind: 'signed-out' })).toBe('welcome');
    expect(name({ kind: 'signed-out' }, '', '?signin=unconfirmed')).toBe('unconfirmed');
    expect(name({ kind: 'closed' }, '#about')).toBe('closed');
    expect(name(signedIn({ consentPending: true }))).toBe('before');
    expect(name(signedIn({}))).toBe('before');
    expect(name(signedIn({ job }))).toBe('making');
    expect(name(signedIn({ job: { ...job, state: 'failed' } }))).toBe('problem');
    expect(name(signedIn({ wrap }))).toBe('ready');
    expect(name(signedIn({ wrap, job }))).toBe('making');
    expect(name(signedIn({ wrap, consentPending: true }))).toBe('before');
  });

  it('opens the owner screens only when there is a wrap', () => {
    expect(name(signedIn({ wrap }), '#view')).toBe('view');
    expect(name(signedIn({ wrap, job }), '#ready')).toBe('ready');
    expect(name(signedIn({}), '#view')).toBe('before');
    expect(name({ kind: 'signed-out' }, '#delete')).toBe('welcome');
  });
});

describe('render', () => {
  it('warns about unread comments before anything is read', () => {
    const html = page(signedIn({ consentPending: true, protected: true }));
    expect(html).toContain('You currently have 3 unread comments');
    expect(html).toContain('will be marked as read');
    expect(html).toContain('Your journal is protected');
    expect(page(signedIn({ consentPending: true }), '', { unread: 0 })).not.toContain('currently');
  });

  it('will not continue before the count is in, or past a limit', () => {
    expect(page(signedIn({ consentPending: true }), '', { unread: undefined })).toMatch(
      /data-act="start" disabled/,
    );
    const refused = page(signedIn({ consentPending: true, refusal: { refused: 'monthly-cap' } }));
    expect(refused).not.toContain('data-act="start"');
  });

  it('says so when the unread count cannot be had', () => {
    const html = page(signedIn({ consentPending: true }), '', { unread: null });
    expect(html).toContain("couldn't check how many unread comments");
    expect(html).toContain('will be marked as read');
  });

  it('leaves the buttons usable after a failure, and not during work', () => {
    const failed = { failure: "That didn't work. Try again." };
    expect(page(signedIn({ wrap }), '#download', failed)).not.toMatch(/data-act="zip" disabled/);
    expect(page(signedIn({ wrap }), '#download', { busy: 'Gathering' })).toMatch(
      /data-act="zip" disabled/,
    );
  });

  it('says why it is waiting', () => {
    const waiting = { ...job, resumeAt: 9 * 60_000 };
    expect(page(signedIn({ job: { ...waiting, resumeWhy: 'limit' } }))).toContain(
      'request limit. Resuming in about 9 minutes',
    );
    expect(page(signedIn({ job: { ...waiting, resumeWhy: 'unreachable' } }))).toContain(
      "can't reach Blipfoto",
    );
  });

  it('says what is wrong while a failed drawing waits to be tried again', () => {
    const waiting = { ...job, state: 'queued' as const, resumeWhy: 'renderer' as const };
    expect(page(signedIn({ job: { ...waiting, resumeAt: 30_000 } }))).toContain(
      'trouble drawing cards just now. Trying again shortly',
    );
    expect(page(signedIn({ job: { ...waiting, resumeWhy: 'limit', resumeAt: 15_000 } }))).toContain(
      'Waiting for room',
    );
  });

  it('never lets a name or label become markup', () => {
    const status = signedIn({ wrap, consentPending: true });
    for (const html of [page(status), page(signedIn({ wrap }), '#view')]) {
      expect(html).not.toContain('<owner>');
      expect(html).not.toContain('<i>');
    }
    expect(header(screenFor(signedIn({ wrap }), '', '')).drawer).toContain('&lt;owner&gt;');
  });

  it('lays the linked areas over the card', () => {
    expect(page(signedIn({ wrap }), '#view')).toContain('left:10.00%;top:20.00%;width:30.00%');
  });

  it('puts arrows by the card, dead at either end, and no caption under it', () => {
    const first = page(signedIn({ wrap }), '#view');
    expect(first).toMatch(/class="arrow previous"[^>]* disabled/);
    expect(first).not.toMatch(/class="arrow next"[^>]* disabled/);
    expect(first).not.toContain('Card 1 of 2');
    expect(page(signedIn({ wrap }), '#view', { card: 1 })).toMatch(
      /class="arrow next"[^>]* disabled/,
    );
  });

  it('puts Back beside the title where a page has it', () => {
    for (const hash of ['#download', '#video', '#link']) {
      expect(page(signedIn({ wrap }), hash)).toMatch(
        /<div class="titled"><a class="button back" href="#ready">‹ Back<\/a><h1>/,
      );
    }
    expect(page({ kind: 'signed-out' }, '#about')).toContain('class="button back" href="#"');
  });

  it('says that deleted records can remain in the recovery history', () => {
    expect(page({ kind: 'signed-out' }, '#about')).toContain(
      'Our database keeps a recovery history, so deleted records (not your cards or video) can remain in it for up to 30 days.',
    );
  });

  it('shows three example cards on the welcome screen', () => {
    const html = page({ kind: 'signed-out' });
    expect(html.match(/src="\/examples\/(days|views|blip)\.jpg"/g)).toHaveLength(3);
  });

  it('offers sign-in on the welcome screen only once unlocked', () => {
    const locked = page({ kind: 'signed-out' });
    expect(locked).toContain('Coming Soon!');
    expect(locked).not.toContain('/auth/login');
    expect(locked).not.toContain('Made one already');
    const open = page({ kind: 'signed-out' }, '', { unlocked: true });
    expect(open).not.toContain('Coming Soon!');
    expect(open).toContain('/auth/login');
    expect(open).toContain('Made one already');
  });

  it('gives each choice on the ready screen an icon', () => {
    const html = page(signedIn({ wrap }));
    expect(html.match(/class="choice"/g)).toHaveLength(4);
    expect(html.match(/<svg class="icon"/g)).toHaveLength(4);
  });

  it('offers sharing only where the device can', () => {
    expect(page(signedIn({ wrap }), '#download')).not.toContain('data-act="share"');
    expect(page(signedIn({ wrap }), '#download', { canShare: true })).toContain('data-act="share"');
  });
});

describe('the bar and footer', () => {
  it('carries the white Blipfoto logo, linking to Blipfoto, and no b-oss links', () => {
    const { bar, drawer } = header(screenFor(signedIn({ wrap }), '', ''));
    expect(bar).toContain('class="blipfoto" href="https://www.blipfoto.com/"');
    expect(bar).toContain('<svg class="logo"');
    expect(bar).toContain('class="brand" href="#ready">Wrap26');
    expect(bar).toContain('data-act="sign-out"');
    expect(drawer).toContain('My wrap');
    expect(drawer).toContain('About and privacy');
    expect(bar + drawer).not.toMatch(/b-oss/i);
    expect(drawer).not.toContain('More from');
  });

  it('shows the logo and no menu entries to someone who is not signed in', () => {
    const { bar, drawer } = header(screenFor({ kind: 'signed-out' }, '', ''));
    expect(bar).toContain('class="brand" href="/">Wrap26');
    expect(bar).not.toContain('sign-out');
    expect(drawer).toContain('not signed in');
  });

  it('has Contact in the bar, the drawer and the footer, and a form on its page', () => {
    const { bar, drawer } = header(screenFor({ kind: 'signed-out' }, '', ''));
    expect(bar).toContain('<a href="#contact">Contact</a>');
    expect(drawer).toContain('<a href="#contact">Contact</a>');
    expect(name({ kind: 'signed-out' }, '#contact')).toBe('contact');
    const html = page({ kind: 'signed-out' }, '#contact');
    expect(html).toContain('Write to the Wrap26 team');
    expect(html).toContain('id="contact-form"');
    expect(html).toContain('name="botcheck"');
    expect(html).toContain('maxlength="4000"');
    expect(html).toContain('class="button back" href="#"');
    expect(page(signedIn({ wrap }), '#contact')).toContain('href="#ready"');
    expect(page({ kind: 'signed-out' }, '#contact', { contact: 'sent' })).toContain('Thank you');
  });

  it('links About to the in-app Contact page, and says who receives messages', () => {
    const about = page({ kind: 'signed-out' }, '#about');
    expect(about).toContain('href="#contact"');
    expect(about).not.toContain('b-oss.dev');
    expect(about).toContain('Web3Forms');
  });

  it('says on About who stands behind it and who to ask', () => {
    const about = page({ kind: 'signed-out' }, '#about');
    expect(about).toContain('Blipfoto Wrap26 is an experimental project from Blipfoto');
    expect(about).toContain('contact the Wrap26 team directly for support');
    expect(about).toContain('held on behalf of Blipfoto');
    expect(about).toContain('href="https://www.blipfoto.com/"');
    expect(about).not.toMatch(/unofficial|official|endorsed|Blipfuture|maintainer|part of b-oss/i);
  });
});

describe('a shared link', () => {
  const shared = { id: 'abc', cards: [1] };

  it('opens the form until there is a link, and then its management', () => {
    expect(name(signedIn({ wrap }), '#link')).toBe('create-link');
    expect(name(signedIn({ wrap, share: shared }), '#link')).toBe('manage-link');
    expect(name(signedIn({ wrap, share: shared }), '#change')).toBe('create-link');
    expect(page(signedIn({ wrap, share: shared }), '#link')).toContain('https://wrap.test/s/abc');
  });

  it('cannot be made until the warning is accepted', () => {
    const html = page(signedIn({ wrap, protected: true }), '#link');
    expect(html).toMatch(/data-act="share-link" disabled/);
    expect(html).toContain('Anyone with this link can see');
    expect(html).toContain('Your journal is protected');
    expect(page(signedIn({ wrap }), '#link', { understood: true })).not.toMatch(
      /data-act="share-link" disabled/,
    );
  });

  it('warns when a chosen card names other members', () => {
    const named = { ...wrap, cards: [card, { ...card, namesOthers: true }] };
    expect(page(signedIn({ wrap: named }), '#link')).not.toContain("other members' names");
    expect(page(signedIn({ wrap: named }), '#link', { chosen: new Set([2]) })).toContain(
      "other members' names",
    );
  });
});

describe('a video', () => {
  const video = { id: 'v1', cards: [1, 2], madeAt: 0 };
  const videoJob = { state: 'drawing' as const, cards: [1], resumeAt: null, resumeWhy: null };

  it('is offered on the ready screen, with its state', () => {
    expect(page(signedIn({ wrap }))).toContain('href="#video"');
    expect(page(signedIn({ wrap, video }))).toContain('Video ready');
    expect(page(signedIn({ wrap, videoJob }))).toContain('Being made');
  });

  it('moves from choosing to making to playing', () => {
    const choosing = page(signedIn({ wrap }), '#video', { chosen: new Set([1, 2]) });
    expect(choosing).toContain('About 6 seconds long');
    expect(choosing).toContain('data-act="make-video"');
    expect(page(signedIn({ wrap, videoJob }), '#video')).toContain('Making your video');
    expect(page(signedIn({ wrap, videoJob }), '#video-cards')).toContain('Making your video');
    const ready = page(signedIn({ wrap, video }), '#video');
    expect(ready).toContain('src="/api/wrap/video?v=v1"');
    expect(ready).toContain('download=');
    expect(ready).not.toContain('data-act="send-video"');
    expect(page(signedIn({ wrap, video }), '#video-cards')).toContain('data-act="make-video"');
  });

  it('can be shared only once it is in hand', () => {
    const share = (videoFile: Local['videoFile']) =>
      page(signedIn({ wrap, video }), '#video', { canShareVideo: true, videoFile });
    expect(share('getting')).toMatch(/data-act="send-video" disabled/);
    expect(share('ready')).not.toMatch(/data-act="send-video" disabled/);
  });

  it('offers another try after a failure, and says when no more may be made', () => {
    const failed = { ...videoJob, state: 'failed' as const };
    expect(page(signedIn({ wrap, videoJob: failed }), '#video')).toContain('retry-video');
    const videoRefusal = { refused: 'made-today' as const, again: 0 };
    const html = page(signedIn({ wrap, video, videoRefusal }), '#video');
    expect(html).toContain('once a day');
    expect(html).not.toContain('href="#video-cards"');
  });
});

describe('zip', () => {
  it('computes the standard checksum', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('stores each file with a directory entry', () => {
    const parts = zip([{ name: 'a.jpg', data: new Uint8Array([1, 2, 3]) }]);
    const bytes = new Uint8Array(parts.flatMap((part) => [...part]));
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
    // Where the directory starts: after one local header, its name and its data.
    expect(view.getUint32(bytes.length - 6, true)).toBe(30 + 5 + 3);
  });
});
