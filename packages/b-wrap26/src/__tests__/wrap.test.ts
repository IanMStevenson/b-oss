// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { BlipfotoError, NetworkError } from '@b-oss/b-api';
import { describe, expect, it } from 'vitest';

import { storeToken } from '../context.js';
import { getJob, getToken, getWrap } from '../db.js';
import { makeWrap } from '../job.js';
import { RendererError } from '../renderer.js';
import { handle } from '../routes.js';
import { sweep } from '../sweep.js';
import { steps, world, type World } from './fakes.js';

const ORIGIN = 'https://wrap.test';

/** A browser: keeps cookies between requests. */
function browser(w: World) {
  const jar = new Map<string, string>();
  const send = async (method: string, path: string, headers: Record<string, string> = {}) => {
    const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const response = await handle(
      w.ctx,
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: { Cookie: cookie, Origin: ORIGIN, ...headers },
      }),
    );
    for (const set of response.headers.getSetCookie()) {
      const [name = '', value = ''] = (set.split(';')[0] ?? '').split('=');
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    return response;
  };
  const signIn = async (username: string, again = false) => {
    const away = await send('GET', `/auth/login${again ? '?again=1' : ''}`);
    const state = new URL(away.headers.get('Location') ?? '').searchParams.get('state');
    const back = await send('GET', `/auth/callback?code=${username}&state=${state}`);
    return back.headers.get('Location');
  };
  const status = async () =>
    (await send('GET', '/api/wrap')).json<{
      consentPending: boolean;
      wrap: { cards: unknown[] } | null;
      job: { state: string; error: string | null; read: number; total: number } | null;
      refusal: { refused: string } | null;
    }>();
  return { send, signIn, status, jar };
}

async function started(w: World, username = 'Owner') {
  const b = browser(w);
  await b.signIn(username);
  expect((await b.send('POST', '/api/wrap')).status).toBe(202);
  const run = w.started.at(-1);
  if (!run) throw new Error('nothing started');
  return { b, run };
}

async function made(w: World) {
  const { b, run } = await started(w);
  await makeWrap(w.ctx, steps(w), run);
  return { b, run };
}

describe('a first wrap', () => {
  it('goes from sign-in to cards, leaving no token or raw reading behind', async () => {
    const w = world();
    const b = browser(w);
    expect(await b.signIn('Owner')).toBe('/');
    expect((await b.status()).consentPending).toBe(true);
    expect(await (await b.send('GET', '/api/consent')).json()).toEqual({ unread: 4 });
    expect(w.site.entryReads).toEqual([]);
    await b.send('POST', '/api/wrap');
    await makeWrap(w.ctx, steps(w), w.started[0] ?? { jobId: '', member: '' });

    const after = await b.status();
    expect(after).toMatchObject({ job: null, consentPending: false });
    expect(after.wrap?.cards).toHaveLength(1);
    expect(await (await b.send('GET', '/api/wrap/cards/1')).text()).toBe('jpeg');
    expect((await b.send('GET', '/api/wrap/cards/2')).status).toBe(404);
    expect(w.site.tokens.size).toBe(0);
    expect(await getToken(w.ctx.db, 'owner')).toBeNull();
    expect(w.files.keys().filter((k) => k.startsWith('raw/'))).toEqual([]);
  });

  it('waits out the request limit without reading a blip twice', async () => {
    const w = world();
    const { run, b } = await started(w);
    w.site.trouble.getEntry = [new BlipfotoError(11, 'limit')];
    await makeWrap(w.ctx, steps(w), run);
    expect((await b.status()).wrap).not.toBeNull();
    expect(new Set(w.site.entryReads).size).toBe(w.site.entryReads.length);
    expect(w.site.entryReads).toHaveLength(3);
  });

  it('gives up after a day without reaching Blipfoto, and does not use up the day', async () => {
    const w = world();
    const { run, b } = await started(w);
    w.site.trouble.getJournalEntries = Array.from({ length: 200 }, () => new NetworkError('down'));
    await makeWrap(w.ctx, steps(w), run);
    const after = await b.status();
    expect(after.job).toMatchObject({ state: 'failed', error: 'unreachable' });
    expect(after.refusal).toBeNull();
    expect(w.site.tokens.size).toBe(0);
  });

  it('reports an empty year and withdrawn access', async () => {
    const w = world();
    w.site.journals.set('Owner', []);
    const empty = await made(w);
    expect((await empty.b.status()).job?.error).toBe('no-blips');

    const other = world();
    const { run, b } = await started(other);
    other.site.tokens.clear();
    await makeWrap(other.ctx, steps(other), run);
    expect((await b.status()).job?.error).toBe('access-ended');
  });

  it('queues while the renderer is busy', async () => {
    const w = world();
    const render = w.ctx.renderer;
    let busy = 2;
    w.ctx.renderer = (s) => (busy-- > 0 ? Promise.reject(new RendererError('busy')) : render(s));
    const { b } = await made(w);
    expect((await b.status()).wrap).not.toBeNull();
  });

  it('gives up within hours on a renderer that cannot be had', async () => {
    const w = world();
    let asked = 0;
    w.ctx.renderer = () => {
      asked++;
      return Promise.reject(new RendererError('unavailable'));
    };
    const { run, b } = await started(w);
    await makeWrap(w.ctx, steps(w), run);
    expect((await b.status()).job).toMatchObject({ state: 'failed', error: 'internal' });
    expect(asked).toBeLessThan(25);
  });

  it('marks our own failures as such', async () => {
    const w = world();
    w.ctx.renderer = () => Promise.reject(new RendererError('failed'));
    const { run, b } = await started(w);
    await expect(makeWrap(w.ctx, steps(w), run)).rejects.toThrow('Renderer');
    expect((await b.status()).job?.error).toBe('internal');
    expect(w.files.keys()).toEqual([]);
  });

  it('stops and removes everything when cancelled part way', async () => {
    const w = world();
    const { run, b } = await started(w);
    w.site.trouble.getEntry = [new BlipfotoError(11, 'limit')];
    await makeWrap(
      w.ctx,
      steps(w, async () => void (await b.send('POST', '/api/wrap/cancel'))),
      run,
    );
    expect(await getJob(w.ctx.db, 'owner')).toBeNull();
    expect(await getWrap(w.ctx.db, 'owner')).toBeNull();
    expect(w.files.keys()).toEqual([]);
    expect(w.site.tokens.size).toBe(0);
  });
});

