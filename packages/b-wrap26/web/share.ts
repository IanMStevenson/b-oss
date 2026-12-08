// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The viewer on a shared page. The page itself comes from the Worker (src/share-page.ts).

import { makeYourOwn } from '../src/deck.js';
import { onSteps, viewer, type ShownCard } from './viewer.js';

async function start(root: HTMLElement): Promise<void> {
  const id = encodeURIComponent(root.dataset['id'] ?? '');
  const response = await fetch(`/s/${id}/wrap.json`);
  // The first card is already on the page.
  if (!response.ok) return;
  const { cards } = (await response.json()) as { cards: ShownCard[] };
  let at = 0;
  const draw = (): void => {
    root.innerHTML = viewer(
      cards,
      at,
      (n) => `/s/${id}/cards/${n}`,
      at === 0 || at === cards.length - 1 ? makeYourOwn : '',
    );
  };
  const step = (by: number): void => {
    at = Math.max(0, Math.min(cards.length - 1, at + by));
    draw();
  };
  root.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const by = target?.closest<HTMLElement>('[data-act="step"]')?.dataset['arg'];
    if (by) step(Number(by));
  });
  onSteps(() => true, step);
  draw();
}

const root = document.getElementById('viewer');
if (root) {
  // Opens on the card, with the header above the screen.
  history.scrollRestoration = 'manual';
  root.scrollIntoView();
  void start(root);
}
