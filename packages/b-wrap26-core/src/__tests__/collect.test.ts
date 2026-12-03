// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { BlipfotoError, NetworkError, type BlipEntryStub } from '@b-oss/b-api';
import { describe, expect, it, vi } from 'vitest';

import { listYear, readEntries, readEntry, readPeople, type WrapApi } from '../collect.js';

const stub = (date: string): BlipEntryStub =>
  ({
    entry_id_str: date,
    date,
    title: 'T',
    image_url: 'https://photos.test/l.jpg',
    thumbnail_url: 'https://photos.test/t.jpg',
  }) as BlipEntryStub;

const found = {
  entry: stub('2026-01-01'),
  details: {
    description: '[i]Hello[/i]',
    views: { total: 5 },
    stars: { total: 2, starred: 0 },
    favorites: { total: 1, favorited: 0 },
  },
  comments: {
    total: 2,
    list: [
      {
        commenter: { username: 'Ann' },
        replies: [{ commenter: { username: 'Owner' }, replies: null }],
      },
    ],
  },
};

function api(over: Partial<Record<keyof WrapApi, unknown>> = {}): WrapApi {
  return { rateLimitInfo: null, ...over } as WrapApi;
}

const stubs = ['01', '02', '03', '04', '05'].map((d) => stub(`2026-01-${d}`));

describe('listYear', () => {
  it('stops at the first page reaching the year before', async () => {
    const pages = [['2027-01-01', '2026-12-31'], ['2026-01-01', '2025-12-31'], ['2025-01-01']];
    const getJournalEntries = vi.fn(({ pageIndex }: { pageIndex: number }) =>
      Promise.resolve({ page: { more: 1 }, entries: (pages[pageIndex] ?? []).map(stub) }),
    );
    const list = await listYear(api({ getJournalEntries }), 'owner', 2026);
    expect(list.blips.map((e) => e.date)).toEqual(['2026-01-01', '2026-12-31']);
    expect(list.after).toBe(1);
    expect(getJournalEntries).toHaveBeenCalledTimes(2);
  });
});

describe('readEntry', () => {
  it('counts replies and leaves out the owner', async () => {
    const getEntry = () => Promise.resolve(found);
    const read = await readEntry(api({ getEntry }), 'owner', stub('2026-01-01'));
    expect(read).toMatchObject({ comments: 1, commenters: ['Ann'], description: 'Hello' });
  });

  it('treats a withdrawn blip as gone', async () => {
    const getEntry = () => Promise.reject(new BlipfotoError(202, 'unavailable'));
    expect(await readEntry(api({ getEntry }), 'owner', stub('2026-01-01'))).toBeNull();
  });
});

describe('readEntries', () => {
  it('keeps what it read when rate limited, and leaves the rest', async () => {
    const getEntry = vi.fn((id: string) =>
      id === '2026-01-02' ? Promise.reject(new BlipfotoError(11, 'limit')) : Promise.resolve(found),
    );
    const info = { limit: 450, remaining: -1, resetInSeconds: 120 };
    const result = await readEntries(api({ getEntry, rateLimitInfo: info }), 'owner', stubs, {
      concurrency: 2,
    });
    expect(result.entries.map((e) => e.id)).toEqual(['2026-01-01']);
    expect(result.remaining.map((s) => s.date)).toEqual(stubs.slice(1).map((s) => s.date));
    expect(result.stopped).toEqual({ reason: 'rate-limited', retryAfterSeconds: 120 });
  });

  it('pauses before running out of allowance, and carries on when asked again', async () => {
    // As with the real client, the figure only changes when a request is made.
    const client = { rateLimitInfo: { limit: 450, remaining: 1, resetInSeconds: 60 } };
    const getEntry = vi.fn(() => Promise.resolve(found));
    const wrapApi = Object.assign(client, { getEntry }) as unknown as WrapApi;
    const first = await readEntries(wrapApi, 'owner', stubs, { concurrency: 2 });
    expect(first.stopped?.reason).toBe('rate-limited');
    expect(first.entries).toHaveLength(2);
    const second = await readEntries(wrapApi, 'owner', first.remaining, { concurrency: 2 });
    expect(second.entries).toHaveLength(3);
    expect(second.remaining).toHaveLength(0);
  });

  it('reports a failure without losing the others', async () => {
    const getEntry = (id: string) =>
      id === '2026-01-01' ? Promise.reject(new NetworkError('down')) : Promise.resolve(found);
    const result = await readEntries(api({ getEntry }), 'owner', stubs, { concurrency: 3 });
    expect(result.entries).toHaveLength(2);
    expect(result.remaining).toHaveLength(3);
    expect(result.stopped?.reason).toBe('failed');
  });
});

describe('readPeople', () => {
  it('follows `more`, not the page count', async () => {
    const page = (names: string[], more: 0 | 1) => ({
      page: { more },
      users: names.map((username) => ({ username })),
    });
    const getFollowers = ({ pageIndex }: { pageIndex: number }) =>
      Promise.resolve(pageIndex === 0 ? page(['a'], 1) : page(['b'], 0));
    const getFollowing = () => Promise.resolve(page(['c'], 0));
    const getUserProfile = () => Promise.resolve({ details: { entry_total: 7 } });
    expect(await readPeople(api({ getFollowers, getFollowing, getUserProfile }), 'owner')).toEqual({
      followers: 2,
      following: ['c'],
      lifetime: 7,
    });
  });
});
