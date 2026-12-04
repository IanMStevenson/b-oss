// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The renderer as a service: figures in, cards out; cards in, a video out. It keeps nothing between
// requests.

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  MOST_VIDEO_CARDS,
  type Manifest,
  type RenderResponse,
  type VideoRequest,
  type WrapStats,
} from '@b-oss/b-wrap26-core';

import { MissingPhotoError, renderCards } from './render.js';
import { makeVideo } from './video.js';

const MAX_BODY = 8 * 1024 * 1024;
/** Card images as base64 take more room than figures. */
const MAX_VIDEO_BODY = 16 * 1024 * 1024;

export type Draw = (stats: WrapStats, outDir: string) => Promise<Manifest>;
export type Encode = (images: string[], output: string) => Promise<void>;

async function readBody(request: IncomingMessage, most: number): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > most) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function reply(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}

/** Gives `work` a directory of its own, and leaves nothing behind. */
async function scratch<T>(work: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'wrap-'));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const drawWrap = (stats: WrapStats, draw: Draw): Promise<RenderResponse> =>
  scratch(async (dir) => {
    const manifest = await draw(stats, dir);
    const images = await Promise.all(
      manifest.cards.map(async (card) => (await readFile(join(dir, card.file))).toString('base64')),
    );
    return { manifest, images };
  });

function isVideoRequest(value: unknown): value is VideoRequest {
  const images = (value as Partial<VideoRequest> | null)?.images;
  return (
    Array.isArray(images) &&
    images.length > 0 &&
    images.length <= MOST_VIDEO_CARDS &&
    images.every((image) => typeof image === 'string' && image.length > 0)
  );
}

const encodeVideo = (images: string[], encode: Encode): Promise<Buffer> =>
  scratch(async (dir) => {
    const files = await Promise.all(
      images.map(async (image, i) => {
        const file = join(dir, `${i}.jpg`);
        await writeFile(file, Buffer.from(image, 'base64'));
        return file;
      }),
    );
    const output = join(dir, 'video.mp4');
    await encode(files, output);
    return readFile(output);
  });

async function work(
  request: IncomingMessage,
  response: ServerResponse,
  draw: Draw,
  encode: Encode,
): Promise<void> {
  const video = request.url === '/video';
  const body = await readBody(request, video ? MAX_VIDEO_BODY : MAX_BODY);
  if (body === null) return reply(response, 413, { error: 'too-large' });
  const given: unknown = JSON.parse(body);
  if (!video) return reply(response, 200, await drawWrap(given as WrapStats, draw));
  if (!isVideoRequest(given)) return reply(response, 400, { error: 'bad-request' });
  const made = await encodeVideo(given.images, encode);
  response.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': made.length });
  response.end(made);
}

/** One job at a time, cards or video: a second caller is told to come back (503). */
export function renderServer(draw: Draw = renderCards, encode: Encode = makeVideo): Server {
  let busy = false;
  return createServer((request, response) => {
    void (async () => {
      if (request.method === 'GET' && request.url === '/') return reply(response, 200, { busy });
      if (request.method !== 'POST' || !['/render', '/video'].includes(request.url ?? '')) {
        return reply(response, 404, { error: 'not-found' });
      }
      if (busy) return reply(response, 503, { error: 'busy' });
      busy = true;
      try {
        await work(request, response, draw, encode);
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
