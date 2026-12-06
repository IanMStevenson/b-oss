// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The daily counts behind the admin screen (b-oss#1138). They hold no username, so they outlive
// Delete and the closing date.

import type { Context } from './context.js';
import { countOne, dailyCounts } from './db.js';
import { day } from './limits.js';
import { MEASURES, type AdminStats, type Counts, type Measure } from './measures.js';

/** Adds one to today's count. A count that cannot be kept never stops what was being counted. */
export async function count(ctx: Context, measure: Measure): Promise<void> {
  try {
    await countOne(ctx.db, day(ctx.now()), measure);
  } catch {
    console.warn('[b-wrap26] a count was not kept');
  }
}

const none = (): Counts => Object.fromEntries(MEASURES.map((m) => [m.key, 0])) as Counts;

export async function adminStats(ctx: Context): Promise<AdminStats> {
  const totals = none();
  const days = new Map<string, Counts>();
  for (const row of await dailyCounts(ctx.db)) {
    const measure = MEASURES.find((m) => m.key === row.measure)?.key;
    if (!measure) continue;
    totals[measure] += row.count;
    const counts = days.get(row.day) ?? none();
    counts[measure] = row.count;
    days.set(row.day, counts);
  }
  const list = [...days].map(([d, counts]) => ({ day: d, counts }));
  return { since: list.at(-1)?.day ?? day(ctx.now()), totals, days: list };
}