describe('coming back', () => {
  it('shows the wrap on another device and ends the new token', async () => {
    const w = world();
    await made(w);
    const phone = browser(w);
    expect(await phone.signIn('owner')).toBe('/');
    w.site.tokens.forEach((name) => expect(name).not.toBe('owner'));
    expect(w.site.tokens.size).toBe(0);
  });

  it('shows and deletes nothing when ownership cannot be confirmed', async () => {
    const w = world();
    await made(w);
    w.site.journals.set('Owner', []);
    const phone = browser(w);
    expect(await phone.signIn('Owner')).toBe('/?signin=unconfirmed');
    expect(phone.jar.size).toBe(0);
    expect(await getWrap(w.ctx.db, 'owner')).not.toBeNull();
    expect(w.site.tokens.size).toBe(0);
  });

  it('removes the wrap of a previous holder of the name, and their sessions', async () => {
    const w = world();
    const previous = await made(w);
    // The recorded blips now belong to someone else's name.
    const original = w.ctx.api;
    w.ctx.api = (token) => {
      const api = original(token);
      const read = api.getEntry.bind(api);
      api.getEntry = async (id) => {
        const found = await read(id);
        return { ...found, entry: { ...found.entry, username: 'Renamed' } };
      };
      return api;
    };
    w.clock.now += 1000;
    const next = browser(w);
    await next.signIn('Owner');
    expect(await getWrap(w.ctx.db, 'owner')).toBeNull();
    expect(w.files.keys()).toEqual([]);
    expect((await next.status()).consentPending).toBe(true);
    expect((await previous.b.send('GET', '/api/wrap')).status).toBe(401);
  });

  it('keeps the token for Make it again, once a day', async () => {
    const w = world();
    await made(w);
    const b = browser(w);
    await b.signIn('Owner', true);
    expect((await b.status()).refusal?.refused).toBe('made-today');
    expect((await b.send('POST', '/api/wrap')).status).toBe(429);
    w.clock.now += 25 * 60 * 60 * 1000;
    expect((await b.send('POST', '/api/wrap')).status).toBe(202);
  });

  it('does not reset the limit on delete', async () => {
    const w = world();
    const { b } = await made(w);
    await b.send('DELETE', '/api/wrap');
    expect(w.files.keys()).toEqual([]);
    expect((await b.send('GET', '/api/wrap')).status).toBe(401);
    await b.signIn('Owner');
    expect((await b.send('POST', '/api/wrap')).status).toBe(429);
  });
});

