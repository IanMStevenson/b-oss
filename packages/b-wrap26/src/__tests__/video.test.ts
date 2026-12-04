// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import type { Manifest, RenderedCard } from '@b-oss/b-wrap26-core';
import { describe, expect, it } from 'vitest';

import { claimRender, claimVideo, createJob, createVideoJob, updateJob } from '../db.js';
import { makeWrap } from '../job.js';
import { rangeOf } from '../range.js';
import { RendererError } from '../renderer.js';
import { handle } from '../routes.js';
import { sweep } from '../sweep.js';
import { makeWrapVideo, type VideoRun } from '../video-job.js';
import { browser, ORIGIN } from './browser.js';
import { steps, world, type World } from './fakes.js';

const DAY = 24 * 60 * 60 * 1000;

const card = (kind: RenderedCard['kind'], title: string): RenderedCard => ({
  file: `${title}.jpg`,
  kind,
  title,
  alt: title,
  namesOthers: kind === 'fans',
  links: [],
});

const cards = [card('cover', 'Cover'), card('fans', 'Fans'), card('award', 'Top')];

interface Seen {
  wrap: { id: string } | null;
  share: { id: string; cards: number[]; video: boolean } | null;
  video: { id: string; cards: number[] } | null;
  videoJob: { state: string; cards: number[] } | null;
  videoRefusal: { refused: string } | null;
}

async function owner(w: World) {
  const manifest: Manifest = { templateVersion: 1, width: 1080, height: 1920, cards };
  w.ctx.renderer = () => Promise.resolve({ manifest, images: cards.map((c) => btoa(c.title)) });
  const b = browser(w);
  const see = async () => (await b.send('GET', '/api/wrap')).json<Seen>();
  const wrapAgain = async (again = true) => {
    await b.signIn('Owner', again);
    await b.send('POST', '/api/wrap');
    const run = w.started.at(-1);
    if (!run || run.kind) throw new Error('no wrap started');
    await makeWrap(w.ctx, steps(w), run);
  };
  await wrapAgain(false);
  const ask = async (chosen: number[]) =>
    b.send('POST', '/api/wrap/video', {}, { wrap: (await see()).wrap?.id, cards: chosen });
  const run = (): VideoRun => {
    const last = w.started.at(-1);
    if (last?.kind !== 'video') throw new Error('no video started');
    return last;
  };
  const make = async (chosen: number[]) => {
    expect((await ask(chosen)).status).toBe(202);
    await makeWrapVideo(w.ctx, steps(w), run());
  };
  const share = async (video?: string) =>
    b.send(
      'PUT',
      '/api/wrap/share',
      {},
      { wrap: (await see()).wrap?.id, cards: [1], video, understood: true },
    );
  return { b, see, ask, run, make, share, wrapAgain };
}

const visit = (w: World, path: string, headers: Record<string, string> = {}) =>
  handle(w.ctx, new Request(`${ORIGIN}${path}`, { headers }));

const videos = (w: World) => w.files.keys().filter((k) => k.endsWith('.mp4'));

