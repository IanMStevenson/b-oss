// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// A real database (node:sqlite, running schema.sql), files in memory, and a Blipfoto that is as
// small as the code needs.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { BlipfotoError, type BlipEntryStub } from '@b-oss/b-api';
import type { Manifest } from '@b-oss/b-wrap26-core';

import type { Api, Context, WorkflowRun } from '../context.js';
import type { DbLike, StatementLike } from '../db.js';
import type { Files } from '../files.js';
import type { Steps } from '../job.js';

type Param = string | number | null;

export function testDb(): DbLike {
  const raw = new DatabaseSync(':memory:');
  const schema = join(dirname(fileURLToPath(import.meta.url)), '..', 'schema.sql');
  raw.exec(readFileSync(schema, 'utf8'));
  return {
    prepare(query) {
      const statement = raw.prepare(query);
      let params: Param[] = [];
      const like: StatementLike = {
        bind(...values) {
          params = values as Param[];
          return like;
        },
        first: <T>() => Promise.resolve((statement.get(...params) as T | undefined) ?? null),
        run: () => Promise.resolve(statement.run(...params)),
        all: <T>() => Promise.resolve({ results: statement.all(...params) as T[] }),
      };
      return like;
    },
  };
}

export function memoryFiles(): Files & { keys: () => string[] } {
  const held = new Map<string, Uint8Array>();
  return {
    keys: () => [...held.keys()].sort(),
    put: (key, body) => {
      held.set(key, typeof body === 'string' ? new TextEncoder().encode(body) : body);
      return Promise.resolve();
    },
    get: (key) => {
      const found = held.get(key);
      return Promise.resolve(found ? found.slice().buffer : null);
    },
    size: (key) => Promise.resolve(held.get(key)?.length ?? null),
    slice: (key, offset, length) => {
      const found = held.get(key);
      return Promise.resolve(found ? found.slice(offset, offset + length).buffer : null);
    },
    deletePrefix: (prefix) => {
      for (const key of held.keys()) if (key.startsWith(prefix)) held.delete(key);
      return Promise.resolve();
    },
  };
}

export interface Blipfoto {
  /** The username each token belongs to. */
  tokens: Map<string, string>;
  /** Username to the dates of their blips. */
  journals: Map<string, string[]>;
  /** Throw these, one per call, from the named method. */
  trouble: { getEntry: Error[]; getJournalEntries: Error[] };
  entryReads: string[];
}

export function blipfoto(): Blipfoto {
  return {
    tokens: new Map(),
    journals: new Map([['Owner', ['2026-01-01', '2026-01-02', '2026-01-03']]]),
    trouble: { getEntry: [], getJournalEntries: [] },
    entryReads: [],
  };
}

const stub = (username: string, date: string): BlipEntryStub =>
  ({
    entry_id_str: `${username}:${date}`,
    date,
    username,
    title: date,
    image_url: 'https://photos.test/i.jpg',
    thumbnail_url: 'https://photos.test/t.jpg',
  }) as BlipEntryStub;

function fakeApi(site: Blipfoto, token: string): Api {
  const me = (): string => {
    const found = site.tokens.get(token);
    if (!found) throw new BlipfotoError(51, 'invalid token');
    return found;
  };
  const fail = (queue: Error[]): void => {
    const next = queue.shift();
    if (next) throw next;
  };
  const people = () => Promise.resolve({ page: { more: 0 as const }, users: [] });
  const api = {
    rateLimitInfo: null,
    exchangeCode: ({ code }: { code: string }) => {
      site.tokens.set(`token-${code}`, code);
      return Promise.resolve({ token: { access_token: `token-${code}` } });
    },
    verifyToken: () => Promise.resolve({ username: me() }),
    revokeToken: () => {
      site.tokens.delete(token);
      return Promise.resolve({ success: 1 });
    },
    getUnreadTotals: () => Promise.resolve({ comments: 4 }),
    getUserProfile: () => {
      me();
      return Promise.resolve({ details: { privacy: 0, entry_total: 3 } });
    },
    getJournalEntries: ({ username }: { username: string }) => {
      me();
      fail(site.trouble.getJournalEntries);
      const dates = site.journals.get(username) ?? [];
      return Promise.resolve({
        page: { more: 0 },
        entries: [...dates].reverse().map((d) => stub(username, d)),
      });
    },
    getEntry: (id: string) => {
      me();
      fail(site.trouble.getEntry);
      site.entryReads.push(id);
      const [username = '', date = ''] = id.split(':');
      if (!site.journals.get(username)?.includes(date)) throw new BlipfotoError(201, 'gone');
      return Promise.resolve({
        entry: stub(username, date),
        details: {
          description: 'words',
          views: { total: 5 },
          stars: { total: 1 },
          favorites: { total: 0 },
        },
      });
    },
    getFollowers: people,
    getFollowing: people,
  };
  return api as unknown as Api;
}

const manifest: Manifest = {
  templateVersion: 1,
  width: 1080,
  height: 1920,
  cards: [
    { file: '01.jpg', kind: 'cover', title: 'Cover', alt: 'a', namesOthers: false, links: [] },
  ],
};

export interface World {
  ctx: Context;
  site: Blipfoto;
  files: ReturnType<typeof memoryFiles>;
  started: WorkflowRun[];
  clock: { now: number };
}

export function world(): World {
  const site = blipfoto();
  const files = memoryFiles();
  const started: World['started'] = [];
  const clock = { now: Date.parse('2026-12-10T12:00:00Z') };
  const ctx: Context = {
    config: {
      clientId: 'app',
      redirectUri: 'https://wrap.test/auth/callback',
      authorizeUrl: 'https://blipfoto.test/oauth/authorize',
      tokenKey: btoa('k'.repeat(32)),
      signingKey: 'signing',
      maxRenders: 1,
      monthlyCap: 100,
      admins: ['admin'],
    },
    db: testDb(),
    files,
    api: (token) => fakeApi(site, token),
    photo: (url) => Promise.resolve(new TextEncoder().encode(url).buffer),
    renderer: () => Promise.resolve({ manifest, images: [btoa('jpeg')] }),
    videoMaker: (images) =>
      Promise.resolve(new TextEncoder().encode(`mp4 of ${images.map(atob).join(', ')}`)),
    startWorkflow: (run) => {
      started.push(run);
      return Promise.resolve();
    },
    now: () => clock.now,
  };
  return { ctx, site, files, started, clock };
}

/** Steps run at once; sleeping moves the clock. */
export function steps(
  w: World,
  onSleep: () => void | Promise<void> = () => {},
  /** Times a step that throws is run again, as the workflow does. */
  retries = 0,
): Steps {
  const names = new Set<string>();
  const unique = (name: string): void => {
    if (names.has(name)) throw new Error(`Step name used twice: ${name}`);
    names.add(name);
  };
  return {
    run: async <T>(name: string, work: () => Promise<T>) => {
      unique(name);
      for (let tries = 0; ; tries++) {
        try {
          const result = await work();
          return JSON.parse(JSON.stringify(result ?? null)) as T;
        } catch (error) {
          if (tries >= retries) throw error;
        }
      }
    },
    sleep: async (name, seconds) => {
      unique(name);
      w.clock.now += seconds * 1000;
      await onSleep();
    },
  };
}
