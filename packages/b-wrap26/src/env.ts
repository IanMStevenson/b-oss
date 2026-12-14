// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { BlipfotoClient } from '@b-oss/b-api';

import { blipfotoFetch } from './blipfoto-fetch.js';
import { containerRenderer, containerVideoMaker } from './container.js';
import { web3forms } from './contact.js';
import type { Context } from './context.js';
import { r2Files } from './files.js';
import { httpRenderer, httpVideoMaker } from './renderer.js';
import type { WorkflowRun } from './context.js';

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  WRAP: Workflow<WorkflowRun>;
  BLIPFOTO_CLIENT_ID: string;
  TOKEN_KEY: string;
  SIGNING_KEY: string;
  REDIRECT_URI: string;
  /** The renderer containers (RenderContainer). */
  RENDERER: DurableObjectNamespace;
  /** A renderer to use instead of the containers: local development. */
  RENDERER_URL?: string;
  /** Overridden only to point local development at the stand-in. */
  BLIPFOTO_AUTHORIZE_URL?: string;
  BLIPFOTO_API_URL?: string;
  MAX_RENDERS: string;
  MONTHLY_CAP: string;
  /** Usernames, comma-separated, who may see the admin screen and have no daily limits. */
  ADMINS?: string;
  /** Web3Forms access key for Contact messages; a Worker secret. Without it Contact is unavailable. */
  WEB3FORMS_KEY?: string;
}

/** How long Cloudflare keeps a finished instance's state, which includes the member's key. */
const RETENTION = { successRetention: '1 day', errorRetention: '1 day' } as const;

const REQUIRED = ['BLIPFOTO_CLIENT_ID', 'TOKEN_KEY', 'SIGNING_KEY', 'REDIRECT_URI'] as const;

function renderers(env: Env, most: number): Pick<Context, 'renderer' | 'videoMaker'> {
  const url = env.RENDERER_URL;
  if (url) return { renderer: httpRenderer(url), videoMaker: httpVideoMaker(url) };
  const slot = (name: string) => env.RENDERER.get(env.RENDERER.idFromName(name));
  return { renderer: containerRenderer(slot, most), videoMaker: containerVideoMaker(slot, most) };
}

export function context(env: Env): Context {
  const missing = REQUIRED.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Not configured: ${missing.join(', ')}`);
  const maxRenders = Number(env.MAX_RENDERS) || 1;
  return {
    config: {
      clientId: env.BLIPFOTO_CLIENT_ID,
      redirectUri: env.REDIRECT_URI,
      authorizeUrl: env.BLIPFOTO_AUTHORIZE_URL || 'https://www.blipfoto.com/oauth/authorize',
      tokenKey: env.TOKEN_KEY,
      signingKey: env.SIGNING_KEY,
      maxRenders,
      monthlyCap: Number(env.MONTHLY_CAP) || 0,
      admins: (env.ADMINS ?? '')
        .split(',')
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean),
    },
    db: env.DB,
    files: r2Files(env.FILES),
    api: (token) => new BlipfotoClient(token, env.BLIPFOTO_API_URL || undefined, blipfotoFetch),
    ...renderers(env, maxRenders),
    startWorkflow: async (params) => {
      await env.WRAP.create({ id: params.jobId, params, retention: RETENTION });
    },
    now: () => Date.now(),
    ...(env.WEB3FORMS_KEY ? { deliver: web3forms(env.WEB3FORMS_KEY) } : {}),
  };
}
