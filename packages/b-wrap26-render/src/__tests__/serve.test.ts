// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

import type { Manifest } from '@b-oss/b-wrap26-core';
import { afterEach, describe, expect, it } from 'vitest';

import { MissingPhotoError } from '../render.js';
import { renderServer, type Draw } from '../serve.js';

const manifest = {
  templateVersion: 1,
  width: 1080,
  height: 1920,
  cards: [{ file: '01.jpg' }],
} as Manifest;

let close = (): void => {};
afterEach(() => close());

async function start(draw: Draw): Promise<string> {
  const server = renderServer(draw);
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
    const url = await start(
      () =>
        new Promise<Manifest>((resolve) => (finish = () => resolve({ ...manifest, cards: [] }))),
    );
    const first = post(url);
    await expect
      .poll(async () => ((await (await fetch(url)).json()) as { busy: boolean }).busy)
      .toBe(true);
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
