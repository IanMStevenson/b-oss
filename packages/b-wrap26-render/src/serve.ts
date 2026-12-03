// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The renderer as a service: figures in, cards out. It keeps nothing between requests.

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Manifest, RenderResponse, WrapStats } from '@b-oss/b-wrap26-core';

import { MissingPhotoError, renderCards } from './render.js';

const MAX_BODY = 8 * 1024 * 1024;

export type Draw = (stats: WrapStats, outDir: string) => Promise<Manifest>;

async function readBody(request: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

async function drawWrap(stats: WrapStats, draw: Draw): Promise<RenderResponse> {
  const dir = await mkdtemp(join(tmpdir(), 'wrap-'));
  try {
    const manifest = await draw(stats, dir);
    const images = await Promise.all(
      manifest.cards.map(async (card) => (await readFile(join(dir, card.file))).toString('base64')),
    );
    return { manifest, images };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** One wrap at a time: a second caller is told to come back (503). */
export function renderServer(draw: Draw = renderCards): Server {
  let busy = false;
  return createServer((request, response) => {
    void (async () => {
      if (request.method === 'GET' && request.url === '/') return reply(response, 200, { busy });
      if (request.method !== 'POST' || request.url !== '/render') {
        return reply(response, 404, { error: 'not-found' });
      }
      if (busy) return reply(response, 503, { error: 'busy' });
      busy = true;
      try {
        const body = await readBody(request);
        if (body === null) return reply(response, 413, { error: 'too-large' });
        reply(response, 200, await drawWrap(JSON.parse(body) as WrapStats, draw));
      } catch (error) {
        console.error(error instanceof Error ? error.message : error);
        const photos = error instanceof MissingPhotoError;
        reply(response, photos ? 502 : 500, { error: photos ? 'photos' : 'render' });
      } finally {
        busy = false;
      }
    })();
  });
}
