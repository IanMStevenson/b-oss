// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// How long a sign-in lasts, and what is recorded about it.

import { describe, expect, it } from 'vitest';

import { accountKey } from '../context.js';
import { seal } from '../crypto.js';
import { sessionsFrom, setSessionsFrom, type DbLike } from '../db.js';
import { makeWrap } from '../job.js';
import { sweep } from '../sweep.js';
import { browser } from './browser.js';
import { steps, world, type World } from './fakes.js';

const COOKIE = '__Host-bw_session';

async function made(w: World) {
  const b = browser(w);
  await b.signIn('Owner');
  await b.send('POST', '/api/wrap');
  const run = w.started.at(-1);
  if (!run) throw new Error('nothing started');
  await makeWrap(w.ctx, steps(w), run);
  return b;
}

const rows = async (db: DbLike, table: string) =>
  (await db.prepare(`SELECT * FROM ${table}`).all<Record<string, unknown>>()).results;

const accounts = async (db: DbLike) => (await rows(db, 'accounts')).map((r) => r.member).sort();

describe('signing out', () => {
  it('ends the session on every device, and any copy of its cookie', async () => {
    const w = world();
    const laptop = await made(w);
    const phone = browser(w);
    await phone.signIn('Owner');
    const copy = browser(w);
    copy.jar.set(COOKIE, laptop.jar.get(COOKIE) ?? '');
    expect((await copy.send('GET', '/api/wrap')).status).toBe(200);

    expect((await laptop.send('DELETE', '/api/session')).status).toBe(200);
    expect(laptop.jar.has(COOKIE)).toBe(false);
    expect((await copy.send('GET', '/api/wrap')).status).toBe(401);
    expect((await phone.send('GET', '/api/wrap')).status).toBe(401);

    w.clock.now += 1000;
    await phone.signIn('Owner');
    expect((await phone.status()).wrap).not.toBeNull();
    expect((await copy.send('GET', '/api/wrap')).status).toBe(401);
  });

  it('succeeds on a device already signed out from another, ending nothing newer', async () => {
    const w = world();
    const laptop = await made(w);
    const phone = browser(w);
    await phone.signIn('Owner');
    await laptop.send('DELETE', '/api/session');
    w.clock.now += 1000;
    const tablet = browser(w);
    await tablet.signIn('Owner');

    w.clock.now += 1000;
    expect((await phone.send('DELETE', '/api/session')).status).toBe(200);
    expect(phone.jar.has(COOKIE)).toBe(false);
    expect((await tablet.send('GET', '/api/wrap')).status).toBe(200);
  });

  it('cannot be asked for by another site', async () => {
    const w = world();
    const b = await made(w);
    const elsewhere = await b.send('DELETE', '/api/session', { Origin: 'https://evil.test' });
    expect(elsewhere.status).toBe(403);
    expect((await b.send('GET', '/api/wrap')).status).toBe(200);
  });

  it('is never undone by an earlier time arriving late', async () => {
    const w = world();
    await setSessionsFrom(w.ctx.db, 'h:one', 200);
    await setSessionsFrom(w.ctx.db, 'h:one', 100);
    expect(await sessionsFrom(w.ctx.db, 'h:one')).toBe(200);
  });
});

describe('the record of ended sessions', () => {
  it('holds no username, and Delete leaves no username behind anywhere', async () => {
    const w = world();
    const b = await made(w);
    expect(await accounts(w.ctx.db)).toEqual([await accountKey(w.ctx, 'owner')]);
    const before = await rows(w.ctx.db, 'accounts');

    w.clock.now += 1000;
    expect((await b.send('DELETE', '/api/wrap')).status).toBe(200);
    // Delete writes nothing new about the member, and does not revive older sessions.
    expect(await rows(w.ctx.db, 'accounts')).toEqual(before);

    const tables = await w.ctx.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all<{ name: string }>();
    for (const { name } of tables.results) {
      expect(JSON.stringify(await rows(w.ctx.db, name)).toLowerCase()).not.toContain('owner');
    }
  });

  it('drops rows once kept by username, and the cookies that relied on them', async () => {
    const w = world();
    await made(w);
    await setSessionsFrom(w.ctx.db, 'owner', 1);
    await setSessionsFrom(w.ctx.db, 'gone', 1);

    // A cookie sealed as they were while accounts were kept by username.
    const old = browser(w);
    const session = { member: 'owner', username: 'Owner', protected: false, issued: w.clock.now };
    old.jar.set(COOKIE, await seal(w.ctx.config.signingKey, 'session', session));
    expect((await old.send('GET', '/api/wrap')).status).toBe(401);

    await sweep(w.ctx);
    expect(await accounts(w.ctx.db)).toEqual([await accountKey(w.ctx, 'owner')]);
  });
});
