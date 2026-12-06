// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it } from 'vitest';

import { MEASURES, type AdminStats, type Counts } from '../../src/measures.js';
import { adminPage, adminScreen, ceiling, MOST_DAYS, periods } from '../admin-views.js';
import { cardUrl, videoUrl, type Loaded, type WrapStatus } from '../api.js';
import { screenFor } from '../screen.js';

const NOW = Date.parse('2026-12-20T14:30:00Z');
const counts = (over: Partial<Counts> = {}): Counts => ({
  ...(Object.fromEntries(MEASURES.map((m) => [m.key, 0])) as Counts),
  ...over,
});

const stats = (since: string): AdminStats => ({
  since,
  totals: counts({ wraps: 334, 'link-views': 1264 }),
  days: [
    { day: '2026-12-20', counts: counts({ wraps: 4 }) },
    { day: '2026-12-18', counts: counts({ wraps: 21 }) },
  ],
});

describe('which columns a range draws', () => {
  it('draws a day each for 14 and 30 days, and never before the first day counted', () => {
    expect(periods('2026-11-01', '2026-12-20', '14')).toHaveLength(14);
    expect(periods('2026-11-01', '2026-12-20', '30')).toHaveLength(30);
    const young = periods('2026-12-18', '2026-12-20', '14');
    expect(young.map((p) => p.days[0])).toEqual(['2026-12-18', '2026-12-19', '2026-12-20']);
    expect(young.at(-1)?.today).toBe(true);
  });

  it('draws a day each for All until there are too many, then a week each', () => {
    const edge = new Date(NOW - (MOST_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
    expect(periods(edge, '2026-12-20', 'all')).toHaveLength(MOST_DAYS);
    const weeks = periods('2026-10-01', '2026-12-20', 'all');
    expect(weeks.length).toBeLessThan(14);
    expect(weeks[0]?.label).toBe('Week of 28 Sep');
    expect(weeks[0]?.days[0]).toBe('2026-10-01');
    expect(weeks.at(-1)).toMatchObject({ today: true, label: 'Week of 14 Dec' });
    expect(weeks.flatMap((w) => w.days)).toHaveLength(81);
  });

  it('rounds a graph up to a readable top', () => {
    expect([0, 5, 6, 31, 40, 41, 999, 1264].map(ceiling)).toEqual([
      5, 5, 6, 40, 40, 50, 1000, 2000,
    ]);
  });
});

describe('the admin screen', () => {
  it('shows every measure with its total, today and a column for each day', () => {
    const html = adminScreen(stats('2026-12-04'), '14', NOW);
    for (const m of MEASURES) expect(html).toContain(m.label);
    expect(html).toContain('<b>334</b>');
    expect(html).toContain('<b>1,264</b>');
    expect(html).toContain('title="Sun 20 Dec: 4"');
    expect(html).toContain('title="Fri 18 Dec: 21"');
    expect(html).toContain('title="Sat 19 Dec: 0"');
    expect(html.match(/class="slot/g)).toHaveLength(MEASURES.length * 14);
    expect(html).toContain('Today: <b>4</b>');
    expect(html).toContain('No usernames are kept');
  });

  it('marks the chosen range and offers the others', () => {
    const html = adminScreen(stats('2026-12-04'), '30', NOW);
    expect(html).toMatch(/class="go" data-act="range" data-arg="30"/);
    expect(html).toMatch(/class="" data-act="range" data-arg="14"/);
    expect(html).toMatch(/class="" data-act="range" data-arg="all"/);
  });

  it('adds up a week for the long All, and says so', () => {
    const long: AdminStats = { ...stats('2026-10-01'), days: stats('2026-10-01').days };
    const html = adminScreen(long, 'all', NOW);
    expect(html).toContain('title="Week of 14 Dec: 25"');
    expect(html).toContain(' a week</span>');
  });

  it('says nothing about who is allowed, and waits while loading', () => {
    expect(adminPage(undefined, '14', NOW)).toContain('Loading');
    expect(adminPage(null, '14', NOW)).toContain('nothing here');
  });
});

const status = {
  username: 'Owner',
  wrap: null,
  job: null,
  consentPending: false,
} as unknown as WrapStatus;

describe('getting there', () => {
  it('opens at #admin for anyone signed in, with or without a wrap', () => {
    const loaded: Loaded = { kind: 'signed-in', status };
    expect(screenFor(loaded, '#admin', '').name).toBe('admin');
    expect(screenFor({ kind: 'signed-out' }, '#admin', '').name).toBe('welcome');
  });

  it('marks a save and not a look', () => {
    expect(cardUrl('w', 3)).toBe('/api/wrap/cards/3?wrap=w');
    expect(cardUrl('w', 3, 'download')).toBe('/api/wrap/cards/3?wrap=w&use=download');
    expect(videoUrl('v', 'download')).toBe('/api/wrap/video?v=v&use=download');
  });
});
