// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The admin screen: anonymous counts, all time and over time (b-oss#1138). Pure, like the other
// views.

import { MEASURES, type AdminStats } from '../src/measures.js';
import { button, esc } from './html.js';
import { row, titled, type AdminRange } from './parts.js';

const DAY = 86_400_000;
/** "All" draws a column for a day until there are more days than this, then one for a week. */
export const MOST_DAYS = 45;
const RANGES: { range: AdminRange; label: string }[] = [
  { range: '14', label: '14 days' },
  { range: '30', label: '30 days' },
  { range: 'all', label: 'All' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const number = (n: number): string => n.toLocaleString('en-GB');

const short = (day: string): string =>
  `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

/** `2026-12-04` as "Fri 4 Dec". */
const dayName = (day: string): string =>
  `${new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${short(day)}`;

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Every day from `from` to `to`, so that a quiet day is a gap and not a missing column. */
function span(from: string, to: string): string[] {
  const days: string[] = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += DAY) days.push(isoDay(at));
  return days;
}

/** The Monday on or before a day. */
function monday(day: string): string {
  const at = Date.parse(day);
  return isoDay(at - ((new Date(at).getUTCDay() + 6) % 7) * DAY);
}

/** One column: the days it adds up, and what hovering over it says it is. */
export interface Period {
  days: string[];
  label: string;
  today: boolean;
}

/** The columns to draw: a day each, or a week each for a long "All". Never before the first day
 * counted. */
export function periods(since: string, today: string, range: AdminRange): Period[] {
  const first =
    range === 'all'
      ? since
      : isoDay(Math.max(Date.parse(since), Date.parse(today) - (Number(range) - 1) * DAY));
  const days = span(first, today);
  if (range !== 'all' || days.length <= MOST_DAYS) {
    return days.map((d) => ({ days: [d], label: dayName(d), today: d === today }));
  }
  const weeks = new Map<string, string[]>();
  for (const d of days) weeks.set(monday(d), [...(weeks.get(monday(d)) ?? []), d]);
  return [...weeks].map(([start, inWeek]) => ({
    days: inWeek,
    label: `Week of ${short(start)}`,
    today: inWeek.includes(today),
  }));
}

/** The top of a graph's scale: its biggest column, rounded up to something readable. */
export function ceiling(most: number): number {
  if (most <= 5) return 5;
  const unit = 10 ** Math.floor(Math.log10(most));
  return Math.ceil(most / unit) * unit;
}

function graph(
  m: (typeof MEASURES)[number],
  stats: AdminStats,
  columns: Period[],
  todaysCount: number,
): string {
  const by = new Map(stats.days.map((d) => [d.day, d.counts[m.key]]));
  const values = columns.map((c) => c.days.reduce((sum, d) => sum + (by.get(d) ?? 0), 0));
  const most = Math.max(0, ...values);
  const top = ceiling(most);
  const bars = columns
    .map((c, i) => {
      const n = values[i] ?? 0;
      const h = n ? Math.max(2, (n / top) * 100) : 0;
      return `<div class="slot${c.today ? ' today' : ''}" title="${esc(c.label)}: ${number(n)}"><div class="col" style="height:${h.toFixed(1)}%"></div></div>`;
    })
    .join('');
  const weekly = columns.some((c) => c.label.startsWith('Week'));
  return `<section class="graph" aria-label="${esc(m.label)}">
<div class="graph-head"><span>${esc(m.label)}</span><b>${number(stats.totals[m.key])}</b></div>
<div class="plot"><span class="scale">${number(top)}${weekly ? ' a week' : ''}</span><div class="daybars" role="img" aria-label="${esc(m.label)}, from ${esc(columns[0]?.label ?? '')} to today. Most in ${weekly ? 'a week' : 'a day'}: ${number(most)}.">${bars}</div></div>
<div class="graph-foot"><span>${esc(columns[0]?.label.replace(/^Week of /, '') ?? '')}</span><span>Today: <b>${number(todaysCount)}</b></span></div>
</section>`;
}

export function adminScreen(stats: AdminStats, range: AdminRange, now: number): string {
  const today = isoDay(now);
  const columns = periods(stats.since, today, range);
  const todays = stats.days.find((d) => d.day === today)?.counts;
  const time = new Date(now).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });
  const choose = row(
    ...RANGES.map((r) =>
      button(r.label, 'range', { arg: r.range, style: r.range === range ? 'go' : undefined }),
    ),
  );
  return `${titled('Admin')}
<p class="dim centred">Counted since ${esc(dayName(stats.since))}. Days run midnight to midnight UTC. Read at ${time} UTC. No usernames are kept in these counts.</p>
${choose}
<p class="dim centred">The big number on each graph is the total for all time.</p>
<div class="graphs">${MEASURES.map((m) => graph(m, stats, columns, todays?.[m.key] ?? 0)).join('')}</div>
<p class="dim">A card download counts once per save or zip, not per card in it. Shares count when Share is tapped, for cards or a video, whether or not it was then sent. Link views are visits to the link's page, previews from messaging apps included. Help promote counts each person once, on the first day they sign in for it, and each card downloaded. Each graph has its own scale. After ${MOST_DAYS} days, All shows a column for each week.</p>`;
}

/** What the screen shows before its counts have arrived, and to anyone not allowed them. */
export function adminPage(
  stats: AdminStats | null | undefined,
  range: AdminRange,
  now: number,
): string {
  if (stats === undefined) return `${titled('Admin')}<p class="centred dim">Loading…</p>`;
  if (stats === null) return `${titled('Admin')}<p class="centred">There is nothing here.</p>`;
  return adminScreen(stats, range, now);
}
