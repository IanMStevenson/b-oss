#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Draws a wrap from a file of figures: what the container runs, and how to try it by hand.

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

import type { WrapStats } from '@b-oss/b-wrap26-core';

import { renderCards } from './render.js';
import { renderServer } from './serve.js';
import { makeVideo } from './video.js';

const { values } = parseArgs({
  options: {
    /** Run as a service on this port instead. */
    serve: { type: 'string' },
    /** The address to serve on; every interface when left out, as a container needs. */
    host: { type: 'string' },
    stats: { type: 'string' },
    out: { type: 'string' },
    video: { type: 'boolean', default: false },
    /** Card numbers for the video, e.g. 1,2,5; every card when left out. */
    cards: { type: 'string' },
  },
});

async function drawFiles(): Promise<void> {
  if (!values.stats || !values.out) {
    console.error(
      'usage: --serve <port> | --stats <figures.json> --out <dir> [--video [--cards 1,2,5]]',
    );
    process.exit(2);
  }

  const stats = JSON.parse(await readFile(values.stats, 'utf8')) as WrapStats;
  let started = Date.now();
  const manifest = await renderCards(stats, values.out);
  await writeFile(join(values.out, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const seconds = (): number => (Date.now() - started) / 1000;
  console.log(`${manifest.cards.length} cards in ${seconds()}s`);

  if (values.video) {
    const wanted = values.cards?.split(',').map(Number);
    const chosen = wanted
      ? wanted.map((n) => {
          const card = manifest.cards[n - 1];
          if (!card) throw new Error(`There is no card ${n}`);
          return card;
        })
      : manifest.cards;
    started = Date.now();
    await makeVideo(
      chosen.map((c) => join(values.out ?? '', c.file)),
      join(values.out, 'wrapped.mp4'),
    );
    console.log(`video of ${chosen.length} cards in ${seconds()}s`);
  }
}

if (values.serve) {
  // As the container's first process, Node ignores a request to stop unless it is handled.
  process.once('SIGTERM', () => process.exit(0));
  renderServer().listen(Number(values.serve), values.host);
} else await drawFiles();
