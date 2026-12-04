// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The Worker's entry point. Deliberately thin: everything it does is in modules that run without
// the Cloudflare runtime, which is where the tests are.

import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';

import type { WorkflowRun } from './context.js';
import { context, type Env } from './env.js';
import { makeWrap, type Steps } from './job.js';
import { handle } from './routes.js';
import { sweep } from './sweep.js';
import { makeWrapVideo } from './video-job.js';

export { RenderContainer } from './render-container.js';

/** Makes wraps, and their videos. */
export class WrapWorkflow extends WorkflowEntrypoint<Env, WorkflowRun> {
  async run(event: Readonly<WorkflowEvent<WorkflowRun>>, step: WorkflowStep): Promise<void> {
    const steps: Steps = {
      // Step results are plain JSON, which is all the workflow can keep.
      run: <T>(name: string, work: () => Promise<T>) =>
        step.do(name, async () => (await work()) as Rpc.Serializable<T>) as Promise<T>,
      sleep: (name, seconds) => step.sleep(name, seconds * 1000),
    };
    const params = event.payload;
    if (params.kind === 'video') await makeWrapVideo(context(this.env), steps, params);
    else await makeWrap(context(this.env), steps, params);
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    try {
      return await handle(context(env), request);
    } catch (error) {
      console.error('[b-wrap26]', error instanceof Error ? error.message : 'unknown error');
      return Response.json({ error: 'internal' }, { status: 500 });
    }
  },
  async scheduled(_controller, env): Promise<void> {
    await sweep(context(env));
  },
} satisfies ExportedHandler<Env>;
