// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Making one wrap, as a series of steps that each leave their result behind, so the workflow can
// retry, sleep and resume without reading anything twice. A step returns only small, harmless
// values: never a token, which is read afresh inside the step that needs it.

import { BlipfotoError, HttpError, NetworkError } from '@b-oss/b-api';
import {
  buildStats,
  EmptyYearError,
  listYear,
  readEntries,
  readPeople,
  type EntryFacts,
  type People,
  type WrapStats,
  type YearList,
} from '@b-oss/b-wrap26-core';

import { dropToken, heldToken, YEAR, type Api, type Context } from './context.js';
import {
  claimRender,
  countWrap,
  deleteJob,
  getJob,
  getWrap,
  putWrap,
  updateJob,
  type JobError,
  type JobRow,
} from './db.js';
import { getJson, putJson, rawPrefix, wrapPrefix } from './files.js';
import { month, noteFinish } from './limits.js';
import { RendererError } from './renderer.js';

export interface Steps {
  run<T>(name: string, work: () => Promise<T>): Promise<T>;
  sleep(name: string, seconds: number): Promise<void>;
}

const CHUNK = 50;
const QUEUE_SECONDS = 15;
const FIRST_BACKOFF = 30;
const MOST_BACKOFF = 15 * 60;
const GIVE_UP_SECONDS = 24 * 60 * 60;
/** A renderer that will not start is our fault, and nobody should wait a day to be told so. */
const RENDERER_GIVE_UP_SECONDS = 2 * 60 * 60;
/** A drawing job silent this long has lost its renderer, so its slot is free. */
const STALE_RENDER_MS = 10 * 60 * 1000;

type Outcome<T> =
  | { kind: 'done'; value: T }
  | { kind: 'wait'; seconds: number }
  | { kind: 'unreachable' }
  | { kind: 'no-renderer' }
  | { kind: 'fail'; error: JobError }
  | { kind: 'gone' };

/** Ends the run: the wrap was cancelled, or has been marked failed. */
class Stop extends Error {
  constructor(readonly error: JobError | null) {
    super(error ?? 'cancelled');
  }
}

class Wait extends Error {
  constructor(readonly seconds: number) {
    super('wait');
  }
}

function classify(error: unknown): Outcome<never> {
  if (error instanceof Wait) return { kind: 'wait', seconds: error.seconds };
  if (error instanceof EmptyYearError) return { kind: 'fail', error: 'no-blips' };
  if (error instanceof BlipfotoError) {
    if (error.isTokenInvalid) return { kind: 'fail', error: 'access-ended' };
    if (error.isRateLimited) return { kind: 'wait', seconds: MOST_BACKOFF };
  }
  if (error instanceof NetworkError || (error instanceof HttpError && error.isServerError)) {
    return { kind: 'unreachable' };
  }
  if (error instanceof RendererError) {
    if (error.reason === 'busy') return { kind: 'wait', seconds: QUEUE_SECONDS };
    if (error.reason === 'photos') return { kind: 'unreachable' };
    if (error.reason === 'unavailable') return { kind: 'no-renderer' };
  }
  // Anything else is a fault of ours: let the workflow's own retries have it.
  throw error;
}

interface Run {
  ctx: Context;
  steps: Steps;
  jobId: string;
  member: string;
}

async function current(run: Run): Promise<JobRow> {
  const job = await getJob(run.ctx.db, run.member);
  if (!job || job.id !== run.jobId || job.state === 'failed') throw new Stop(null);
  return job;
}

async function memberApi(run: Run): Promise<Api> {
  const token = await heldToken(run.ctx, run.member);
  if (!token) throw new Stop('access-ended');
  return run.ctx.api(token);
}

/** Does one piece of work, waiting out the request limit and a queue for as long as it takes, an
 * outage at Blipfoto for up to a day and a renderer that will not start for a couple of hours. */
async function attempt<T>(run: Run, name: string, work: (job: JobRow) => Promise<T>): Promise<T> {
  let backoff = FIRST_BACKOFF;
  let lost = 0;
  for (let i = 0; ; i++) {
    const outcome = await run.steps.run<Outcome<T>>(`${name}-${i}`, async () => {
      try {
        return { kind: 'done', value: await work(await current(run)) };
      } catch (error) {
        if (error instanceof Stop) {
          return error.error ? { kind: 'fail', error: error.error } : { kind: 'gone' };
        }
        return classify(error);
      }
    });
    if (outcome.kind === 'done') return outcome.value;
    if (outcome.kind === 'gone') throw new Stop(null);
    if (outcome.kind === 'fail') throw new Stop(outcome.error);
    let seconds: number;
    if (outcome.kind === 'wait') {
      seconds = outcome.seconds;
      lost = 0;
      backoff = FIRST_BACKOFF;
    } else {
      seconds = backoff;
      lost += seconds;
      backoff = Math.min(MOST_BACKOFF, backoff * 2);
      if (outcome.kind === 'no-renderer') {
        if (lost > RENDERER_GIVE_UP_SECONDS) throw new Stop('internal');
      } else if (lost > GIVE_UP_SECONDS) throw new Stop('unreachable');
    }
    const why =
      outcome.kind === 'wait'
        ? 'limit'
        : outcome.kind === 'no-renderer'
          ? 'renderer'
          : 'unreachable';
    await run.steps.run(`${name}-${i}-pause`, () =>
      updateJob(
        run.ctx.db,
        run.jobId,
        { resume_at: run.ctx.now() + seconds * 1000, resume_why: why },
        run.ctx.now(),
      ).then(() => null),
    );
    await run.steps.sleep(`${name}-${i}-sleep`, seconds);
  }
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
}

/** Clears away what making the wrap needed, and the wrap it replaced. The job goes last, so that
 * this too can be run again. */
async function tidy(run: Run, replaced: string | null): Promise<void> {
  const { ctx } = run;
  await dropToken(ctx, run.member);
  await ctx.files.deletePrefix(rawPrefix(run.jobId));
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
  await ctx.files.deletePrefix(wrapPrefix(jobId));
}

export async function makeWrap(
  ctx: Context,
  steps: Steps,
  params: { jobId: string; member: string },
): Promise<void> {
  const run: Run = { ctx, steps, ...params };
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
