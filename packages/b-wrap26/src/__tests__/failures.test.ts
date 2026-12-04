// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { HttpError, NetworkError } from '@b-oss/b-api';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BLIPFOTO_TIMEOUT_MS } from '../blipfoto-fetch.js';
import { getJob, getToken, getVideoJob, updateJob, updateVideoJob } from '../db.js';
import { context, type Env } from '../env.js';
import { makeWrap } from '../job.js';
import { RendererError } from '../renderer.js';
import { sweep } from '../sweep.js';
import { makeWrapVideo } from '../video-job.js';
import { browser } from './browser.js';
import { steps, world, type World } from './fakes.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function started(w: World) {
  const b = browser(w);
  await b.signIn('Owner');
  await b.send('POST', '/api/wrap');
  const run = w.started.at(-1);
  if (!run || run.kind) throw new Error('no wrap started');
  return { b, run };
}

async function videoStarted(w: World) {
  const { b, run } = await started(w);
  await makeWrap(w.ctx, steps(w), run);
  await b.send('POST', '/api/wrap/video', {}, { wrap: run.jobId, cards: [1] });
  const video = w.started.at(-1);
  if (video?.kind !== 'video') throw new Error('no video started');
  return { b, video };
}

const lines = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);

describe('the log of failures', () => {
  it('has a line for a wrap marked failed, without the member name', async () => {
    const w = world();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { run } = await started(w);
    w.site.tokens.clear();
    await makeWrap(w.ctx, steps(w), run);
    expect(lines(log)).toEqual([
      { event: 'wrap-failed', jobId: run.jobId, reason: 'access-ended', stage: 'reading' },
    ]);
    expect(String(log.mock.calls[0]?.[0]).toLowerCase()).not.toContain('owner');
  });

  it('has a line for a video marked failed', async () => {
    const w = world();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { video } = await videoStarted(w);
    w.ctx.videoMaker = () => Promise.reject(new Error('encoder'));
    await expect(makeWrapVideo(w.ctx, steps(w), video)).rejects.toThrow('encoder');
    expect(lines(log)).toEqual([
      { event: 'video-failed', jobId: video.jobId, reason: 'internal', stage: 'queued' },
    ]);
  });

  it('says nothing of a cancelled wrap', async () => {
    const w = world();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { b, run } = await started(w);
    await b.send('POST', '/api/wrap/cancel');
    await makeWrap(w.ctx, steps(w), run);
    expect(log).not.toHaveBeenCalled();
  });
});

describe('the sweep and a silent run', () => {
  it('gives up on a wrap after about three hours', async () => {
    const w = world();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await started(w);
    w.clock.now += 3 * HOUR - MINUTE;
    await sweep(w.ctx);
    expect((await getJob(w.ctx.db, 'owner'))?.state).toBe('waiting');
    w.clock.now += 2 * MINUTE;
    await sweep(w.ctx);
    expect(await getJob(w.ctx.db, 'owner')).toMatchObject({ state: 'failed', error: 'internal' });
    expect(await getToken(w.ctx.db, 'owner')).toBeNull();
  });

  it('leaves a wrap that is due to wake later, and counts from then', async () => {
    const w = world();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { run } = await started(w);
    const wake = w.clock.now + 5 * HOUR;
    await updateJob(w.ctx.db, run.jobId, { resume_at: wake, resume_why: 'limit' }, w.clock.now);
    w.clock.now = wake + 3 * HOUR - MINUTE;
    await sweep(w.ctx);
    expect((await getJob(w.ctx.db, 'owner'))?.state).toBe('waiting');
    w.clock.now += 2 * MINUTE;
    await sweep(w.ctx);
    expect((await getJob(w.ctx.db, 'owner'))?.state).toBe('failed');
  });

  it('leaves a video that is due to wake later, and counts from then', async () => {
    const w = world();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { video } = await videoStarted(w);
    const wake = w.clock.now + 5 * HOUR;
    await updateVideoJob(w.ctx.db, video.jobId, { resume_at: wake }, w.clock.now);
    w.clock.now = wake + 3 * HOUR - MINUTE;
    await sweep(w.ctx);
    expect((await getVideoJob(w.ctx.db, 'owner'))?.state).toBe('waiting');
    w.clock.now += 2 * MINUTE;
    await sweep(w.ctx);
    expect((await getVideoJob(w.ctx.db, 'owner'))?.state).toBe('failed');
  });

  it('never catches a wrap riding out a long Blipfoto outage', async () => {
    const w = world();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { b, run } = await started(w);
    w.site.trouble.getJournalEntries = Array.from({ length: 200 }, () => new NetworkError('down'));
    const before = w.clock.now;
    await makeWrap(
      w.ctx,
      steps(w, () => sweep(w.ctx)),
      run,
    );
    expect((await b.status()).job?.error).toBe('unreachable');
    expect(w.clock.now - before).toBeGreaterThan(23 * HOUR);
  });
});

