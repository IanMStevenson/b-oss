// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { readFile, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

import type { Manifest } from '@b-oss/b-wrap26-core';
import { afterEach, describe, expect, it } from 'vitest';

import { MissingPhotoError } from '../render.js';
import { renderServer, type Draw, type Encode } from '../serve.js';

const manifest = {
  templateVersion: 1,
  width: 1080,
  height: 1920,
  cards: [{ file: '01.jpg' }],
} as Manifest;

let close = (): void => {};
afterEach(() => close());

async function start(draw: Draw, encode?: Encode): Promise<string> {
  const server = renderServer(draw, encode);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  close = () => server.close();
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const post = (url: string) => fetch(`${url}/render`, { method: 'POST', body: '{}' });

describe('renderServer', () => {
  it('returns the manifest and its images', async () => {
    const url = await start(async (_, dir) => {
      await writeFile(join(dir, '01.jpg'), 'jpeg');
      return manifest;
    });
    expect(await (await post(url)).json()).toEqual({
      manifest,
      images: [Buffer.from('jpeg').toString('base64')],
    });
  });

  it('turns a second caller away while drawing', async () => {
    let finish = (): void => {};
    let started = (): void => {};
    const drawing = new Promise<void>((resolve) => (started = resolve));
    const url = await start(
      () =>
        new Promise<Manifest>((resolve) => {
          finish = () => resolve({ ...manifest, cards: [] });
          started();
        }),
    );
    const first = post(url);
    // `busy` is set before the body is read, so wait for the draw itself or `finish` is a no-op.
    await drawing;
    expect(await (await fetch(url)).json()).toEqual({ busy: true });
    expect((await post(url)).status).toBe(503);
    finish();
    expect((await first).status).toBe(200);
  });

  it('says when it was the photos', async () => {
    const url = await start(() => Promise.reject(new MissingPhotoError('cover', ['u'])));
    expect((await post(url)).status).toBe(502);
    expect((await post(url)).status).toBe(502);
  });
});

describe('renderServer video', () => {
  const noDraw: Draw = () => Promise.reject(new Error('not drawing'));
  const ask = (url: string, images: string[]) =>
    fetch(`${url}/video`, { method: 'POST', body: JSON.stringify({ images }) });

  it('makes a video of the images sent, in order, and keeps nothing', async () => {
    let used: string[] = [];
    const url = await start(noDraw, async (images, output) => {
      used = images;
      const read = await Promise.all(images.map((i) => readFile(i, 'utf8')));
      await writeFile(output, read.join('+'));
    });
    const response = await ask(url, [btoa('one'), btoa('two')]);
    expect(response.headers.get('Content-Type')).toBe('video/mp4');
    expect(await response.text()).toBe('one+two');
    await expect(readFile(used[0] ?? '')).rejects.toThrow('ENOENT');
  });

  it('refuses a request with no images, and survives an encoder that fails', async () => {
    const url = await start(noDraw, () => Promise.reject(new Error('ffmpeg')));
    expect((await ask(url, [])).status).toBe(400);
    expect((await ask(url, [btoa('x')])).status).toBe(500);
    expect((await ask(url, [btoa('x')])).status).toBe(500);
  });

  it('takes one job at a time, whichever kind', async () => {
    let finish: (() => void) | undefined;
    const url = await start(noDraw, async (_, output) => {
      await new Promise<void>((resolve) => (finish = resolve));
      await writeFile(output, 'mp4');
    });
    const first = ask(url, [btoa('x')]);
    // Encoding, not merely busy: there is nothing to finish until the encoder has been called.
    await expect.poll(() => finish).toBeDefined();
    expect((await post(url)).status).toBe(503);
    finish?.();
    expect((await first).status).toBe(200);
  });
});
