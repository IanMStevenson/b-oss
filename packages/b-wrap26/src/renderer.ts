// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import type { RenderResponse, VideoRequest, WrapStats } from '@b-oss/b-wrap26-core';

export type Renderer = (stats: WrapStats) => Promise<RenderResponse>;

/** `busy`: every renderer is taken. `unavailable`: one could not be started or did not answer.
 * `photos`: some could not be fetched. */
export class RendererError extends Error {
  constructor(readonly reason: 'busy' | 'unavailable' | 'photos' | 'failed') {
    super(`Renderer: ${reason}`);
    this.name = 'RendererError';
  }
}

/** Makes an MP4 of the card images (base64 JPEG), in order. */
export type VideoMaker = (images: string[]) => Promise<Uint8Array>;

export type Send = (url: string, init: RequestInit) => Promise<Response>;

const direct: Send = (url, init) => fetch(url, init);

/** Calls the renderer service (b-wrap26-render, `--serve`). */
async function call(baseUrl: string, path: string, body: unknown, send: Send): Promise<Response> {
  const response = await send(new URL(path, baseUrl).href, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 503) throw new RendererError('busy');
  if (response.status === 504) throw new RendererError('unavailable');
  if (response.status === 502) throw new RendererError('photos');
  if (!response.ok) throw new RendererError('failed');
  return response;
}

export function httpRenderer(baseUrl: string, send: Send = direct): Renderer {
  return async (stats) => (await call(baseUrl, '/render', stats, send)).json<RenderResponse>();
}

export function httpVideoMaker(baseUrl: string, send: Send = direct): VideoMaker {
  return async (images) => {
    const request: VideoRequest = { images };
    return new Uint8Array(await (await call(baseUrl, '/video', request, send)).arrayBuffer());
  };
}
