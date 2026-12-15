// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { buildCards, buildStats, type EntryFacts } from '@b-oss/b-wrap26-core';
import { describe, expect, it, vi } from 'vitest';

import { cameraShare, drawCard } from '../cards.js';
import { count, fit, list, longDay } from '../format.js';
import { isPhotoUrl, photoStore } from '../photos.js';
import { STYLE } from '../page.js';
import { TEMPLATE_VERSION, fontFile, linkAreas, spoilingPhotos } from '../render.js';
import { videoArgs, videoSeconds } from '../video.js';

const HOST = 'https://d3ba8mq6xd4ncz.cloudfront.net';
const NASTY = '<script>alert("x")</script>';

const entries: EntryFacts[] = Array.from({ length: 70 }, (_, i) => {
  const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
  const commenters = ['ann', 'bob', 'cat'].slice(0, (i % 3) + 1);
  return {
    id: String(1000 + i),
    date,
    title: `${NASTY} ${i}`,
    views: 100 + i,
    stars: i === 3 ? 90 : 6,
    hearts: i % 5,
    comments: commenters.length,
    commenters,
    description: 'harbour lighthouse meadow kettle bicycle orchard',
    camera: { camera: 'Apple iPhone 16', aperture: 'f/1.8', iso: String(100 + i), shutter: '1/50' },
    imageUrl: `${HOST}/${i}.jpg`,
    thumbnailUrl: `${HOST}/${i}-t.jpg`,
  };
});

const stats = buildStats({
  username: 'owner',
  year: 2026,
  today: '2026-03-11',
  entries,
  people: { followers: 12, following: ['ann'], lifetime: 480 },
  blipsAfterYear: 0,
});
const cards = buildCards(stats);
const drawn = cards.map((card) => ({ card, ...drawCard(card, stats) }));
const of = (kind: string) => drawn.find((d) => d.card.kind === kind);

