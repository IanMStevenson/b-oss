// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it } from 'vitest';

import { buildCards, namesOthers } from '../cards.js';
import { addDays } from '../dates.js';
import { buildStats, EmptyYearError } from '../stats.js';
import type { EntryFacts, People } from '../types.js';
import { plainText } from '../words.js';

function entry(date: string, over: Partial<EntryFacts> = {}): EntryFacts {
  return {
    id: date,
    date,
    title: '',
    views: 10,
    stars: 1,
    hearts: 0,
    comments: 0,
    commenters: [],
    description: '',
    camera: {},
    imageUrl: `https://photos.test/${date}.jpg`,
    thumbnailUrl: `https://photos.test/${date}-t.jpg`,
    ...over,
  };
}

const nobody: People = { followers: 0, following: [], lifetime: null };

const run = (from: string, n: number, over: (i: number) => Partial<EntryFacts> = () => ({})) =>
  Array.from({ length: n }, (_, i) => entry(addDays(from, i), over(i)));

const stats = (
  entries: EntryFacts[],
  people: People = nobody,
  today = '2026-12-03',
  blipsAfterYear = 0,
) => buildStats({ username: 'owner', year: 2026, today, entries, people, blipsAfterYear });

describe('buildStats', () => {
  it('refuses a year with no blips', () => {
    expect(() => stats([entry('2025-12-31')])).toThrow(EmptyYearError);
  });

  it('does not count today as missed while it is not over', () => {
    const s = stats(run('2026-01-01', 10), nobody, '2026-01-11');
    expect(s).toMatchObject({ days: 10, longestStreak: 10, partial: true });
  });

  it('breaks the streak at a gap and finishes a past year', () => {
    const s = stats([...run('2026-01-01', 3), ...run('2026-01-05', 5)], nobody, '2027-02-01');
    expect(s).toMatchObject({ days: 365, longestStreak: 5, partial: false });
    expect(s.calendar[0]?.slice(0, 5)).toEqual([true, true, true, false, true]);
  });

  it('scores each figure against the best of the year', () => {
    const s = stats([
      entry('2026-01-01', { views: 100, stars: 0, hearts: 0, comments: 0 }),
      entry('2026-01-02', { views: 50, stars: 10, hearts: 4, comments: 8 }),
    ]);
    expect(s.entries.map((e) => e.score)).toEqual([25, 87.5]);
    expect(s.best.views[0]).toBe('2026-01-01');
    expect(s.best.score[0]).toBe('2026-01-02');
  });

  it('ranks fans and finds who is not followed back', () => {
    const commenters = [...Array<string>(6).fill('Ann'), ...Array<string>(5).fill('Bob'), 'Cat'];
    const s = stats([entry('2026-01-01', { commenters })], {
      followers: 3,
      following: ['ann'],
      lifetime: null,
    });
    expect(s.fans).toEqual([
      ['Ann', 6],
      ['Bob', 5],
      ['Cat', 1],
    ]);
    expect(s.circle?.followed.length).toBe(1);
    expect(s.circle?.unfollowed).toEqual([['Bob', 5, expect.any(Number)]]);
  });

  it('suggests two to follow when all eight top fans are followed, otherwise three', () => {
    // f1 has the most comments, f12 the fewest (but still enough to be suggested).
    const names = Array.from({ length: 12 }, (_, i) => `f${i + 1}`);
    const commenters = names.flatMap((name, i) => Array<string>(20 - i).fill(name));
    const circle = (following: string[]) =>
      stats([entry('2026-01-01', { commenters })], { ...nobody, following }).circle;
    const places = (following: string[]) => circle(following)?.unfollowed.map(([, , p]) => p);

    expect(places(names.slice(0, 8))).toEqual([9, 10]);
    const seven = names.slice(0, 8).filter((name) => name !== 'f2');
    expect(circle(seven)?.followed.map(([, , p]) => p)).toEqual([1, 3, 4, 5, 6, 7, 8]);
    expect(places(seven)).toEqual([2, 9, 10]);
  });

  it('finds the milestone blip passed this year', () => {
    const s = stats(run('2026-01-01', 20), { ...nobody, lifetime: 1005 });
    expect(s.milestone).toEqual({
      kind: 'passed',
      number: 1000,
      entryId: '2026-01-15',
      lifetime: 1005,
    });
  });

  it('counts down to a milestone within sixty blips, and not beyond', () => {
    expect(stats(run('2026-01-01', 20), { ...nobody, lifetime: 986 }).milestone).toEqual({
      kind: 'next',
      number: 1000,
      gap: 14,
      date: '2026-02-03',
      lifetime: 986,
    });
    expect(stats(run('2026-01-01', 20), { ...nobody, lifetime: 900 }).milestone).toBeNull();
  });

  it('keeps a milestone passed during the year after it ends, but drops the countdown', () => {
    const year = run('2026-01-01', 20);
    expect(stats(year, { ...nobody, lifetime: 1008 }, '2027-01-04', 3).milestone).toMatchObject({
      kind: 'passed',
      entryId: '2026-01-15',
      lifetime: 1005,
    });
    expect(stats(year, { ...nobody, lifetime: 989 }, '2027-01-04', 3).milestone).toBeNull();
  });

  it('needs five blips with camera details', () => {
    const camera = { camera: 'Apple iPhone 16', aperture: 'f/1.8', iso: '200' };
    expect(stats(run('2026-01-01', 4, () => ({ camera }))).kit).toBeNull();
    expect(stats(run('2026-01-01', 5, () => ({ camera }))).kit).toMatchObject({
      cameras: [['iPhone 16', 5]],
      aperture: 'f/1.8',
      shutter: null,
      iso: 200,
    });
  });

  it('counts words, leaving out common ones and the username', () => {
    const s = stats([
      entry('2026-01-01', { title: 'Café', description: "owner's café and the dog" }),
    ]);
    expect(s.words?.top).toEqual([
      ['café', 2],
      ['dog', 1],
    ]);
    expect(s.words?.total).toBe(5);
  });
});

