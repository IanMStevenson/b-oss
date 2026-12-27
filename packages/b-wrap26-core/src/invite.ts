// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// What the invite cards are made from: how many blips the year has and a spread of their
// thumbnails. Only the journal list is read, so nothing is marked as read.

import { listYear, type WrapApi } from './collect.js';

/** The most thumbnails a card's grid shows. */
export const INVITE_PHOTOS = 144;

export interface InviteList {
  count: number;
  /** Thumbnail addresses, oldest first, spread evenly across the year. */
  photos: string[];
}

export async function inviteList(
  api: Pick<WrapApi, 'getJournalEntries'>,
  username: string,
  year: number,
): Promise<InviteList> {
  const { blips } = await listYear(api, username, year);
  const all = blips.map((b) => b.thumbnail_url).filter((url): url is string => Boolean(url));
  const photos =
    all.length <= INVITE_PHOTOS
      ? all
      : Array.from(
          { length: INVITE_PHOTOS },
          (_, i) => all[Math.floor((i * all.length) / INVITE_PHOTOS)],
        );
  return { count: blips.length, photos };
}
