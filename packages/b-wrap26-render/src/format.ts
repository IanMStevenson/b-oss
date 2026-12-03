// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Everything a member typed (names, titles, words) goes through this on its way into a card. */
export const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);

export const num = (n: number): string => n.toLocaleString('en-GB');

/** "1 view", "2 views". */
export const count = (n: number, plural: string): string =>
  `${num(n)} ${n === 1 ? plural.replace(/s$/, '') : plural}`;

/** "a", "a and b", "a, b and c". */
export const list = (items: string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

const formatDate = (date: string, options: Intl.DateTimeFormatOptions): string =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

/** "Saturday, 14 March" */
export const longDay = (date: string): string => {
  const weekday = formatDate(date, { weekday: 'long' });
  return `${weekday} ${formatDate(date, { day: 'numeric', month: 'long' })}`.replace(' ', ', ');
};

export const monthName = (month: number): string =>
  formatDate(`2000-${String(month).padStart(2, '0')}-01`, { month: 'long' });

/** Width of a card's text column in CSS pixels, and of an average headline character in ems. */
const COLUMN = 380;
const CHARACTER = 0.5;

/** A style attribute that shrinks headline text until its longest word fits the card; empty when
 * the normal size will do. Names and words can be far longer than anything designed around. */
export function fit(text: string, size: number, least = 0): string {
  const longest = Math.max(...text.split(/\s+/).map((word) => word.length));
  // Below `least` a long word is better broken than made unreadably small.
  const fitted = Math.max(least, Math.floor(COLUMN / (Math.max(1, longest) * CHARACTER)));
  return fitted < size ? ` style="font-size:${fitted}px"` : '';
}