describe('plainText', () => {
  it('drops tags and addresses but keeps other brackets', () => {
    expect(plainText('[b]Hi[/b] [url=https://x.test]there[/url] [sic] https://y.test/a')).toBe(
      'Hi   there  [sic]',
    );
  });
});

describe('buildCards', () => {
  const kinds = (s: ReturnType<typeof stats>) => buildCards(s).map((c) => c.kind);

  it('leaves out cards without enough to show', () => {
    expect(kinds(stats([entry('2026-01-01', { stars: 0, views: 0 })]))).toEqual([
      'cover',
      'days',
      'views',
      'teaser',
      'blip-of-the-year',
      'top-blips',
      'blipfoto',
    ]);
  });

  it('gives no separate award to what the blip of the year won', () => {
    const cards = buildCards(
      stats([
        entry('2026-01-01', { views: 100, stars: 1 }),
        entry('2026-01-02', { views: 90, stars: 20, hearts: 9, comments: 7 }),
      ]),
    );
    expect(cards.filter((c) => c.kind === 'award')).toEqual([
      { kind: 'award', metric: 'views', entryId: '2026-01-01' },
    ]);
    expect(cards.find((c) => c.kind === 'blip-of-the-year')).toMatchObject({
      entryId: '2026-01-02',
      alsoWon: ['stars', 'hearts', 'comments'],
    });
  });

  it('fills the cover mosaic however few blips there are', () => {
    const cover = buildCards(stats(run('2026-01-01', 3)))[0];
    expect(cover?.kind === 'cover' && cover.mosaic.length).toBe(144);
  });

  it('marks only the cards that name other members', () => {
    const s = stats(run('2026-01-01', 3, () => ({ commenters: ['a', 'b', 'c'] })));
    expect(
      buildCards(s)
        .filter(namesOthers)
        .map((c) => c.kind),
    ).toEqual(['fans', 'circle']);
  });
});
