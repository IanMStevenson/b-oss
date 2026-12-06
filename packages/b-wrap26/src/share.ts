// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Shared links: choosing what one shows, and serving it to anyone who has it.

import type { Manifest, RenderedCard } from '@b-oss/b-wrap26-core';

import type { Context } from './context.js';
import { randomId } from './crypto.js';
import {
  deleteShareVideo,
  getShare,
  getShareById,
  getShareVideo,
  getVideo,
  getWrap,
  putShare,
  putShareVideo,
  type ShareRow,
  type VideoRow,
  type WrapRow,
} from './db.js';
import { getJson, videoKey, wrapPrefix } from './files.js';
import { serveVideo } from './range.js';
import { count } from './stats.js';
import { closedPage, sharedPage, unavailablePage } from './share-page.js';

/** What names a card from one wrap to the next. There is one of each kind, but several awards. */
const cardKey = (card: RenderedCard): string =>
  card.kind === 'award' ? `award:${card.title}` : card.kind;

const manifestOf = (ctx: Context, wrap: WrapRow): Promise<Manifest | null> =>
  getJson<Manifest>(ctx.files, `${wrapPrefix(wrap.id)}manifest.json`);

function chosen(share: ShareRow, cards: RenderedCard[]): RenderedCard[] {
  const keys = new Set(JSON.parse(share.cards) as string[]);
  return cards.filter((card) => keys.has(cardKey(card)));
}

/** The video made from this wrap, if there is one. */
export async function videoOf(ctx: Context, wrap: WrapRow): Promise<VideoRow | null> {
  const video = await getVideo(ctx.db, wrap.member);
  return video?.wrap_id === wrap.id ? video : null;
}

/** The video the member's link includes: only ever the one they said it could. */
async function sharedVideo(ctx: Context, wrap: WrapRow): Promise<VideoRow | null> {
  const video = await videoOf(ctx, wrap);
  return video && (await getShareVideo(ctx.db, wrap.member)) === video.id ? video : null;
}

/** The member's link as their pages see it: the chosen cards by their numbers in the wrap. */
export async function shareStatus(
  ctx: Context,
  wrap: WrapRow,
  cards: RenderedCard[],
): Promise<{ id: string; cards: number[]; video: boolean } | null> {
  const share = await getShare(ctx.db, wrap.member);
  if (!share) return null;
  return {
    id: share.id,
    cards: chosen(share, cards).map((card) => cards.indexOf(card) + 1),
    video: (await sharedVideo(ctx, wrap)) !== null,
  };
}

interface Choice {
  /** The wrap the numbers refer to. */
  wrap: string;
  cards: number[];
  /** The video to include, by its id; none when left out. */
  video?: string;
  understood: true;
}

function isChoice(value: unknown): value is Choice {
  const v = value as Partial<Choice> | null;
  return (
    typeof v?.wrap === 'string' &&
    v.understood === true &&
    (v.video === undefined || typeof v.video === 'string') &&
    Array.isArray(v.cards) &&
    v.cards.length > 0 &&
    v.cards.every((n) => Number.isInteger(n))
  );
}

/** Creates the member's link, or changes what it shows; its address stays the same. */
export async function choose(
  ctx: Context,
  member: string,
  body: unknown,
): Promise<'saved' | 'bad-request' | 'wrap-changed'> {
  if (!isChoice(body)) return 'bad-request';
  const wrap = await getWrap(ctx.db, member);
  if (!wrap || wrap.id !== body.wrap) return 'wrap-changed';
  const cards = (await manifestOf(ctx, wrap))?.cards ?? [];
  const picked = body.cards.map((n) => cards[n - 1]);
  if (picked.some((card) => !card)) return 'bad-request';
  // Agreeing to share one video is not agreeing to share whatever has since replaced it.
  if (body.video !== undefined && (await videoOf(ctx, wrap))?.id !== body.video) {
    return 'wrap-changed';
  }
  const keys = picked.flatMap((card) => (card ? [cardKey(card)] : []));
  const existing = await getShare(ctx.db, member);
  const row = {
    member,
    id: existing?.id ?? randomId(),
    cards: JSON.stringify([...new Set(keys)]),
    consented_at: ctx.now(),
  };
  await putShare(ctx.db, row, wrap.id);
  if (body.video === undefined) await deleteShareVideo(ctx.db, member);
  else await putShareVideo(ctx.db, member, body.video);
  // Nothing is written if the wrap was replaced or deleted while this ran.
  if ((await getWrap(ctx.db, member))?.id !== wrap.id) return 'wrap-changed';
  if (!existing) await count(ctx, 'links');
  return 'saved';
}

/** What a link shows just now, or null if it shows nothing. */
async function shown(ctx: Context, id: string) {
  const share = await getShareById(ctx.db, id);
  const wrap = share ? await getWrap(ctx.db, share.member) : null;
  const manifest = wrap ? await manifestOf(ctx, wrap) : null;
  if (!share || !wrap || !manifest) return null;
  const cards = chosen(share, manifest.cards);
  return cards.length ? { wrap, cards, video: await sharedVideo(ctx, wrap) } : null;
}

// Nothing is cached: a link that has been turned off stops at once.
const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};

const POLICY =
  "default-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; " +
  "frame-ancestors 'none'; style-src 'self' 'unsafe-inline'";

const html = (body: string, status = 200): Response =>
  new Response(body, {
    status,
    headers: {
      ...HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': POLICY,
    },
  });

export const closedShare = (): Response => html(closedPage(), 410);

/** Everything under /s/: the page, its list of cards, the card images and the video. No sign-in. */
export async function serveShare(ctx: Context, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const unavailable = (): Response => html(unavailablePage(), 404);
  const route = /^\/s\/([\w-]{1,64})(?:\/(wrap\.json|video|cards\/(\d{1,2})))?$/.exec(url.pathname);
  const found = route?.[1] ? await shown(ctx, route[1]) : null;
  if (!route || !found) return unavailable();
  const [, id = '', part, number] = route;
  const { wrap, cards, video } = found;
  if (!part) {
    // Previews from messaging apps are counted too; they ask with HEAD, which is not.
    if (request.method === 'GET') await count(ctx, 'link-views');
    return html(sharedPage(url.origin, id, wrap.username, cards, video !== null));
  }
  if (part === 'wrap.json') {
    return Response.json(
      { cards: cards.map(({ title, alt, links }) => ({ title, alt, links })) },
      { headers: HEADERS },
    );
  }
  if (part === 'video') {
    const served = video
      ? await serveVideo(ctx.files, videoKey(wrap.id, video.id), request, HEADERS)
      : null;
    return served ?? unavailable();
  }
  const card = cards[Number(number) - 1];
  const image = card ? await ctx.files.get(`${wrapPrefix(wrap.id)}${card.file}`) : null;
  if (!image) return unavailable();
  return new Response(image, { headers: { ...HEADERS, 'Content-Type': 'image/jpeg' } });
}
