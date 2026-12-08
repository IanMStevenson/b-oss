// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { mostCommon, sum } from './count.js';
import { addDays, daysBetween, daysInMonth, pad, weekday } from './dates.js';
import { kitStats } from './kit.js';
import type {
  EntryFacts,
  Metric,
  Milestone,
  People,
  PlacedName,
  ScoredEntry,
  WrapStats,
} from './types.js';
import { wordStats } from './words.js';

export const METRICS: readonly Metric[] = ['views', 'stars', 'hearts', 'comments'];

export class EmptyYearError extends Error {
  constructor(username: string, year: number) {
    super(`No blips from ${username} in ${year}`);
    this.name = 'EmptyYearError';
  }
}

/** Popularity: each figure as a share of the year's best, averaged with equal weight (0-100). */
function score(entries: EntryFacts[]): ScoredEntry[] {
  const max = (m: Metric): number => Math.max(1, ...entries.map((e) => e[m]));
  const maxima = Object.fromEntries(METRICS.map((m) => [m, max(m)])) as Record<Metric, number>;
  return entries.map((e) => ({
    ...e,
    score: Math.round((1000 * sum(METRICS.map((m) => e[m] / maxima[m]))) / METRICS.length) / 10,
  }));
}

function ranked(entries: ScoredEntry[], key: Metric | 'score'): string[] {
  return [...entries]
    .sort((a, b) => b[key] - a[key] || b.score - a.score)
    .slice(0, 5)
    .map((e) => e.id);
}

function streaks(year: number, dates: Set<string>, today: string) {
  const first = `${year}-01-01`;
  const end = `${year}-12-31`;
  let last = today < end ? today : end;
  // Today is not over yet, so a missing blip today does not break anything.
  if (last === today && !dates.has(today)) last = addDays(today, -1);
  const days = Math.max(0, daysBetween(first, last) + 1);
  let longest = 0;
  let run = 0;
  for (let i = 0; i < days; i++) {
    run = dates.has(addDays(first, i)) ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  const calendar = Array.from({ length: 12 }, (_, m) =>
    Array.from({ length: daysInMonth(year, m + 1) }, (_, d) =>
      dates.has(`${year}-${pad(m + 1)}-${pad(d + 1)}`),
    ),
  );
  return { days, longestStreak: longest, calendar, partial: last < end };
}

/** A round-numbered blip passed during the year or, while it is still running, one coming within
 * sixty blips. `lifetime` is the journal's count up to the end of the year. */
function milestoneFor(
  entries: ScoredEntry[],
  lifetime: number,
  running: boolean,
): Milestone | null {
  const steps = [100, 250, 500];
  for (let n = 1000; n < lifetime + 2000; n += 1000) steps.push(n);
  const before = lifetime - entries.length;
  const passed = steps.filter((n) => before < n && n <= lifetime).at(-1);
  if (passed !== undefined) {
    const entry = entries[passed - before - 1];
    if (entry) return { kind: 'passed', number: passed, entryId: entry.id, lifetime };
  }
  if (!running) return null;
  const next = steps.find((n) => n > lifetime);
  const latest = entries.at(-1);
  if (next === undefined || !latest || next - lifetime > 60) return null;
  const gap = next - lifetime;
  return { kind: 'next', number: next, gap, date: addDays(latest.date, gap), lifetime };
}

function weekdayAverages(entries: ScoredEntry[]): WrapStats['weekdays'] {
  const views = Array.from({ length: 7 }, (): number[] => []);
  for (const e of entries) views[weekday(e.date)]?.push(e.views);
  if (views.filter((v) => v.length >= 3).length < 5) return null;
  return views.flatMap((v, day) =>
    v.length ? [{ day, blips: v.length, averageViews: Math.round(sum(v) / v.length) }] : [],
  );
}

function monthTotals(entries: ScoredEntry[]): WrapStats['months'] {
  const months = new Map<number, { month: number; blips: number; views: number }>();
  for (const e of entries) {
    const month = Number(e.date.slice(5, 7));
    const total = months.get(month) ?? { month, blips: 0, views: 0 };
    total.blips += 1;
    total.views += e.views;
    months.set(month, total);
  }
  return [...months.values()].sort((a, b) => a.month - b.month);
}

export function buildStats(input: {
  username: string;
  year: number;
  /** YYYY-MM-DD */
  today: string;
  entries: EntryFacts[];
  people: People;
  /** Blips dated after the year (`listYear`'s `after`). */
  blipsAfterYear: number;
}): WrapStats {
  const { username, year, today, people } = input;
  const inYear = input.entries.filter((e) => e.date.startsWith(`${year}-`));
  if (inYear.length === 0) throw new EmptyYearError(username, year);
  const entries = score([...inYear].sort((a, b) => a.date.localeCompare(b.date)));
  const best = Object.fromEntries(
    [...METRICS, 'score' as const].map((key) => [key, ranked(entries, key)]),
  ) as WrapStats['best'];
  const totals = {
    ...(Object.fromEntries(METRICS.map((m) => [m, sum(entries.map((e) => e[m]))])) as Record<
      Metric,
      number
    >),
    blips: entries.length,
  };
  const fans = mostCommon(entries.flatMap((e) => e.commenters));
  const followed = new Set(people.following.map((u) => u.toLowerCase()));
  const follows = ([name]: [string, ...number[]]): boolean => followed.has(name.toLowerCase());
  const topFans = fans.slice(0, 8);
  const placed = fans.map(([name, n], i): PlacedName => [name, n, i + 1]);
  const followedFans = placed.slice(0, topFans.length).filter(follows);
  return {
    username,
    year,
    madeOn: today,
    entries,
    best,
    totals,
    ...streaks(year, new Set(entries.map((e) => e.date)), today),
    fans: topFans,
    fanCount: fans.length,
    followers: people.followers,
    circle: fans.length
      ? {
          followed: followedFans,
          // One fewer suggestion when the list above is full, so that the card holds them all.
          unfollowed: placed
            .filter((f) => !follows(f) && f[1] >= 5)
            .slice(0, followedFans.length === 8 ? 2 : 3),
        }
      : null,
    milestone:
      people.lifetime === null
        ? null
        : milestoneFor(entries, people.lifetime - input.blipsAfterYear, today <= `${year}-12-31`),
    weekdays: weekdayAverages(entries),
    months: monthTotals(entries),
    kit: kitStats(entries),
    words: wordStats(username, entries),
  };
}