describe('drawCard', () => {
  it('draws every card of a full year', () => {
    expect(new Set(cards.map((c) => c.kind)).size).toBeGreaterThanOrEqual(14);
    for (const d of drawn) {
      expect(d.html, d.card.kind).toMatch(/^<section .*<\/section>$/s);
      expect(d.alt.length, d.card.kind).toBeGreaterThan(10);
      expect(d.html, d.card.kind).not.toMatch(/undefined|NaN|\[object/);
    }
  });

  it('never lets a title become markup', () => {
    for (const d of drawn) expect(d.html, d.card.kind).not.toContain('<script');
    expect(of('blip-of-the-year')?.html).toContain('&lt;script&gt;');
  });

  it('links photos to blips and names to journals', () => {
    expect(of('cover')?.html).toContain('data-href="https://www.blipfoto.com/entry/1000"');
    expect(of('fans')?.html).toContain('data-href="https://www.blipfoto.com/ann"');
  });

  it('heads the closing card and offers nothing that needs a click', () => {
    expect(of('top-blips')?.html).toContain('2026 on Blipfoto - Wrapped');
    expect(drawn.map((d) => d.html).join('')).not.toMatch(/see it on Blipfoto|<a /);
  });
});

describe('the cover title band', () => {
  it('is on the cover only, with a white logo and the name and year', () => {
    const html = of('cover')?.html ?? '';
    expect(html).toContain('<div class="band"><svg');
    expect(html).toContain('<span class="n">owner</span><span class="y"> · 2026</span>');
    expect(html).not.toContain('class="brand"');
    expect(html).toMatch(
      /<div class="band"><svg data-href="https:\/\/blipfoto\.com" data-label="Blipfoto"/,
    );
    for (const d of drawn.filter((x) => x.card.kind !== 'cover')) {
      expect(d.html, d.card.kind).not.toContain('class="band"');
      expect(d.html, d.card.kind).toContain('class="brand"');
    }
  });

  it('keeps the logo white on the Blipfoto grey, and never lets a name become markup', () => {
    expect(STYLE).toMatch(/\.band\{[^}]*background:#212121;color:#fff/);
    expect(STYLE).toMatch(/\.band \.logo\{[^}]*color:#fff/);
    const odd = drawCard(cards[0], { ...stats, username: '<b>a-very-long-username-indeed</b>' });
    expect(odd.html).toContain('&lt;b&gt;a-very-long-username-indeed&lt;/b&gt;');
    expect(odd.html).not.toContain('<b>a-very');
  });

  it('keeps the card numbering and manifest shape', () => {
    expect(cards.map((c) => c.kind)[0]).toBe('cover');
    expect(TEMPLATE_VERSION).toBe(3);
  });
});

describe('the Blipfoto card', () => {
  it('comes last, with the address as a linked area', () => {
    expect(cards.at(-1)?.kind).toBe('blipfoto');
    const html = of('blipfoto')?.html ?? '';
    expect(html).toContain('Save your life');
    expect(html).toContain('The daily photo journal');
    expect(html).toContain('data-href="https://blipfoto.com"');
    expect(html).toContain('<svg');
  });
});

describe('cameraShare', () => {
  it('claims no fraction the camera did not reach', () => {
    expect(cameraShare(0.96)).toBe('took nearly all of your blips this year.');
    expect(cameraShare(0.25)).toBe('took 1 in 4 of your blips this year.');
    expect(cameraShare(0.15)).toBe('was your most-used camera.');
  });
});

describe('spoilingPhotos', () => {
  const found = (kind: string, ok: number, lost: number) =>
    Array.from({ length: ok + lost }, (_, i) => ({ kind, url: `${kind}${i}`, ok: i < ok }));

  it('tolerates a few missing mosaic tiles, but not many', () => {
    expect(spoilingPhotos(found('tile', 80, 20))).toEqual([]);
    expect(spoilingPhotos(found('tile', 79, 21))).toHaveLength(21);
  });

  it('never tolerates a missing main photo', () => {
    expect(spoilingPhotos([...found('main', 1, 1), ...found('tile', 10, 0)])).toEqual(['main1']);
  });
});

describe('linkAreas', () => {
  const area = { x: 0.5, y: 0.5, w: 0.2, h: 0.2, href: 'h', label: 'l', tile: false };

  it('trims to the card and drops what is off it or under the cover title', () => {
    const areas = linkAreas([
      { ...area, x: 0.9, y: 0.9 },
      { ...area, y: 1.1 },
      { ...area, y: 0.7, tile: true },
      { ...area, y: 0.1, tile: true },
    ]);
    expect(areas).toHaveLength(2);
    expect(areas[0]).toEqual({ x: 0.9, y: 0.9, w: 0.1, h: 0.1, href: 'h', label: 'l' });
  });
});

describe('format', () => {
  it('writes dates, counts and lists', () => {
    expect(longDay('2026-03-14')).toBe('Saturday, 14 March');
    expect([count(1, 'views'), count(2000, 'views')]).toEqual(['1 view', '2,000 views']);
    expect(list(['a', 'b', 'c'])).toBe('a, b and c');
    expect(fit('a short one', 60)).toBe('');
    expect(fit('incomprehensibilities', 84)).toBe(' style="font-size:36px"');
  });
});

describe('photos', () => {
  it('allows only https from the photo hosts', () => {
    expect(isPhotoUrl(`${HOST}/a.jpg`)).toBe(true);
    for (const url of [
      'http://d3ba8mq6xd4ncz.cloudfront.net/a.jpg',
      'https://other.cloudfront.net/a.jpg',
      `${HOST}:8443/a.jpg`,
      'file:///etc/passwd',
      'nonsense',
    ]) {
      expect(isPhotoUrl(url), url).toBe(false);
    }
  });

  it('fetches once, retrying server trouble but not a refusal', async () => {
    const answers = [new Response('', { status: 503 }), image()];
    const fetchImpl = vi.fn(() => Promise.resolve(answers.shift() ?? image()));
    const get = photoStore({ fetchImpl, retryMs: 0 });
    const [a, b] = await Promise.all([get(`${HOST}/a.jpg`), get(`${HOST}/a.jpg`)]);
    expect(a).toBe(b);
    expect(a?.contentType).toBe('image/jpeg');
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const refused = vi.fn(() => Promise.resolve(new Response('', { status: 403 })));
    expect(await photoStore({ fetchImpl: refused })(`${HOST}/b.jpg`)).toBeNull();
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it('gets through more photos than it fetches at once', async () => {
    const get = photoStore({ fetchImpl: () => Promise.resolve(image()), concurrency: 2 });
    const all = await Promise.all(entries.slice(0, 9).map((e) => get(e.imageUrl)));
    expect(all.filter(Boolean)).toHaveLength(9);
  });
});

function image(): Response {
  return new Response('x', { headers: { 'content-type': 'image/jpeg' } });
}

describe('fontFile', () => {
  it('serves the bundled fonts and nothing else', () => {
    expect(fontFile('/fonts/anton/400.css')).toMatch(/anton[/\\]400\.css$/);
    expect(fontFile('/fonts/inter/files/inter-latin-400-normal.woff2')).toBeTruthy();
    expect(fontFile('/fonts/inter/files/../../../x.woff2')).toBeNull();
    expect(fontFile('/etc/passwd')).toBeNull();
  });
});

describe('video', () => {
  it('holds each card and fades into the next', () => {
    const args = videoArgs(['1.jpg', '2.jpg', '3.jpg'], 'out.mp4');
    const filter = args[args.indexOf('-filter_complex') + 1];
    expect(filter).toContain('offset=3');
    expect(filter).toContain('[x1][v2]xfade');
    expect(args[args.lastIndexOf('-t') + 1]).toBe(String(videoSeconds(3)));
  });

  it('manages a single card', () => {
    const args = videoArgs(['1.jpg'], 'out.mp4');
    expect(args[args.indexOf('-map') + 1]).toBe('[v0]');
  });
});
