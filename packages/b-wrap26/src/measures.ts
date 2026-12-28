// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// What the admin screen counts (b-oss#1138). Shared by the Worker, which keeps the counts, and the
// admin page, which draws them.

export const MEASURES = [
  { key: 'new-users', label: 'New users' },
  { key: 'wraps', label: 'Wraps made' },
  { key: 'videos', label: 'Videos made' },
  { key: 'card-downloads', label: 'Card downloads' },
  { key: 'video-downloads', label: 'Video downloads' },
  { key: 'shares', label: 'Shares started' },
  { key: 'links', label: 'Links created' },
  { key: 'link-views', label: 'Link views' },
  { key: 'invite-users', label: 'Help promote: people' },
  { key: 'invite-downloads', label: 'Help promote: cards downloaded' },
] as const;

export type Measure = (typeof MEASURES)[number]['key'];
export type Counts = Record<Measure, number>;

export interface AdminStats {
  /** The first day anything was counted, `YYYY-MM-DD`; today if nothing has been. */
  since: string;
  totals: Counts;
  /** Newest first. Days with nothing counted are left out. */
  days: { day: string; counts: Counts }[];
}