const httpError = (status: number) =>
  new HttpError({
    method: 'GET',
    url: 'https://api.test/4/journal.json',
    status,
    statusText: '',
    responseHeaders: {},
    responseBody: '<html>slow down</html>',
  });

describe('a rate limit with no JSON body', () => {
  it.each(['getJournalEntries', 'getEntry'] as const)('is waited out (%s)', async (call) => {
    const w = world();
    const { b, run } = await started(w);
    w.site.trouble[call] = [httpError(429), httpError(429)];
    const before = w.clock.now;
    await makeWrap(w.ctx, steps(w), run);
    expect((await b.status()).wrap).not.toBeNull();
    expect(w.clock.now - before).toBeGreaterThanOrEqual(15 * MINUTE);
  });
});

describe('a request to Blipfoto', () => {
  const env = {
    BLIPFOTO_CLIENT_ID: 'app',
    TOKEN_KEY: 'k',
    SIGNING_KEY: 's',
    REDIRECT_URI: 'https://wrap.test/auth/callback',
    RENDERER_URL: 'http://renderer.test',
  } as Env;

  it('is given thirty seconds', async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('timed out')));
        limit.abort();
      });
    });
    await expect(context(env).api('t').verifyToken('app')).rejects.toBeInstanceOf(NetworkError);
    expect(timeout).toHaveBeenCalledWith(BLIPFOTO_TIMEOUT_MS);
    expect(BLIPFOTO_TIMEOUT_MS).toBe(30_000);
  });

  it('counts an answer that stalls part way as unreachable too', async () => {
    const stalled = new ReadableStream({
      start: (c) => c.error(new DOMException('timed out', 'TimeoutError')),
    });
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(stalled)));
    await expect(context(env).api('t').verifyToken('app')).rejects.toBeInstanceOf(NetworkError);
  });

  it('passes the answer through, status and headers included', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        Response.json(
          { error: null, data: { token: { username: 'Owner', scope: 'read' } } },
          { headers: { 'X-RateLimit-Remaining': '7' } },
        ),
      ),
    );
    const api = context(env).api('t');
    expect(await api.verifyToken('app')).toEqual({ username: 'Owner', scope: 'read' });
    expect(api.rateLimitInfo?.remaining).toBe(7);
  });
});

describe('the scope granted at sign-in', () => {
  function granting(w: World, scope: string | undefined) {
    const original = w.ctx.api;
    w.ctx.api = (token) => {
      const api = original(token);
      const verify = api.verifyToken.bind(api);
      api.verifyToken = async (id) => ({ ...(await verify(id)), scope });
      return api;
    };
  }

  it.each(['read,write', 'read write', 'write'])('is refused when it is %s', async (scope) => {
    const w = world();
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    granting(w, scope);
    const b = browser(w);
    expect(await b.signIn('Owner')).toBe('/?signin=failed');
    expect(b.jar.size).toBe(0);
    expect(await getToken(w.ctx.db, 'owner')).toBeNull();
    expect(w.site.tokens.size).toBe(0);
    expect(log).toHaveBeenCalledWith('[b-wrap26] sign-in refused: token can write', scope);
  });

  it.each(['read', undefined])('is accepted when it is %s', async (scope) => {
    const w = world();
    granting(w, scope);
    expect(await browser(w).signIn('Owner')).toBe('/');
    expect(await getToken(w.ctx.db, 'owner')).not.toBeNull();
  });
});

describe('a photo that cannot be fetched while drawing', () => {
  const photos = () => Promise.reject(new RendererError('photos'));

  it('ends the wrap after about an hour, saying so', async () => {
    const w = world();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    w.ctx.renderer = photos;
    const { b, run } = await started(w);
    const before = w.clock.now;
    await makeWrap(w.ctx, steps(w), run);
    expect((await b.status()).job).toMatchObject({ state: 'failed', error: 'photo' });
    expect(w.clock.now - before).toBeGreaterThanOrEqual(HOUR);
    expect(w.clock.now - before).toBeLessThan(1.5 * HOUR);
    expect((await b.status()).refusal).toBeNull();
    expect(w.site.tokens.size).toBe(0);
  });

  it('is not hurried by time already lost to a renderer that would not start', async () => {
    const w = world();
    const render = w.ctx.renderer;
    // Eight refusals for want of a renderer come to an hour; then one photo fails once.
    let asked = 0;
    w.ctx.renderer = (stats) => {
      asked++;
      if (asked <= 8) return Promise.reject(new RendererError('unavailable'));
      return asked === 9 ? photos() : render(stats);
    };
    const { b, run } = await started(w);
    await makeWrap(w.ctx, steps(w), run);
    expect((await b.status()).wrap).not.toBeNull();
  });

  it('is not given longer by queueing between tries', async () => {
    const w = world();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let asked = 0;
    w.ctx.renderer = () => (asked++ % 2 ? Promise.reject(new RendererError('busy')) : photos());
    const { b, run } = await started(w);
    await makeWrap(w.ctx, steps(w), run);
    expect((await b.status()).job?.error).toBe('photo');
  });
});
