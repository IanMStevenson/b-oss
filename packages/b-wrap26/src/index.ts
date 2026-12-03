// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The Worker's entry point. Deliberately thin: everything it does is in modules that run without
// the Cloudflare runtime, which is where the tests are.

import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';

import { context, type Env } from './env.js';
import { makeWrap } from './job.js';
import { handle } from './routes.js';
import { sweep } from './sweep.js';

export { RenderContainer } from './render-container.js';

export class WrapWorkflow extends WorkflowEntrypoint<Env, { jobId: string; member: string }> {
  async run(
    event: Readonly<WorkflowEvent<{ jobId: string; member: string }>>,
    step: WorkflowStep,
  ): Promise<void> {
    await makeWrap(
      context(this.env),
      {
        // Step results are plain JSON, which is all the workflow can keep.
        run: <T>(name: string, work: () => Promise<T>) =>
          step.do(name, async () => (await work()) as Rpc.Serializable<T>) as Promise<T>,
        sleep: (name, seconds) => step.sleep(name, seconds * 1000),
      },
      event.payload,
    );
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
