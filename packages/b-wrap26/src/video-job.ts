// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Making a wrap's video from its card images, as a second kind of workflow run.

import { type Manifest, type RenderedCard } from '@b-oss/b-wrap26-core';

import { attempt, QUEUE_SECONDS, STALE_RENDER_MS, Stop, Wait, type Steps } from './attempt.js';
import { type Context } from './context.js';
import { randomId } from './crypto.js';
import {
  claimVideo,
  createVideoJob,
  deleteVideoJob,
  getVideo,
  getVideoJob,
  getWrap,
  putVideo,
  updateVideoJob,
  type JobError,
  type VideoJobRow,
} from './db.js';
import { getJson, videoKey, wrapPrefix } from './files.js';
import { mayStartVideo, noteVideoFinish, noteVideoStart, type Refusal } from './limits.js';
import { count } from './stats.js';

export interface VideoRun {
  kind: 'video';
  jobId: string;
  member: string;
}

async function current(ctx: Context, params: VideoRun): Promise<VideoJobRow> {
  const job = await getVideoJob(ctx.db, params.member);
  if (!job || job.id !== params.jobId || job.state === 'failed') throw new Stop(null);
  // A wrap that has been replaced or deleted takes its video with it.
  if ((await getWrap(ctx.db, params.member))?.id !== job.wrap_id) throw new Stop(null);
  return job;
}

function base64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(text);
}

async function cardImages(ctx: Context, job: VideoJobRow): Promise<string[]> {
  const prefix = wrapPrefix(job.wrap_id);
  const manifest = await getJson<Manifest>(ctx.files, `${prefix}manifest.json`);
  const images: string[] = [];
  for (const n of JSON.parse(job.cards) as number[]) {
    const card: RenderedCard | undefined = manifest?.cards[n - 1];
    const image = card ? await ctx.files.get(`${prefix}${card.file}`) : null;
    if (!image) throw new Error(`Missing card ${n}`);
    images.push(base64(new Uint8Array(image)));
  }
  return images;
}

async function encode(ctx: Context, params: VideoRun, job: VideoJobRow): Promise<void> {
  const now = ctx.now();
  const claimed = await claimVideo(
    ctx.db,
    job.id,
    ctx.config.maxRenders,
    now - STALE_RENDER_MS,
    now,
  );
  const queued = () => updateVideoJob(ctx.db, job.id, { state: 'queued' }, ctx.now());
  if (!claimed) {
    await queued();
    throw new Wait(QUEUE_SECONDS);
  }
  try {
    const made = await ctx.videoMaker(await cardImages(ctx, job));
    const file = videoKey(job.wrap_id, job.id);
    await ctx.files.put(file, made, 'video/mp4');
    // Deleted or replaced while encoding: what was just written goes too.
    try {
      await current(ctx, params);
    } catch (error) {
      await ctx.files.deletePrefix(file);
      throw error;
    }
  } catch (error) {
    await queued();
    throw error;
  }
}

/** The new video takes the old one's place. Safe to run again. */
async function record(ctx: Context, job: VideoJobRow): Promise<void> {
  if ((await getVideo(ctx.db, job.member))?.id === job.id) return;
  const { member, id, wrap_id, cards } = job;
  await putVideo(ctx.db, { member, id, wrap_id, cards, made_at: ctx.now() });
  if ((await getVideo(ctx.db, member))?.id !== id) throw new Stop(null);
  await noteVideoFinish(ctx, member);
  await count(ctx, 'videos');
}

export async function failVideo(
  ctx: Context,
  jobId: string,
  member: string,
  reason: JobError,
): Promise<void> {
  const job = await getVideoJob(ctx.db, member);
  if (job?.id !== jobId) return;
  // The video was made and only the clearing away failed: it stands.
  if ((await getVideo(ctx.db, member))?.id === jobId)
    return void (await deleteVideoJob(ctx.db, jobId));
  await ctx.files.deletePrefix(videoKey(job.wrap_id, jobId));
  await updateVideoJob(ctx.db, jobId, { state: 'failed', resume_at: null }, ctx.now());
  console.error(JSON.stringify({ event: 'video-failed', jobId, reason, stage: job.state }));
}

export async function makeWrapVideo(ctx: Context, steps: Steps, params: VideoRun): Promise<void> {
  const run = {
    ctx,
    steps,
    current: () => current(ctx, params),
    pause: (until: number, why: NonNullable<VideoJobRow['resume_why']>) =>
      updateVideoJob(ctx.db, params.jobId, { resume_at: until, resume_why: why }, ctx.now()),
  };
  try {
    await attempt(run, 'encode', (job) => encode(ctx, params, job).then(() => null));
    // Noted in its own step, before recording changes the answer.
    const replaced = await attempt(run, 'replaced', async (job) => {
      const old = await getVideo(ctx.db, params.member);
      return old && old.wrap_id === job.wrap_id ? old.id : null;
    });
    await attempt(run, 'record', (job) => record(ctx, job).then(() => null));
    await attempt(run, 'tidy', async (job) => {
      if (replaced && replaced !== job.id) {
        await ctx.files.deletePrefix(videoKey(job.wrap_id, replaced));
      }
      await deleteVideoJob(ctx.db, job.id);
      return null;
    });
  } catch (error) {
    const reason = error instanceof Stop ? error.error : 'internal';
    await steps.run('end', async () => {
      if (reason) await failVideo(ctx, params.jobId, params.member, reason);
      return null;
    });
    if (!(error instanceof Stop)) throw error;
  }
}

export type VideoOutcome =
  | { kind: 'started' }
  | { kind: 'bad-request' | 'wrap-changed' | 'video-running' | 'internal' }
  | { kind: 'refused'; refusal: Refusal };

interface Asked {
  /** The wrap the numbers refer to. */
  wrap: string;
  cards: number[];
}

function isAsked(value: unknown): value is Asked {
  const v = value as Partial<Asked> | null;
  return (
    typeof v?.wrap === 'string' &&
    Array.isArray(v.cards) &&
    v.cards.length > 0 &&
    v.cards.every((n) => Number.isInteger(n))
  );
}

export async function askForVideo(
  ctx: Context,
  member: string,
  body: unknown,
): Promise<VideoOutcome> {
  if (!isAsked(body)) return { kind: 'bad-request' };
  const wrap = await getWrap(ctx.db, member);
  if (!wrap || wrap.id !== body.wrap) return { kind: 'wrap-changed' };
  const manifest = await getJson<Manifest>(ctx.files, `${wrapPrefix(wrap.id)}manifest.json`);
  // Played in the order the cards are in, each once.
  const cards = [...new Set(body.cards)].sort((a, b) => a - b);
  if (cards.some((n) => !manifest?.cards[n - 1])) return { kind: 'bad-request' };
  const running = await getVideoJob(ctx.db, member);
  if (running && running.state !== 'failed' && running.wrap_id === wrap.id) {
    return { kind: 'video-running' };
  }
  const refusal = await mayStartVideo(ctx, member);
  if (refusal) return { kind: 'refused', refusal };
  const jobId = randomId();
  await createVideoJob(
    ctx.db,
    { member, id: jobId, wrap_id: wrap.id, cards: JSON.stringify(cards) },
    ctx.now(),
  );
  await noteVideoStart(ctx, member);
  try {
    await ctx.startWorkflow({ kind: 'video', jobId, member });
  } catch (cause) {
    console.error('[b-wrap26] could not start', cause instanceof Error ? cause.name : 'unknown');
    await failVideo(ctx, jobId, member, 'internal');
    return { kind: 'internal' };
  }
  return { kind: 'started' };
}