describe('a video', () => {
  it('is made from the chosen cards in the wrap order, and played privately', async () => {
    const w = world();
    const { b, see, ask, run } = await owner(w);
    expect((await ask([3, 1, 3])).status).toBe(202);
    expect((await see()).videoJob).toMatchObject({ state: 'waiting', cards: [1, 3] });
    await makeWrapVideo(w.ctx, steps(w), run());
    const after = await see();
    expect(after.videoJob).toBeNull();
    expect(after.video?.cards).toEqual([1, 3]);
    const got = await b.send('GET', `/api/wrap/video?v=${after.video?.id}`);
    expect(got.headers.get('Content-Type')).toBe('video/mp4');
    expect(got.headers.get('Accept-Ranges')).toBe('bytes');
    expect(await got.text()).toBe('mp4 of Cover, Top');
    expect((await b.send('GET', '/api/wrap/video?v=old')).status).toBe(404);
    expect((await visit(w, '/api/wrap/video')).status).toBe(401);
  });

  it('is served in parts', async () => {
    const w = world();
    const { b, make } = await owner(w);
    await make([1]);
    const part = await b.send('GET', '/api/wrap/video', { Range: 'bytes=0-1' });
    expect(part.status).toBe(206);
    expect(part.headers.get('Content-Range')).toBe('bytes 0-1/12');
    expect(part.headers.get('Content-Length')).toBe('2');
    expect(await part.text()).toBe('mp');
    const past = await b.send('GET', '/api/wrap/video', { Range: 'bytes=99-' });
    expect(past.status).toBe(416);
    expect(past.headers.get('Content-Range')).toBe('bytes */12');
  });

  it('is refused for cards that are not there, or while one is being made', async () => {
    const w = world();
    const { b, ask } = await owner(w);
    expect((await ask([])).status).toBe(400);
    expect((await ask([4])).status).toBe(400);
    const wrong = await b.send('POST', '/api/wrap/video', {}, { wrap: 'x', cards: [1] });
    expect(wrong.status).toBe(409);
    await ask([1]);
    expect((await ask([1])).status).toBe(409);
  });

  it('can be made once a day, even after Delete, and replaces the last', async () => {
    const w = world();
    const { b, see, ask, make, wrapAgain } = await owner(w);
    await make([1]);
    const first = (await see()).video?.id;
    expect((await ask([2])).status).toBe(429);
    expect((await see()).videoRefusal?.refused).toBe('made-today');
    w.clock.now += DAY + 1;
    await b.signIn('Owner');
    await make([2]);
    expect((await see()).video?.id).not.toBe(first);
    expect(videos(w)).toHaveLength(1);
    await b.send('DELETE', '/api/wrap');
    expect(videos(w)).toEqual([]);
    w.clock.now += 60_000;
    await wrapAgain(false);
    await b.signIn('Owner');
    expect((await see()).videoRefusal?.refused).toBe('made-today');
  });

  it('waits for a busy renderer', async () => {
    const w = world();
    const encode = w.ctx.videoMaker;
    let busy = 2;
    w.ctx.videoMaker = (i) => (busy-- > 0 ? Promise.reject(new RendererError('busy')) : encode(i));
    const { see, make } = await owner(w);
    await make([1]);
    expect((await see()).video).not.toBeNull();
  });

  it('fails without using up the day, and gives up after three tries', async () => {
    const w = world();
    w.ctx.videoMaker = () => Promise.reject(new RendererError('unavailable'));
    const { see, ask, make } = await owner(w);
    await make([1, 2]);
    expect((await see()).videoJob).toMatchObject({ state: 'failed', cards: [1, 2] });
    expect((await see()).videoRefusal).toBeNull();
    expect(videos(w)).toEqual([]);
    await make([1]);
    await make([1]);
    expect((await ask([1])).status).toBe(429);
  });

  it('marks a fault of ours as failed', async () => {
    const w = world();
    w.ctx.videoMaker = () => Promise.reject(new RendererError('failed'));
    const { see, ask, run } = await owner(w);
    await ask([1]);
    await expect(makeWrapVideo(w.ctx, steps(w), run())).rejects.toThrow('Renderer');
    expect((await see()).videoJob?.state).toBe('failed');
  });

  it('leaves nothing behind when the wrap is deleted while it encodes', async () => {
    const w = world();
    const { b, ask, run } = await owner(w);
    const encode = w.ctx.videoMaker;
    w.ctx.videoMaker = async (i) => {
      await b.send('DELETE', '/api/wrap');
      return encode(i);
    };
    await ask([1]);
    await makeWrapVideo(w.ctx, steps(w), run());
    expect(w.files.keys()).toEqual([]);
  });

  it('goes with a wrap that is made again', async () => {
    const w = world();
    const { see, make, wrapAgain } = await owner(w);
    await make([1]);
    w.clock.now += DAY + 1;
    await wrapAgain();
    expect((await see()).video).toBeNull();
    expect(videos(w)).toEqual([]);
  });

  it('is given up on by the sweep if its run has vanished', async () => {
    const w = world();
    const { b, see, ask } = await owner(w);
    await ask([1]);
    w.clock.now += 27 * 60 * 60 * 1000;
    await sweep(w.ctx);
    await b.signIn('Owner');
    expect((await see()).videoJob?.state).toBe('failed');
  });
});

