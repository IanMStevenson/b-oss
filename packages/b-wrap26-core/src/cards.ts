// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Which cards a wrap has, in order, and what each is about. The renderer only draws: every rule
// about whether a card appears lives here. The table in docs/b-wrap26/SCREENS.md describes them.

import { METRICS } from './stats.js';
import type { Metric, ScoredEntry, WrapStats } from './types.js';

export type Card =
  | { kind: 'cover'; mosaic: { entryId: string; thumbnailUrl: string }[] }
  | { kind: 'days' }
  | { kind: 'views' }
  | { kind: 'milestone' }
  | { kind: 'award'; metric: Metric; entryId: string }
  | { kind: 'hidden-gem'; entryId: string; viewsPerStar: number; timesUsual: number }
  | { kind: 'kit' }
  | { kind: 'weekday' }
  | { kind: 'fans' }
  | { kind: 'circle' }
  | { kind: 'month'; month: number }
  | { kind: 'words' }
  | { kind: 'teaser'; entryId: string }
  | { kind: 'blip-of-the-year'; entryId: string; alsoWon: Metric[] }
  | { kind: 'top-blips'; blips: { entryId: string; won: Metric[] }[] }
  | { kind: 'blipfoto' };

export type CardKind = Card['kind'];

/** Cards that name other members: left out of anything shared unless the owner ticks them. */
export const namesOthers = (card: Card): boolean => card.kind === 'fans' || card.kind === 'circle';

const MOSAIC = 144;

function mosaic(entries: ScoredEntry[]): { entryId: string; thumbnailUrl: string }[] {
  const step = entries.length > 99 ? Math.ceil(entries.length / 99) : 1;
  const picked = entries
    .filter((_, i) => i % step === 0)
    .map((e) => ({ entryId: e.id, thumbnailUrl: e.thumbnailUrl }));
  return Array.from({ length: MOSAIC }, (_, i) => picked[i % picked.length]).filter(
    (tile) => tile !== undefined,
  );
}

/** The most stars for its views, among blips no other card already features. */
function hiddenGem(stats: WrapStats): Card | null {
  const featured = new Set(
    [...METRICS, 'score' as const].map((key) => stats.best[key][0]).concat(runnersUp(stats)),
  );
  const rate = (e: ScoredEntry): number => e.stars / e.views;
  const gem = stats.entries
    .filter((e) => !featured.has(e.id) && e.stars >= 5 && e.views > 0 && e.imageUrl)
    .reduce<ScoredEntry | null>((top, e) => (!top || rate(e) > rate(top) ? e : top), null);
  if (!gem) return null;
  return {
    kind: 'hidden-gem',
    entryId: gem.id,
    viewsPerStar: Math.max(2, Math.round(gem.views / gem.stars)),
    timesUsual: Math.round((rate(gem) / (stats.totals.stars / stats.totals.views)) * 10) / 10,
  };
}

/** Up to two further blips featured beside the blip of the year. */
function runnersUp(stats: WrapStats): string[] {
  const winners = METRICS.map((m) => stats.best[m][0]).concat(stats.best.score.slice(1));
  const top = stats.best.score[0];
  return [...new Set(winners)].filter((id): id is string => Boolean(id) && id !== top).slice(0, 2);
}

export function buildCards(stats: WrapStats): Card[] {
  const byId = new Map(stats.entries.map((e) => [e.id, e]));
  const value = (id: string | undefined, m: Metric): number => byId.get(id ?? '')?.[m] ?? 0;
  const topId = stats.best.score[0] ?? '';
  const alsoWon = METRICS.filter((m) => stats.best[m][0] === topId && value(topId, m) > 0);
  const awards = METRICS.flatMap((metric): Card[] => {
    const entryId = stats.best[metric][0];
    return entryId && !alsoWon.includes(metric) && value(entryId, metric) > 0
      ? [{ kind: 'award', metric, entryId }]
      : [];
  });
  const topBlips: { entryId: string; won: Metric[] }[] = [];
  for (const metric of ['views', 'stars', 'hearts'] as const) {
    const entryId = stats.best[metric][0];
    if (!entryId || value(entryId, metric) === 0) continue;
    const existing = topBlips.find((b) => b.entryId === entryId);
    if (existing) existing.won.push(metric);
    else topBlips.push({ entryId, won: [metric] });
  }
  const busiest = stats.months.reduce((a, m) => (m.views > a.views ? m : a));
  const gem = hiddenGem(stats);
  const cards: (Card | false | null)[] = [
    { kind: 'cover', mosaic: mosaic(stats.entries) },
    { kind: 'days' },
    { kind: 'views' },
    stats.milestone !== null && { kind: 'milestone' },
    ...awards,
    gem,
    stats.kit !== null && { kind: 'kit' },
    stats.weekdays !== null && { kind: 'weekday' },
    stats.fans.length > 0 && { kind: 'fans' },
    stats.circle !== null && stats.fans.length >= 3 && { kind: 'circle' },
    stats.months.length > 1 && { kind: 'month', month: busiest.month },
    stats.words !== null && stats.words.top.length >= 5 && { kind: 'words' },
    { kind: 'teaser', entryId: topId },
    { kind: 'blip-of-the-year', entryId: topId, alsoWon },
    { kind: 'top-blips', blips: topBlips },
    { kind: 'blipfoto' },
  ];
  return cards.filter((c): c is Card => Boolean(c));
}
