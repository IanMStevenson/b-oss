// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// A card with its arrows, as markup. The viewer (web/viewer.ts) draws it, and a shared page is
// served with it so that nothing moves when the viewer takes over.

const chevron = (path: string): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;

const arrow = (side: 'previous' | 'next', enabled: boolean): string => {
  const [by, label, path] =
    side === 'previous'
      ? [-1, 'Previous card', 'M15 5l-7 7 7 7']
      : [1, 'Next card', 'M9 5l7 7-7 7'];
  return `<button class="arrow ${side}" data-act="step" data-arg="${by}" aria-label="${label}"${enabled ? '' : ' disabled'}>${chevron(path)}</button>`;
};

/** `under` sits below the card: between the arrows on a narrow screen. */
export function deck(stage: string, can: { previous: boolean; next: boolean }, under = ''): string {
  return `<div class="deck">${arrow('previous', can.previous)}<div class="stage">${stage}</div>${arrow('next', can.next)}<div class="under">${under}</div></div>`;
}

export const bars = (count: number, at: number): string =>
  `<div class="bars">${Array.from({ length: count }, (_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('')}</div>`;

export const makeYourOwn = '<a class="button outline" href="/">Make your own</a>';