describe('a video on a shared link', () => {
  it('is served only while the link includes it', async () => {
    const w = world();
    const { b, see, make, share } = await owner(w);
    await make([1, 2]);
    await share();
    const id = (await see()).share?.id ?? '';
    expect((await see()).share?.video).toBe(false);
    expect((await visit(w, `/s/${id}/video`)).status).toBe(404);
    expect(await (await visit(w, `/s/${id}`)).text()).not.toContain('<video');

    expect((await share((await see()).video?.id)).status).toBe(200);
    expect((await see()).share?.video).toBe(true);
    expect(await (await visit(w, `/s/${id}`)).text()).toContain(`src="/s/${id}/video"`);
    const part = await visit(w, `/s/${id}/video`, { Range: 'bytes=0-2' });
    expect(part.status).toBe(206);
    expect(part.headers.get('Cache-Control')).toBe('no-store');
    expect(await part.text()).toBe('mp4');

    await b.send('DELETE', '/api/wrap/share');
    expect((await visit(w, `/s/${id}/video`)).status).toBe(404);
    await share();
    expect((await see()).share?.video).toBe(false);
  });

  it('is not replaced by a new one without the owner saying so', async () => {
    const w = world();
    const { b, see, make, share, wrapAgain } = await owner(w);
    await make([1]);
    const first = (await see()).video?.id;
    await share(first);
    const id = (await see()).share?.id ?? '';
    w.clock.now += DAY + 1;
    await b.signIn('Owner');
    await make([2]);
    expect((await see()).share?.video).toBe(false);
    expect((await visit(w, `/s/${id}/video`)).status).toBe(404);
    expect((await share(first)).status).toBe(409);
    await share((await see()).video?.id);
    await wrapAgain();
    expect((await see()).share?.video).toBe(false);
  });
});

describe('drawing slots', () => {
  const job = (w: World, member: string) =>
    createJob(w.ctx.db, { member, id: `wrap-${member}`, username: member, protected: 0 }, 1000);
  const video = (w: World, member: string) =>
    createVideoJob(w.ctx.db, { member, id: `video-${member}`, wrap_id: 'w', cards: '[1]' }, 1000);

  it('are shared, with one of two always left for wraps', async () => {
    const w = world();
    await video(w, 'a');
    await video(w, 'b');
    await job(w, 'c');
    await job(w, 'd');
    expect(await claimVideo(w.ctx.db, 'video-a', 2, 0, 1000)).toBe(true);
    expect(await claimVideo(w.ctx.db, 'video-b', 2, 0, 1000)).toBe(false);
    expect(await claimRender(w.ctx.db, 'wrap-c', 2, 0, 1000)).toBe(true);
    expect(await claimRender(w.ctx.db, 'wrap-d', 2, 0, 1000)).toBe(false);
  });

  it('go to a waiting wrap before a video', async () => {
    const w = world();
    await video(w, 'a');
    await job(w, 'c');
    await updateJob(w.ctx.db, 'wrap-c', { state: 'queued' }, 1000);
    expect(await claimVideo(w.ctx.db, 'video-a', 2, 0, 1000)).toBe(false);
    // One held up by something else is not waiting for a slot.
    await updateJob(w.ctx.db, 'wrap-c', { resume_why: 'unreachable' }, 1000);
    expect(await claimVideo(w.ctx.db, 'video-a', 2, 0, 1000)).toBe(true);
    await createVideoJob(
      w.ctx.db,
      { member: 'a', id: 'video-a', wrap_id: 'w', cards: '[1]' },
      1000,
    );
    await updateJob(w.ctx.db, 'wrap-c', { resume_why: 'limit' }, 1000);
    expect(await claimRender(w.ctx.db, 'wrap-c', 1, 0, 1000)).toBe(true);
    expect(await claimVideo(w.ctx.db, 'video-a', 1, 0, 1000)).toBe(false);
    expect(await claimVideo(w.ctx.db, 'video-a', 2, 0, 1000)).toBe(true);
  });
});

describe('rangeOf', () => {
  it('reads the one range asked for', () => {
    expect(rangeOf(null, 10)).toBe('whole');
    expect(rangeOf('bytes=2-', 10)).toEqual({ from: 2, to: 9 });
    expect(rangeOf('bytes=2-99', 10)).toEqual({ from: 2, to: 9 });
    expect(rangeOf('bytes=-3', 10)).toEqual({ from: 7, to: 9 });
    expect(rangeOf('bytes=-0', 10)).toBe('unsatisfiable');
    expect(rangeOf('bytes=10-', 10)).toBe('unsatisfiable');
    expect(rangeOf('bytes=5-2', 10)).toBe('whole');
    expect(rangeOf('bytes=0-1,4-5', 10)).toBe('whole');
  });
});
