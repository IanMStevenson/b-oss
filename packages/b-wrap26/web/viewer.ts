// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The card viewer, used by the owner's View and by a shared page.

import type { RenderedCard } from '@b-oss/b-wrap26-core';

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

export function viewer(cards: ShownCard[], at: number, src: (number: number) => string): string {
  const card = cards[at];
  if (!card) return '';
  const bars = cards.map((_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('');
  return `<div class="stage"><div class="bars">${bars}</div><img src="${esc(src(at + 1))}" alt="${esc(card.alt)}">
<button class="tap previous" data-act="step" data-arg="-1" aria-label="Previous card"></button><button class="tap next" data-act="step" data-arg="1" aria-label="Next card"></button>${linkAreas(card)}</div>
<p class="dim centred">Card ${at + 1} of ${cards.length}: ${esc(card.title)}. Tap right for next, left for back.</p>`;
}

/** Moves through the cards with taps (data-act="step"), arrow keys and swipes. */
export function onSteps(active: () => boolean, step: (by: number) => void): void {
  document.addEventListener('keydown', (event) => {
    if (active() && event.key === 'ArrowRight') step(1);
    if (active() && event.key === 'ArrowLeft') step(-1);
  });
  let touched: number | null = null;
  document.addEventListener('touchstart', (e) => (touched = e.touches[0]?.clientX ?? null), {
    passive: true,
  });
  document.addEventListener('touchend', (e) => {
    const moved = (e.changedTouches[0]?.clientX ?? 0) - (touched ?? 0);
    if (!active() || touched === null || Math.abs(moved) < 50) return;
    e.preventDefault();
    step(moved < 0 ? 1 : -1);
  });
}
