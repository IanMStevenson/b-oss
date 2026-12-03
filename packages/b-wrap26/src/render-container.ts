// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The Durable Object that owns one renderer container.

import { DurableObject } from 'cloudflare:workers';

import { forward } from './container.js';
import type { Env } from './env.js';

export class RenderContainer extends DurableObject<Env> {
  override async fetch(request: Request): Promise<Response> {
    const container = this.ctx.container;
    if (!container) throw new Error('No container is configured for the renderer');
    return forward(
      container,
      request.url,
      { method: request.method, headers: request.headers, body: await request.text() },
      (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    );
  }
}
