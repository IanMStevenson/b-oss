// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Doing one piece of a workflow's work, waiting out whatever stands in the way.

import { BlipfotoError, HttpError, NetworkError } from '@b-oss/b-api';
import { EmptyYearError } from '@b-oss/b-wrap26-core';

import type { Context } from './context.js';
import type { JobError, JobRow } from './db.js';
import { RendererError } from './renderer.js';

export interface Steps {
  run<T>(name: string, work: () => Promise<T>): Promise<T>;
  sleep(name: string, seconds: number): Promise<void>;
}

export const QUEUE_SECONDS = 15;
const FIRST_BACKOFF = 30;
const MOST_BACKOFF = 15 * 60;
const GIVE_UP_SECONDS = 24 * 60 * 60;
/** A renderer that will not start is our fault, and nobody should wait a day to be told so. */
const RENDERER_GIVE_UP_SECONDS = 2 * 60 * 60;
/** A photo still not to be had after this long is likely gone for good. */
const PHOTO_GIVE_UP_SECONDS = 60 * 60;
/** A drawing job silent this long has lost its renderer, so its slot is free. */
export const STALE_RENDER_MS = 10 * 60 * 1000;

type Outcome<T> =
  | { kind: 'done'; value: T }
  | { kind: 'wait'; seconds: number }
  | { kind: 'unreachable' }
  | { kind: 'no-renderer' }
  | { kind: 'no-photo' }
  | { kind: 'fail'; error: JobError }
  | { kind: 'gone' };

/** Ends the run: the work was cancelled, or is to be marked failed. */
export class Stop extends Error {
  constructor(readonly error: JobError | null) {
    super(error ?? 'cancelled');
  }
}

export class Wait extends Error {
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
  // A rate limit answered by something in front of the API, with no envelope to say so.
  if (error instanceof HttpError && error.status === 429) {
    return { kind: 'wait', seconds: MOST_BACKOFF };
  }
  if (error instanceof NetworkError || (error instanceof HttpError && error.isServerError)) {
    return { kind: 'unreachable' };
  }
  if (error instanceof RendererError) {
    if (error.reason === 'busy') return { kind: 'wait', seconds: QUEUE_SECONDS };
    if (error.reason === 'photos') return { kind: 'no-photo' };
    if (error.reason === 'unavailable') return { kind: 'no-renderer' };
  }
  // Anything else is a fault of ours: let the workflow's own retries have it.
  throw error;
}

/** What a run is doing, as the attempts at it need to know. */
export interface Run<Job> {
  ctx: Context;
  steps: Steps;
  /** The job being worked on; throws `Stop` if it is no longer wanted. */
  current(): Promise<Job>;
  /** Notes that the work is waiting until then, and why. */
  pause(until: number, why: NonNullable<JobRow['resume_why']>): Promise<unknown>;
}

/** Does one piece of work, waiting out the request limit and a queue for as long as it takes, an
 * outage at Blipfoto for up to a day, a renderer that will not start for a couple of hours and a
 * photo that cannot be fetched for about one. */
export async function attempt<Job, T>(
  run: Run<Job>,
  name: string,
  work: (job: Job) => Promise<T>,
): Promise<T> {
  let backoff = FIRST_BACKOFF;
  let lost = 0;
  // Counted apart: neither a queue nor another kind of trouble starts or restarts this clock.
  let photoless = 0;
  for (let i = 0; ; i++) {
    const outcome = await run.steps.run<Outcome<T>>(`${name}-${i}`, async () => {
      try {
        return { kind: 'done', value: await work(await run.current()) };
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
      backoff = Math.min(MOST_BACKOFF, backoff * 2);
      if (outcome.kind === 'no-photo') {
        // Asked before this wait is counted, so that the whole of the time is waited first.
        if (photoless >= PHOTO_GIVE_UP_SECONDS) throw new Stop('photo');
        photoless += seconds;
      } else if (outcome.kind === 'no-renderer') {
        lost += seconds;
        if (lost > RENDERER_GIVE_UP_SECONDS) throw new Stop('internal');
      } else {
        lost += seconds;
        if (lost > GIVE_UP_SECONDS) throw new Stop('unreachable');
      }
    }
    const why =
      outcome.kind === 'wait'
        ? 'limit'
        : outcome.kind === 'no-renderer'
          ? 'renderer'
          : 'unreachable';
    await run.steps.run(`${name}-${i}-pause`, () =>
      run.pause(run.ctx.now() + seconds * 1000, why).then(() => null),
    );
    await run.steps.sleep(`${name}-${i}-sleep`, seconds);
  }
}
