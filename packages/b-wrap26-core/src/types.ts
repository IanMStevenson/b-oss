// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

/** What a wrap keeps about one blip. */
export interface EntryFacts {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  views: number;
  stars: number;
  hearts: number;
  /** Comments and replies by anyone but the journal's owner. */
  comments: number;
  /** One username per counted comment. */
  commenters: string[];
  /** Plain text: BBCode tags and web addresses removed. */
  description: string;
  camera: CameraFacts;
  imageUrl: string;
  thumbnailUrl: string;
}

export interface CameraFacts {
  camera?: string;
  aperture?: string;
  shutter?: string;
  iso?: string;
}

export interface People {
  followers: number;
  following: string[];
  /** Blips in the journal over all time. */
  lifetime: number | null;
}

export type Metric = 'views' | 'stars' | 'hearts' | 'comments';

export type ScoredEntry = EntryFacts & { score: number };

export type NameCount = [username: string, comments: number];

/** With its place among all commenters, most comments first (from 1). */
export type PlacedName = [username: string, comments: number, place: number];

export type Milestone =
  | { kind: 'passed'; number: number; entryId: string; lifetime: number }
  | { kind: 'next'; number: number; gap: number; date: string; lifetime: number };

export interface Kit {
  withDetails: number;
  cameras: [camera: string, blips: number][];
  aperture: string | null;
  shutter: string | null;
  /** The median. */
  iso: number | null;
  highestIso: { iso: number; entryId: string } | null;
}

export interface Words {
  top: [word: string, times: number][];
  /** Words written in descriptions. */
  total: number;
  longest: { entryId: string; words: number } | null;
}

export interface WrapStats {
  username: string;
  year: number;
  madeOn: string;
  /** True while the year is still running. */
  partial: boolean;
  entries: ScoredEntry[];
  /** Entry ids, best first (up to five). */
  best: Record<Metric | 'score', string[]>;
  totals: Record<Metric, number> & { blips: number };
  /** Days of the year that have passed. */
  days: number;
  longestStreak: number;
  /** Per month, per day: was there a blip? */
  calendar: boolean[][];
  fans: NameCount[];
  fanCount: number;
  followers: number;
  /** `followed`: those of `fans` the owner follows. `unfollowed`: suggestions, from all commenters. */
  circle: { followed: PlacedName[]; unfollowed: PlacedName[] } | null;
  milestone: Milestone | null;
  /** 0 = Monday. Null when too few blips to compare. */
  weekdays: { day: number; blips: number; averageViews: number }[] | null;
  months: { month: number; blips: number; views: number }[];
  kit: Kit | null;
  words: Words | null;
}
