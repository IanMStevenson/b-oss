// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Making one wrap, as a series of steps that each leave their result behind, so the workflow can
// retry, sleep and resume without reading anything twice. A step returns only small, harmless
// values: never a token, which is read afresh inside the step that needs it.

import {
  buildStats,
  listYear,
  readEntries,
  readPeople,
  type EntryFacts,
  type People,
  type WrapStats,
  type YearList,
} from '@b-oss/b-wrap26-core';

import {
  attempt,
  QUEUE_SECONDS,
  STALE_RENDER_MS,
  Stop,
  Wait,
  type Run as Attempts,
  type Steps,
} from './attempt.js';
import { dropToken, heldToken, YEAR, type Api, type Context } from './context.js';
import {
  claimRender,
  countWrap,
  deleteJob,
  deleteOtherVideos,
  getJob,
  getWrap,
  putWrap,
  updateJob,
  type JobError,
  type JobRow,
} from './db.js';
import { getJson, putJson, rawPrefix, wrapPrefix } from './files.js';
import { month, noteFinish } from './limits.js';
import { count } from './stats.js';

export type { Steps } from './attempt.js';

const CHUNK = 50;

interface Run extends Attempts<JobRow> {
  jobId: string;
  member: string;
}

async function current(ctx: Context, jobId: string, member: string): Promise<JobRow> {
  const job = await getJob(ctx.db, member);
  if (!job || job.id !== jobId || job.state === 'failed') throw new Stop(null);
  return job;
}

async function memberApi(run: Run): Promise<Api> {
  const token = await heldToken(run.ctx, run.member);
  if (!token) throw new Stop('access-ended');
  return run.ctx.api(token);
}

const note = (run: Run, change: Parameters<typeof updateJob>[2]) =>
  updateJob(run.ctx.db, run.jobId, change, run.ctx.now());

const key = (run: Run, file: string): string => `${rawPrefix(run.jobId)}${file}`;

async function required<T>(run: Run, path: string): Promise<T> {
  const found = await getJson<T>(run.ctx.files, path);
  if (found === null) throw new Error(`Missing ${path}`);
  return found;
}

interface Chunk {
  entries: EntryFacts[];
  gone: string[];
}

async function readChunk(run: Run, job: JobRow, index: number): Promise<number> {
  const list = await required<YearList>(run, key(run, 'list.json'));
  const file = key(run, `entries-${index}.json`);
  const kept = (await getJson<Chunk>(run.ctx.files, file)) ?? { entries: [], gone: [] };
  const had = new Set([...kept.entries.map((e) => e.id), ...kept.gone]);
  const todo = list.blips
    .slice(index * CHUNK, (index + 1) * CHUNK)
    .filter((b) => !had.has(b.entry_id_str));
  const result = await readEntries(await memberApi(run), job.username, todo);
  const chunk = {
    entries: [...kept.entries, ...result.entries],
    gone: [...kept.gone, ...result.gone],
  };
  await putJson(run.ctx.files, file, chunk);
  const done = index * CHUNK + chunk.entries.length + chunk.gone.length;
  await note(run, { state: 'reading', blips_read: done, resume_at: null });
  if (result.stopped?.reason === 'rate-limited') throw new Wait(result.stopped.retryAfterSeconds);
  if (result.stopped) throw result.stopped.error;
  return done;
}

async function figures(run: Run, job: JobRow, chunks: number): Promise<void> {
  const list = await required<YearList>(run, key(run, 'list.json'));
  const entries: EntryFacts[] = [];
  for (let i = 0; i < chunks; i++) {
    entries.push(...(await required<Chunk>(run, key(run, `entries-${i}.json`))).entries);
  }
  const stats = buildStats({
    username: job.username,
    year: YEAR,
    today: new Date(run.ctx.now()).toISOString().slice(0, 10),
    entries,
    people: await required<People>(run, key(run, 'people.json')),
    blipsAfterYear: list.after,
  });
  await putJson(run.ctx.files, `${wrapPrefix(run.jobId)}stats.json`, stats);
}

async function draw(run: Run): Promise<void> {
  const { ctx } = run;
  const now = ctx.now();
  if (!(await claimRender(ctx.db, run.jobId, ctx.config.maxRenders, now - STALE_RENDER_MS, now))) {
    await note(run, { state: 'queued' });
    throw new Wait(QUEUE_SECONDS);
  }
  const prefix = wrapPrefix(run.jobId);
  try {
    const { manifest, images } = await ctx.renderer(
      await required<WrapStats>(run, `${prefix}stats.json`),
    );
    for (const [i, card] of manifest.cards.entries()) {
      const image = Uint8Array.from(atob(images[i] ?? ''), (c) => c.charCodeAt(0));
      await ctx.files.put(`${prefix}${card.file}`, image, 'image/jpeg');
    }
    await putJson(ctx.files, `${prefix}manifest.json`, manifest);
  } catch (error) {
    await note(run, { state: 'queued' });
    throw error;
  }
}

