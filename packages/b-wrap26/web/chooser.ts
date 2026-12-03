// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// A grid of small cards with ticks, used to choose what to download or share.

import type { RenderedCard } from '@b-oss/b-wrap26-core';

import { button, esc } from './html.js';
import { row } from './parts.js';

export function chooser(
  cards: RenderedCard[],
  chosen: Set<number>,
  src: (number: number) => string,
): string {
  const picks = cards.map((card, i) => {
    const on = chosen.has(i + 1);
    return `<button class="pick ${on ? 'on' : ''}" data-act="pick" data-arg="${i + 1}" aria-pressed="${on}" aria-label="${esc(card.title)}"><img src="${esc(src(i + 1))}" alt="">${card.namesOthers ? '<em>names others</em>' : ''}</button>`;
  });
  return `${row(button('Select all', 'all'), button('Clear', 'none'))}<div class="grid">${picks.join('')}</div>
<p class="dim">${chosen.size} of ${cards.length} cards chosen.</p>`;
}
