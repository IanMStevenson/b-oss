// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Invite cards: signing in for them, what is kept, and who may have it.

import { inviteList } from '@b-oss/b-wrap26-core';
import { describe, expect, it } from 'vitest';

import { getInvite, getToken } from '../db.js';
import { adminStats } from '../stats.js';
import { sweep } from '../sweep.js';
import { browser } from './browser.js';
import { world, type World } from './fakes.js';

async function invited(w: World, username = 'Owner') {
  const b = browser(w);
  const away = await b.send('GET', '/auth/login?to=invite');
  const state = new URL(away.headers.get('Location') ?? '').searchParams.get('state');
  const back = await b.send('GET', `/auth/callback?code=${username}&state=${state}`);
  return { b, to: back.headers.get('Location') };
}

describe('invite cards', () => {
  it('reads the list at sign-in, keeps no token and reads no blip', async () => {
    const w = world();
    const { b, to } = await invited(w);
    expect(to).toBe('/#invite');
    expect(await (await b.send('GET', '/api/invite')).json()).toMatchObject({
      count: 3,
      photos: 3,
    });
    expect(await getToken(w.ctx.db, 'owner')).toBeNull();
    expect(w.site.tokens.size).toBe(0);
    expect(w.site.entryReads).toEqual([]);
  });

  it("serves only the signed-in member's own photos, by number", async () => {
    const w = world();
    const { b } = await invited(w);
    const photo = await b.send('GET', '/api/invite/photos/0');
    expect(photo.status).toBe(200);
    expect(await photo.text()).toBe('https://photos.test/t.jpg');
    expect((await b.send('GET', '/api/invite/photos/3')).status).toBe(404);
    expect((await browser(w).send('GET', '/api/invite/photos/0')).status).toBe(401);
    const other = browser(w);
    await other.signIn('Somebody');
    expect((await other.send('GET', '/api/invite/photos/0')).status).toBe(404);
  });

  it('forgets the list on sign out, and after seven days', async () => {
    const w = world();
    const { b } = await invited(w);
    await b.send('DELETE', '/api/session');
    expect(await getInvite(w.ctx.db, 'owner')).toBeNull();

    w.clock.now += 1000;
    await invited(w);
    w.clock.now += 8 * 24 * 60 * 60 * 1000;
    await sweep(w.ctx);
    expect(await getInvite(w.ctx.db, 'owner')).toBeNull();
  });

  it('counts each person once, and every card downloaded', async () => {
    const w = world();
    await invited(w);
    const { b } = await invited(w);
    await b.send('POST', '/api/invite/download');
    await b.send('POST', '/api/invite/download');
    const other = browser(w);
    await other.signIn('Somebody');
    expect((await other.send('POST', '/api/invite/download')).status).toBe(404);
    const { totals } = await adminStats(w.ctx);
    expect(totals['invite-users']).toBe(1);
    expect(totals['invite-downloads']).toBe(2);
  });

  it('spreads a long year across the grid', async () => {
    const entries = Array.from({ length: 300 }, (_, i) => ({
      entry_id_str: String(i),
      date: `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
      thumbnail_url: String(i),
    }));
    const api = {
      getJournalEntries: () => Promise.resolve({ page: { more: 0 }, entries }),
    } as unknown as Parameters<typeof inviteList>[0];
    const list = await inviteList(api, 'Owner', 2026);
    expect(list.count).toBe(300);
    expect(list.photos).toHaveLength(144);
    expect(new Set(list.photos).size).toBe(144);
  });
});
