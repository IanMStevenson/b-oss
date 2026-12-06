// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import type { Manifest, RenderedCard } from '@b-oss/b-wrap26-core';
import { describe, expect, it } from 'vitest';

import { CLOSES_AT } from '../context.js';
import { makeWrap } from '../job.js';
import type { Measure } from '../measures.js';
import { handle } from '../routes.js';
import { adminStats } from '../stats.js';
import { sweep } from '../sweep.js';
import { makeWrapVideo } from '../video-job.js';
import { browser, ORIGIN } from './browser.js';
import { steps, world, type World } from './fakes.js';

const DAY = 24 * 60 * 60 * 1000;

const card = (kind: RenderedCard['kind'], title: string): RenderedCard => ({
  file: `${title}.jpg`,
  kind,
  title,
  alt: title,
  namesOthers: false,
  links: [],
});

const cards = [card('cover', 'Cover'), card('award', 'Top')];

/** A member with a finished wrap. */
async function member(w: World, name = 'Owner') {
  const manifest: Manifest = { templateVersion: 1, width: 1080, height: 1920, cards };
  w.ctx.renderer = () => Promise.resolve({ manifest, images: cards.map((c) => btoa(c.title)) });
  w.site.journals.set(name, ['2026-01-01']);
  const b = browser(w);
  const wrap = async (again: boolean) => {
    await b.signIn(name, again);
    expect((await b.send('POST', '/api/wrap')).status).toBe(202);
    const run = w.started.at(-1);
    if (!run || run.kind) throw new Error('no wrap started');
    await makeWrap(w.ctx, steps(w), run);
  };
  await wrap(false);
  const status = async () =>
    (await b.send('GET', '/api/wrap')).json<{
      wrap: { id: string } | null;
      share: { id: string } | null;
      video: { id: string } | null;
    }>();
  return { b, wrap, status };
}

const totals = async (w: World) => (await adminStats(w.ctx)).totals;

const count = async (w: World, measure: Measure) => (await totals(w))[measure];

describe('who sees the admin screen', () => {
  it('shows the counts to an admin, and says nothing is there to anyone else', async () => {
    const w = world();
    const signedOut = browser(w);
    expect((await signedOut.send('GET', '/api/admin/stats')).status).toBe(401);

    w.site.journals.set('Visitor', []);
    const visitor = browser(w);
    await visitor.signIn('Visitor');
    expect((await visitor.send('GET', '/api/admin/stats')).status).toBe(404);

    w.site.journals.set('Admin', []);
    const admin = browser(w);
    await admin.signIn('Admin');
    const seen = await admin.send('GET', '/api/admin/stats');
    expect(seen.status).toBe(200);
    const stats = await seen.json<{ since: string; days: unknown[] }>();
    expect(stats.days).toEqual([]);
    expect(stats.since).toBe('2026-12-10');
  });

  it('matches the name however it is capitalised', async () => {
    const w = world();
    w.ctx.config.admins = ['cyclops'];
    w.site.journals.set('CyClops', []);
    const b = browser(w);
    await b.signIn('CyClops');
    expect((await b.send('GET', '/api/admin/stats')).status).toBe(200);
  });
});

