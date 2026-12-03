// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import type { RenderResponse, WrapStats } from '@b-oss/b-wrap26-core';

export type Renderer = (stats: WrapStats) => Promise<RenderResponse>;

/** `busy`: every renderer is taken. `unavailable`: one could not be started or did not answer.
 * `photos`: some could not be fetched. */
export class RendererError extends Error {
  constructor(readonly reason: 'busy' | 'unavailable' | 'photos' | 'failed') {
    super(`Renderer: ${reason}`);
    this.name = 'RendererError';
  }
}

/** Calls the renderer service (b-wrap26-render, `--serve`). */
export function httpRenderer(
  baseUrl: string,
  fetchImpl: (url: string, init: RequestInit) => Promise<Response> = (url, init) =>
    fetch(url, init),
): Renderer {
  return async (stats) => {
    const response = await fetchImpl(new URL('/render', baseUrl).href, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(stats),
    });
    if (response.status === 503) throw new RendererError('busy');
    if (response.status === 504) throw new RendererError('unavailable');
    if (response.status === 502) throw new RendererError('photos');
    if (!response.ok) throw new RendererError('failed');
    return response.json<RenderResponse>();
  };
}