/** The new wrap takes the old one's place. Safe to run again: it counts the wrap only once. */
async function record(run: Run, job: JobRow): Promise<void> {
  const { ctx } = run;
  if ((await getWrap(ctx.db, run.member))?.id === run.jobId) return;
  await putWrap(ctx.db, {
    member: run.member,
    id: run.jobId,
    username: job.username,
    protected: job.protected,
    made_at: ctx.now(),
  });
  if ((await getWrap(ctx.db, run.member))?.id !== run.jobId) throw new Stop(null);
  await noteFinish(ctx, run.member);
  await countWrap(ctx.db, month(ctx.now()));
  await count(ctx, 'wraps');
}

/** Clears away what making the wrap needed, and the wrap it replaced. The job goes last, so that
 * this too can be run again. */
async function tidy(run: Run, replaced: string | null): Promise<void> {
  const { ctx } = run;
  await dropToken(ctx, run.member);
  await ctx.files.deletePrefix(rawPrefix(run.jobId));
  // A video belongs to the wrap it was made from.
  await deleteOtherVideos(ctx.db, run.member, run.jobId);
  if (replaced && replaced !== run.jobId) await ctx.files.deletePrefix(wrapPrefix(replaced));
  await deleteJob(ctx.db, run.member);
}

export async function failJob(
  ctx: Context,
  jobId: string,
  member: string,
  error: JobError,
): Promise<void> {
  const job = await getJob(ctx.db, member);
  if (job?.id !== jobId) return;
  await dropToken(ctx, member);
  await ctx.files.deletePrefix(rawPrefix(jobId));
  // The wrap was made and only the clearing away failed: it stands.
  if ((await getWrap(ctx.db, member))?.id === jobId) {
    await deleteJob(ctx.db, member);
    return;
  }
  await updateJob(ctx.db, jobId, { state: 'failed', error, resume_at: null }, ctx.now());
  // The only trace a failure leaves for whoever runs the service: no member name.
  console.error(JSON.stringify({ event: 'wrap-failed', jobId, reason: error, stage: job.state }));
  await ctx.files.deletePrefix(wrapPrefix(jobId));
}

export async function makeWrap(
  ctx: Context,
  steps: Steps,
  params: { jobId: string; member: string },
): Promise<void> {
  const run: Run = {
    ctx,
    steps,
    ...params,
    current: () => current(ctx, params.jobId, params.member),
    pause: (until, why) =>
      updateJob(ctx.db, params.jobId, { resume_at: until, resume_why: why }, ctx.now()),
  };
  try {
    const total = await attempt(run, 'list', async (job) => {
      await note(run, { state: 'reading', resume_at: null });
      const list = await listYear(await memberApi(run), job.username, YEAR);
      if (list.blips.length === 0) throw new Stop('no-blips');
      await putJson(ctx.files, key(run, 'list.json'), list);
      await note(run, { blips_total: list.blips.length });
      return list.blips.length;
    });
    const chunks = Math.ceil(total / CHUNK);
    for (let i = 0; i < chunks; i++)
      await attempt(run, `read${i}`, (job) => readChunk(run, job, i));
    await attempt(run, 'people', async (job) => {
      await note(run, { state: 'people', resume_at: null });
      const people = await readPeople(await memberApi(run), job.username);
      await putJson(ctx.files, key(run, 'people.json'), people);
      return null;
    });
    await attempt(run, 'figures', (job) => figures(run, job, chunks).then(() => null));
    await attempt(run, 'draw', () => draw(run).then(() => null));
    // Noted in its own step, before recording changes the answer.
    const replaced = await attempt(run, 'replaced', async () => {
      return (await getWrap(ctx.db, run.member))?.id ?? null;
    });
    await attempt(run, 'record', (job) => record(run, job).then(() => null));
    await attempt(run, 'tidy', () => tidy(run, replaced).then(() => null));
  } catch (error) {
    const reason = error instanceof Stop ? error.error : 'internal';
    await steps.run('end', async () => {
      if (reason) await failJob(ctx, params.jobId, params.member, reason);
      // Cancelled: whatever a step wrote after the cancel is removed.
      else if ((await getWrap(ctx.db, params.member))?.id !== params.jobId) {
        await ctx.files.deletePrefix(rawPrefix(params.jobId));
        await ctx.files.deletePrefix(wrapPrefix(params.jobId));
      }
      return null;
    });
    if (!(error instanceof Stop)) throw error;
  }
}
