// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { buildCards, namesOthers, type CardKind, type WrapStats } from '@b-oss/b-wrap26-core';
import { chromium, type Browser, type Page } from 'playwright-core';

import { drawCard } from './cards.js';
import { CARD_HEIGHT, CARD_WIDTH, SCALE, cardDocument } from './page.js';
import { photoStore, type Photo } from './photos.js';

/** Changes whenever the same figures would draw differently. */
export const TEMPLATE_VERSION = 1;

/** An address that resolves nowhere: every request the page makes is answered here or refused. */
const ORIGIN = 'http://cards.invalid';
/** Below this share of mosaic tiles loaded, the cover is not worth keeping. */
const LEAST_TILES = 0.8;

export interface LinkArea {
  /** Fractions of the card's width and height. */
  x: number;
  y: number;
  w: number;
  h: number;
  href: string;
  label: string;
}

export interface RenderedCard {
  file: string;
  kind: CardKind;
  title: string;
  alt: string;
  namesOthers: boolean;
  links: LinkArea[];
}

export interface Manifest {
  templateVersion: number;
  width: number;
  height: number;
  cards: RenderedCard[];
}

export class MissingPhotoError extends Error {
  constructor(
    readonly card: string,
    readonly urls: string[],
  ) {
    super(`${urls.length} photo(s) for the ${card} card could not be fetched`);
    this.name = 'MissingPhotoError';
  }
}

const FONT_PATH = /^\/fonts\/(anton|inter)\/(\d00\.css|files\/[a-z0-9-]+\.woff2?)$/;

export function fontFile(path: string): string | null {
  const match = FONT_PATH.exec(path);
  if (!match) return null;
  const require = createRequire(import.meta.url);
  const root = dirname(require.resolve(`@fontsource/${match[1]}/package.json`));
  return join(root, match[2] ?? '');
}

async function serve(
  page: Page,
  documentFor: () => string,
  photos: (url: string) => Promise<Photo | null>,
): Promise<void> {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === ORIGIN) {
      if (url.pathname === '/') {
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: documentFor() });
      }
      const font = fontFile(url.pathname);
      return font ? route.fulfill({ path: font }) : route.abort();
    }
    const found = await photos(url.href);
    return found
      ? route.fulfill({ contentType: found.contentType, body: found.body })
      : route.abort();
  });
}

/** Where the linked elements ended up, and which photos did not arrive. */
async function measure(page: Page, size: { width: number; height: number }) {
  return page.evaluate(async ({ width, height }) => {
    await document.fonts.ready;
    const links = [...document.querySelectorAll<HTMLElement>('[data-href]')].map((el) => {
      const box = el.getBoundingClientRect();
      return {
        x: box.left / width,
        y: box.top / height,
        w: box.width / width,
        h: box.height / height,
        href: el.dataset['href'] ?? '',
        label: el.dataset['label'] ?? '',
        tile: el.classList.contains('t'),
      };
    });
    const photos = [...document.querySelectorAll<HTMLImageElement>('img[data-photo]')].map(
      (img) => ({
        kind: img.dataset['photo'],
        url: img.src,
        ok: img.complete && img.naturalWidth > 0,
      }),
    );
    return { links, photos };
  }, size);
}

/** Mosaic tiles under the cover's title are too faint to be meant as links. */
const MOSAIC_LINKS_END = 0.58;

const clip = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 10_000;

export async function renderCards(
  stats: WrapStats,
  outDir: string,
  options: { photos?: (url: string) => Promise<Photo | null>; browser?: Browser } = {},
): Promise<Manifest> {
  const photos = options.photos ?? photoStore();
  const browser = options.browser ?? (await chromium.launch({ args: ['--no-sandbox'] }));
  const size = { width: CARD_WIDTH, height: CARD_HEIGHT };
  await mkdir(outDir, { recursive: true });
  // The cards are static, so the page never runs script: nothing in a title or name could.
  const context = await browser.newContext({
    viewport: size,
    deviceScaleFactor: SCALE,
    javaScriptEnabled: false,
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    let current = '';
    await serve(page, () => current, photos);
    const cards: RenderedCard[] = [];
    for (const [index, card] of buildCards(stats).entries()) {
      const drawn = drawCard(card, stats);
      current = cardDocument(drawn.html);
      await page.goto(`${ORIGIN}/`, { waitUntil: 'load', timeout: 120_000 });
      const found = await measure(page, size);
      const missing = found.photos.filter((p) => !p.ok);
      const tiles = found.photos.filter((p) => p.kind === 'tile');
      const lostTiles = missing.filter((p) => p.kind === 'tile').length;
      if (missing.length > lostTiles || lostTiles > tiles.length * (1 - LEAST_TILES)) {
        throw new MissingPhotoError(
          card.kind,
          missing.map((p) => p.url),
        );
      }
      const file = `${String(index + 1).padStart(2, '0')}.jpg`;
      await writeFile(join(outDir, file), await page.screenshot({ type: 'jpeg', quality: 90 }));
      const links = found.links
        .filter((l) => l.x < 1 && l.y < (l.tile ? MOSAIC_LINKS_END : 1))
        .map(({ x, y, w, h, href, label }) => ({
          x: clip(x),
          y: clip(y),
          w: clip(Math.min(w, 1 - x)),
          h: clip(Math.min(h, 1 - y)),
          href,
          label,
        }));
      cards.push({
        file,
        kind: card.kind,
        title: drawn.title,
        alt: drawn.alt,
        namesOthers: namesOthers(card),
        links,
      });
    }
    return {
      templateVersion: TEMPLATE_VERSION,
      width: CARD_WIDTH * SCALE,
      height: CARD_HEIGHT * SCALE,
      cards,
    };
  } finally {
    await context.close();
    if (!options.browser) await browser.close();
  }
}