describe('replacing a wrap', () => {
  async function again(w: World) {
    await made(w);
    const old = (await getWrap(w.ctx.db, 'owner'))?.id ?? '';
    w.clock.now += 25 * 60 * 60 * 1000;
    const b = browser(w);
    await b.signIn('Owner', true);
    await b.send('POST', '/api/wrap');
    const run = w.started.at(-1) ?? { jobId: '', member: '' };
    return { b, old, run };
  }

  /** Makes removing the files under `prefix` fail so many times. */
  function stubborn(w: World, prefix: string, times: number) {
    const remove = w.files.deletePrefix.bind(w.files);
    w.files.deletePrefix = (p) =>
      p === prefix && times-- > 0 ? Promise.reject(new Error('storage')) : remove(p);
  }

  const counted = async (w: World) =>
    (await w.ctx.db.prepare('SELECT wraps FROM months').first<{ wraps: number }>())?.wraps;

  it('removes the old files and counts once, even when clearing away is retried', async () => {
    const w = world();
    const { old, run } = await again(w);
    stubborn(w, `wraps/${old}/`, 1);
    await makeWrap(w.ctx, steps(w, undefined, 1), run);
    expect(w.files.keys().every((k) => k.startsWith(`wraps/${run.jobId}/`))).toBe(true);
    expect(await counted(w)).toBe(2);
  });

  it('keeps the new wrap when clearing away never succeeds', async () => {
    const w = world();
    const { old, run, b } = await again(w);
    stubborn(w, `wraps/${old}/`, 99);
    await expect(makeWrap(w.ctx, steps(w), run)).rejects.toThrow('storage');
    expect(await b.status()).toMatchObject({ job: null });
    expect((await b.send('GET', '/api/wrap/cards/1')).status).toBe(200);
  });
});

describe('signing in twice before consenting', () => {
  it('ends the first token, and the first session', async () => {
    const w = world();
    const first = browser(w);
    await first.signIn('Owner');
    w.clock.now += 1000;
    const revoked: string[] = [];
    const original = w.ctx.api;
    w.ctx.api = (token) => {
      const api = original(token);
      const revoke = api.revokeToken.bind(api);
      api.revokeToken = () => {
        revoked.push(token);
        return revoke();
      };
      return api;
    };
    await browser(w).signIn('Owner');
    expect(revoked).toEqual(['token-Owner']);
    expect((await first.send('GET', '/api/consent')).status).toBe(401);
  });
});

describe('requests', () => {
  it('refuses a stale or forged sign-in and a request from elsewhere', async () => {
    const w = world();
    const b = browser(w);
    const forged = await b.send('GET', '/auth/callback?code=Owner&state=nope');
    expect(forged.headers.get('Location')).toBe('/?signin=failed');
    expect((await b.send('GET', '/api/wrap')).status).toBe(401);
    await b.signIn('Owner');
    const elsewhere = await b.send('POST', '/api/wrap', { Origin: 'https://evil.test' });
    expect(elsewhere.status).toBe(403);
    const cookie = b.jar.get('__Host-bw_session') ?? '';
    b.jar.set('__Host-bw_session', `x${cookie}`);
    expect((await b.send('GET', '/api/wrap')).status).toBe(401);
  });

  it('ends an unconsented token after an hour, but not one in use', async () => {
    const w = world();
    await started(w);
    w.site.tokens.set('idle', 'Idle');
    await storeToken(w.ctx, 'idle', 'idle', 'consent');
    w.clock.now += 61 * 60 * 1000;
    await sweep(w.ctx);
    expect(await getToken(w.ctx.db, 'idle')).toBeNull();
    expect(await getToken(w.ctx.db, 'owner')).not.toBeNull();
    expect([...w.site.tokens.values()]).toEqual(['Owner']);
  });

  it('closes, and removes everything, after the end date', async () => {
    const w = world();
    const { b } = await made(w);
    w.clock.now = Date.parse('2027-04-01T00:00:01Z');
    expect((await b.send('GET', '/api/wrap')).status).toBe(410);
    await sweep(w.ctx);
    expect(w.files.keys()).toEqual([]);
    expect(await getWrap(w.ctx.db, 'owner')).toBeNull();
  });
});
