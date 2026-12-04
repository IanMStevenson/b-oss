// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The card viewer, used by the owner's View and by a shared page.

import type { RenderedCard } from '@b-oss/b-wrap26-core';

import { bars, deck } from '../src/deck.js';
import { esc } from './html.js';

export type ShownCard = Pick<RenderedCard, 'title' | 'alt' | 'links'>;

function linkAreas(card: ShownCard): string {
  const pc = (v: number): string => `${(v * 100).toFixed(2)}%`;
  return card.links
    .map(
      (l) =>
        `<a class="area" href="${esc(l.href)}" target="_blank" rel="noopener" aria-label="${esc(l.label)}" title="${esc(l.label)}" style="left:${pc(l.x)};top:${pc(l.y)};width:${pc(l.w)};height:${pc(l.h)}"></a>`,
    )
    .join('');
}

/** `under` goes below the card, between the arrows on a narrow screen. */
export function viewer(
  cards: ShownCard[],
  at: number,
  src: (number: number) => string,
  options: { caption?: boolean; under?: string } = {},
): string {
  const card = cards[at];
  if (!card) return '';
  // The tap zones repeat the arrows, so only the arrows are offered to keyboards and readers.
  const tap = (side: string, by: number): string =>
    `<button class="tap tap-${side}" data-act="step" data-arg="${by}" tabindex="-1" aria-hidden="true"></button>`;
  const stage = `${bars(cards.length, at)}<img src="${esc(src(at + 1))}" alt="${esc(card.alt)}">
${tap('back', -1)}${tap('forward', 1)}${linkAreas(card)}`;
  const caption = options.caption
    ? `\n<p class="dim centred">Card ${at + 1} of ${cards.length}: ${esc(card.title)}. Tap right for next, left for back.</p>`
    : '';
  const can = { previous: at > 0, next: at < cards.length - 1 };
  return `${deck(stage, can, options.under)}${caption}`;
}

/** Moves through the cards with taps (data-act="step"), arrow keys and swipes. */
export function onSteps(active: () => boolean, step: (by: number) => void): void {
  // Keys and swipes on a video are its own.
  const onVideo = (target: EventTarget | null): boolean =>
    target instanceof Element && target.tagName === 'VIDEO';
  document.addEventListener('keydown', (event) => {
    if (onVideo(event.target)) return;
    if (active() && event.key === 'ArrowRight') step(1);
    if (active() && event.key === 'ArrowLeft') step(-1);
  });
  let touched: number | null = null;
  document.addEventListener(
    'touchstart',
    (e) => (touched = onVideo(e.target) ? null : (e.touches[0]?.clientX ?? null)),
    { passive: true },
  );
  document.addEventListener('touchend', (e) => {
    const moved = (e.changedTouches[0]?.clientX ?? 0) - (touched ?? 0);
    if (!active() || touched === null || Math.abs(moved) < 50) return;
    e.preventDefault();
    step(moved < 0 ? 1 : -1);
  });
}
