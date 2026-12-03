// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Reading one member's year with their own token, in pieces a caller can store and resume: a year
// is a few hundred requests against a per-token allowance of a few hundred per 15 minutes.

import {
  BlipfotoError,
  type BlipComment,
  type BlipEntryStub,
  type BlipfotoClient,
  type UsersResponse,
} from '@b-oss/b-api';

import type { EntryFacts, People } from './types.js';
import { plainText } from './words.js';

export type WrapApi = Pick<
  BlipfotoClient,
  | 'getJournalEntries'
  | 'getEntry'
  | 'getFollowers'
  | 'getFollowing'
  | 'getUserProfile'
  | 'rateLimitInfo'
>;

const PAGE_SIZE = 100;

/** The year's blips, from a journal listed newest first. */
export async function listYear(
  api: WrapApi,
  username: string,
  year: number,
): Promise<BlipEntryStub[]> {
  const found = new Map<string, BlipEntryStub>();
  for (let pageIndex = 0; ; pageIndex++) {
    const { entries, page } = await api.getJournalEntries({
      username,
      pageIndex,
      pageSize: PAGE_SIZE,
    });
    for (const e of entries) if (e.date.startsWith(`${year}-`)) found.set(e.entry_id_str, e);
    const oldest = entries.at(-1);
    if (!page.more || !oldest || oldest.date < `${year}-01-01`) break;
  }
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function commenterNames(comments: BlipComment[]): string[] {
  return comments.flatMap((c) => [c.commenter.username, ...commenterNames(c.replies ?? [])]);
}

/** One blip. Null when it can no longer be read (deleted or withdrawn since it was listed).
 * Reading its comments clears the member's unread comment notifications for it. */
export async function readEntry(
  api: WrapApi,
  username: string,
  stub: BlipEntryStub,
): Promise<EntryFacts | null> {
  try {
    const found = await api.getEntry(stub.entry_id_str, {
      returnDetails: true,
      returnMetadata: true,
      returnComments: true,
      includeReplies: true,
      returnImageUrls: true,
    });
    const { details, metadata } = found;
    if (!details) return null;
    const own = username.toLowerCase();
    const commenters = commenterNames(found.comments?.list ?? []).filter(
      (name) => name.toLowerCase() !== own,
    );
    const camera =
      metadata?.camera || [metadata?.Make, metadata?.Model].filter(Boolean).join(' ') || undefined;
    return {
      id: stub.entry_id_str,
      date: stub.date,
      title: stub.title ?? '',
      views: details.views.total,
      stars: details.stars.total,
      hearts: details.favorites.total,
      comments: commenters.length,
      commenters,
      description: plainText(details.description ?? ''),
      camera: {
        camera,
        aperture: metadata?.FNumber ?? undefined,
        shutter: metadata?.ExposureTime ?? undefined,
        iso: metadata?.ISO ? String(metadata.ISO) : undefined,
      },
      imageUrl: found.image_urls?.stdres ?? stub.image_url,
      thumbnailUrl: stub.thumbnail_url,
    };
  } catch (err) {
    if (err instanceof BlipfotoError && (err.code === 201 || err.code === 202)) return null;
    throw err;
  }
}

export type Stop =
  { reason: 'rate-limited'; retryAfterSeconds: number } | { reason: 'failed'; error: unknown };

export interface ReadResult {
  entries: EntryFacts[];
  /** Ids that turned out to be unreadable: not to be asked for again. */
  gone: string[];
  /** Still to be read. */
  remaining: BlipEntryStub[];
  /** Why reading stopped early; null when nothing remains. */
  stopped: Stop | null;
}

const WINDOW_SECONDS = 15 * 60;

function retryAfter(api: WrapApi): number {
  const reset = api.rateLimitInfo?.resetInSeconds;
  return reset !== undefined && reset > 0 ? reset : WINDOW_SECONDS;
}

/** Reads blips a few at a time until they run out, the allowance does, or something fails.
 * Never throws: whatever was read is returned, so it is not read again. */
export async function readEntries(
  api: WrapApi,
  username: string,
  stubs: BlipEntryStub[],
  options: { concurrency?: number; onProgress?: (read: number) => void } = {},
): Promise<ReadResult> {
  const concurrency = options.concurrency ?? 4;
  const entries: EntryFacts[] = [];
  const gone: string[] = [];
  let remaining = [...stubs];
  let stopped: Stop | null = null;
  while (remaining.length > 0 && !stopped) {
    const left = api.rateLimitInfo?.remaining;
    // -1 means unlimited. Stop short of the limit rather than run into it.
    if (left !== undefined && left >= 0 && left < Math.min(concurrency, remaining.length)) {
      stopped = { reason: 'rate-limited', retryAfterSeconds: retryAfter(api) };
      break;
    }
    const batch = remaining.slice(0, concurrency);
    const results = await Promise.allSettled(batch.map((s) => readEntry(api, username, s)));
    const unread: BlipEntryStub[] = [];
    results.forEach((result, i) => {
      const stub = batch[i];
      if (result.status === 'fulfilled') {
        if (result.value) entries.push(result.value);
        else gone.push(stub.entry_id_str);
        return;
      }
      unread.push(stub);
      const error: unknown = result.reason;
      if (error instanceof BlipfotoError && error.isRateLimited) {
        stopped ??= { reason: 'rate-limited', retryAfterSeconds: retryAfter(api) };
      } else {
        stopped = { reason: 'failed', error };
      }
    });
    remaining = [...unread, ...remaining.slice(batch.length)];
    options.onProgress?.(entries.length);
  }
  return { entries, gone, remaining, stopped };
}

async function allUsers(read: (pageIndex: number) => Promise<UsersResponse>): Promise<string[]> {
  const names = new Set<string>();
  for (let pageIndex = 0; ; pageIndex++) {
    const { users, page } = await read(pageIndex);
    for (const user of users) names.add(user.username);
    // A page can hold fewer than asked for and still not be the last: only `more` says.
    if (!page.more || users.length === 0) return [...names];
  }
}

export async function readPeople(api: WrapApi, username: string): Promise<People> {
  const followers = await allUsers((pageIndex) =>
    api.getFollowers({ username, pageIndex, pageSize: PAGE_SIZE }),
  );
  const following = await allUsers((pageIndex) =>
    api.getFollowing({ username, pageIndex, pageSize: PAGE_SIZE }),
  );
  const profile = await api.getUserProfile({ username, returnDetails: true });
  return {
    followers: followers.length,
    following,
    lifetime: profile.details?.entry_total ?? null,
  };
}
