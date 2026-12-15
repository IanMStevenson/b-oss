// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import type { Manifest, RenderedCard } from '@b-oss/b-wrap26-core';
import { describe, expect, it } from 'vitest';

import { makeWrap } from '../job.js';
import { handle } from '../routes.js';
import { browser, ORIGIN } from './browser.js';
import { steps, world, type World } from './fakes.js';

const card = (kind: RenderedCard['kind'], title: string): RenderedCard => ({
  file: `${title}.jpg`,
  kind,
  title,
  alt: `${title} <alt>`,
  namesOthers: kind === 'fans',
  links: [],
});

const cards = [card('cover', 'Cover'), card('fans', 'Biggest fans'), card('award', 'Most viewed')];

function drawing(w: World, shown: RenderedCard[]): void {
  const manifest: Manifest = { templateVersion: 1, width: 1080, height: 1920, cards: shown };
  w.ctx.renderer = () =>
    Promise.resolve({ manifest, images: shown.map((c) => btoa(`image of ${c.title}`)) });
}

async function owner(w: World) {
  drawing(w, cards);
  const b = browser(w);
  await b.signIn('Owner');
  await b.send('POST', '/api/wrap');
  const run = w.started.at(-1);
  if (!run) throw new Error('nothing started');
  await makeWrap(w.ctx, steps(w), run);
  const wrapId = async () => (await b.status()).wrap?.id ?? '';
  const put = async (chosen: number[], over: object = {}) =>
    b.send(
      'PUT',
      '/api/wrap/share',
      {},
      { wrap: await wrapId(), cards: chosen, understood: true, ...over },
    );
  const link = async () => (await b.status()).share;
  return { b, put, link };
}

const visit = (w: World, path: string) => handle(w.ctx, new Request(`${ORIGIN}${path}`));

describe('a shared link', () => {
  it('shows anyone the chosen cards and no others', async () => {
    const w = world();
    const { put, link } = await owner(w);
    expect(await link()).toBeNull();
    expect((await put([1, 3])).status).toBe(200);
    const id = (await link())?.id ?? '';
    const page = await visit(w, `/s/${id}`);
    const html = await page.text();
    expect(page.status).toBe(200);
    expect(page.headers.get('X-Robots-Tag')).toContain('noindex');
    expect(html).toContain(`content="${ORIGIN}/s/${id}/cards/1"`);
    expect(html).toContain('Cover &lt;alt&gt;');
    const list = await (
      await visit(w, `/s/${id}/wrap.json`)
    ).json<{ cards: { title: string }[] }>();
    expect(list.cards.map((c) => c.title)).toEqual(['Cover', 'Most viewed']);
    expect(await (await visit(w, `/s/${id}/cards/2`)).text()).toBe('image of Most viewed');
    expect((await visit(w, `/s/${id}/cards/3`)).status).toBe(404);
  });

  it('is served as just the card, with arrows waiting for the viewer', async () => {
    const w = world();
    const { put, link } = await owner(w);
    await put([1, 3]);
    const html = await (await visit(w, `/s/${(await link())?.id}`)).text();
    expect(html).toContain('<title>Owner&#39;s 2026 on Blipfoto</title>');
    expect(html).toContain('<h1 class="unseen">');
    expect(html).not.toContain('Card 1 of');
    expect(html.match(/class="arrow (previous|next)"[^>]* disabled/g)).toHaveLength(2);
    expect(html).toContain('class="own" href="/">Make your own');
    expect(html).toContain('class="blipfoto" href="https://www.blipfoto.com/"');
    expect(html).toContain('experimental project from Blipfoto');
    expect(html).not.toMatch(/b-oss|unofficial/i);
    expect(html).not.toContain('github.com');
  });

  it('is made only on consent, from cards of the wrap the member has', async () => {
    const w = world();
    const { put, link } = await owner(w);
    expect((await put([1], { understood: false })).status).toBe(400);
    expect((await put([])).status).toBe(400);
    expect((await put([4])).status).toBe(400);
    expect((await put([1], { wrap: 'another' })).status).toBe(409);
    expect(await link()).toBeNull();
  });

  it('answers a previewer that asks for the head first', async () => {
    const w = world();
    const { put, link } = await owner(w);
    await put([1]);
    const id = (await link())?.id ?? '';
    const head = await handle(w.ctx, new Request(`${ORIGIN}/s/${id}`, { method: 'HEAD' }));
    expect(head.status).toBe(200);
  });

  it('keeps its address when changed, and stops at once when turned off', async () => {
    const w = world();
    const { b, put, link } = await owner(w);
    await put([1]);
    const first = (await link())?.id ?? '';
    await put([2]);
    expect(await link()).toEqual({ id: first, cards: [2] });
    await b.send('DELETE', '/api/wrap/share');
    expect(await link()).toBeNull();
    const gone = await visit(w, `/s/${first}`);
    expect(gone.status).toBe(404);
    expect(await gone.text()).toContain("This wrap isn't available");
    expect((await visit(w, `/s/${first}/cards/1`)).status).toBe(404);
  });

  it('follows a wrap made again, with the same choice', async () => {
    const w = world();
    const { b, put, link } = await owner(w);
    await put([3]);
    w.clock.now += 25 * 60 * 60 * 1000;
    drawing(w, [card('award', 'Most viewed'), card('cover', 'Cover')]);
    await b.signIn('Owner', true);
    await b.send('POST', '/api/wrap');
    await makeWrap(w.ctx, steps(w), w.started.at(-1) ?? { jobId: '', member: '' });
    expect((await link())?.cards).toEqual([1]);
  });

  it('goes with the wrap when that is deleted', async () => {
    const w = world();
    const { b, put, link } = await owner(w);
    await put([1]);
    const id = (await link())?.id ?? '';
    await b.send('DELETE', '/api/wrap');
    expect((await visit(w, `/s/${id}`)).status).toBe(404);
  });

  it('cannot be changed from another site, and closes with the service', async () => {
    const w = world();
    const { b, put, link } = await owner(w);
    await put([1]);
    const id = (await link())?.id ?? '';
    const other = await b.send('DELETE', '/api/wrap/share', { Origin: 'https://elsewhere.test' });
    expect(other.status).toBe(403);
    w.clock.now = Date.parse('2027-04-02T00:00:00Z');
    const closed = await visit(w, `/s/${id}`);
    expect(closed.status).toBe(410);
    expect(await closed.text()).toContain('Blipfoto Wrap26 has closed');
  });
});
