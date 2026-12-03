// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { BlipfotoClient } from '@b-oss/b-api';

import type { Context } from './context.js';
import { r2Files } from './files.js';
import { httpRenderer } from './renderer.js';

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  WRAP: Workflow<{ jobId: string; member: string }>;
  BLIPFOTO_CLIENT_ID: string;
  TOKEN_KEY: string;
  SIGNING_KEY: string;
  REDIRECT_URI: string;
  RENDERER_URL: string;
  /** Overridden only to point local development at the stand-in. */
  BLIPFOTO_AUTHORIZE_URL?: string;
  BLIPFOTO_API_URL?: string;
  MAX_RENDERS: string;
  MONTHLY_CAP: string;
}

const REQUIRED = [
  'BLIPFOTO_CLIENT_ID',
  'TOKEN_KEY',
  'SIGNING_KEY',
  'REDIRECT_URI',
  'RENDERER_URL',
] as const;

export function context(env: Env): Context {
  const missing = REQUIRED.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Not configured: ${missing.join(', ')}`);
  return {
    config: {
      clientId: env.BLIPFOTO_CLIENT_ID,
      redirectUri: env.REDIRECT_URI,
      authorizeUrl: env.BLIPFOTO_AUTHORIZE_URL || 'https://www.blipfoto.com/oauth/authorize',
      tokenKey: env.TOKEN_KEY,
      signingKey: env.SIGNING_KEY,
      maxRenders: Number(env.MAX_RENDERS) || 1,
      monthlyCap: Number(env.MONTHLY_CAP) || 0,
    },
    db: env.DB,
    files: r2Files(env.FILES),
    api: (token) => new BlipfotoClient(token, env.BLIPFOTO_API_URL || undefined),
    renderer: httpRenderer(env.RENDERER_URL),
    startWorkflow: async (params) => {
      await env.WRAP.create({ id: params.jobId, params });
    },
    now: () => Date.now(),
  };
}
