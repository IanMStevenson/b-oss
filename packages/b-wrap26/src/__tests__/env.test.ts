// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it, vi } from 'vitest';

import type { WorkflowRun } from '../context.js';
import { context, type Env } from '../env.js';

describe('starting a workflow', () => {
  const runs: WorkflowRun[] = [
    { jobId: 'wrap-job', member: 'owner' },
    { kind: 'video', jobId: 'video-job', member: 'owner' },
  ];

  it.each(runs)('keeps a finished instance for one day ($jobId)', async (params) => {
    const create = vi.fn(() => Promise.resolve());
    const env = {
      WRAP: { create },
      BLIPFOTO_CLIENT_ID: 'client',
      TOKEN_KEY: 'token-key',
      SIGNING_KEY: 'signing-key',
      REDIRECT_URI: 'https://example.test/auth/callback',
    } as unknown as Env;

    await context(env).startWorkflow(params);

    expect(create).toHaveBeenCalledWith({
      id: params.jobId,
      params,
      retention: { successRetention: '1 day', errorRetention: '1 day' },
    });
  });
});