describe('what is counted', () => {
  it('counts a new user once, and each wrap made', async () => {
    const w = world();
    const { wrap } = await member(w);
    expect(await totals(w)).toMatchObject({ 'new-users': 1, wraps: 1 });
    w.clock.now += 2 * DAY;
    await wrap(true);
    expect(await totals(w)).toMatchObject({ 'new-users': 1, wraps: 2 });
  });

  it('keeps one row of counts for each day', async () => {
    const w = world();
    const { wrap } = await member(w);
    w.clock.now += 2 * DAY;
    await wrap(true);
    const stats = await adminStats(w.ctx);
    expect(stats.since).toBe('2026-12-10');
    expect(stats.days.map((d) => [d.day, d.counts.wraps])).toEqual([
      ['2026-12-12', 1],
      ['2026-12-10', 1],
    ]);
  });

  it('counts a card download only when the page marks it, and not a look', async () => {
    const w = world();
    const { b, status } = await member(w);
    const id = (await status()).wrap?.id;
    await b.send('GET', `/api/wrap/cards/1?wrap=${id}`);
    expect(await count(w, 'card-downloads')).toBe(0);
    await b.send('GET', `/api/wrap/cards/1?wrap=${id}&use=download`);
    await b.send('GET', `/api/wrap/cards/9?wrap=${id}&use=download`);
    expect(await count(w, 'card-downloads')).toBe(1);
  });

  it('counts a video download once, not each piece a browser asks for', async () => {
    const w = world();
    const { b, status } = await member(w);
    const id = (await status()).wrap?.id;
    await b.send('POST', '/api/wrap/video', {}, { wrap: id, cards: [1] });
    const run = w.started.at(-1);
    if (run?.kind !== 'video') throw new Error('no video started');
    await makeWrapVideo(w.ctx, steps(w), run);
    expect(await count(w, 'videos')).toBe(1);
    const video = (await status()).video?.id;
    const get = (headers: Record<string, string>, query = '&use=download') =>
      b.send('GET', `/api/wrap/video?v=${video}${query}`, headers);
    await get({ Range: 'bytes=0-1' }, '');
    await get({ Range: 'bytes=0-1' });
    expect(await count(w, 'video-downloads')).toBe(1);
    await get({ Range: 'bytes=2-' });
    await get({});
    expect(await count(w, 'video-downloads')).toBe(2);
  });

  it('counts a share only from someone with a wrap', async () => {
    const w = world();
    const { b } = await member(w);
    expect((await b.send('POST', '/api/stats/share')).status).toBe(200);
    expect(await count(w, 'shares')).toBe(1);
    w.site.journals.set('Other', []);
    const other = browser(w);
    await other.signIn('Other');
    expect((await other.send('POST', '/api/stats/share')).status).toBe(404);
    expect((await browser(w).send('POST', '/api/stats/share')).status).toBe(401);
    expect(await count(w, 'shares')).toBe(1);
  });

  it('counts a link when made, not when changed, and each visit to its page', async () => {
    const w = world();
    const { b, status } = await member(w);
    const put = async (chosen: number[]) =>
      b.send(
        'PUT',
        '/api/wrap/share',
        {},
        { wrap: (await status()).wrap?.id, cards: chosen, understood: true },
      );
    await put([1]);
    await put([1, 2]);
    expect(await count(w, 'links')).toBe(1);
    const id = (await status()).share?.id;
    const visit = (path: string, method = 'GET') =>
      handle(w.ctx, new Request(`${ORIGIN}${path}`, { method }));
    await visit(`/s/${id}`);
    await visit(`/s/${id}`);
    await visit(`/s/${id}`, 'HEAD');
    await visit(`/s/${id}/cards/1`);
    await visit(`/s/${id}/wrap.json`);
    await visit('/s/nothing-here');
    expect(await count(w, 'link-views')).toBe(2);
  });

  it('survives Delete and the closing date, since it holds nobody', async () => {
    const w = world();
    const { b } = await member(w);
    await b.send('DELETE', '/api/wrap');
    expect(await count(w, 'wraps')).toBe(1);
    w.clock.now = CLOSES_AT + DAY;
    await sweep(w.ctx);
    expect(await totals(w)).toMatchObject({ 'new-users': 1, wraps: 1 });
  });

  it('never stops what it counts if a count cannot be kept', async () => {
    const w = world();
    const { b } = await member(w);
    const real = w.ctx.db.prepare.bind(w.ctx.db);
    w.ctx.db.prepare = (query) => {
      if (query.includes('daily_counts')) throw new Error('no table');
      return real(query);
    };
    expect((await b.send('POST', '/api/stats/share')).status).toBe(200);
  });
});
