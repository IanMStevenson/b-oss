// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { execFile } from 'node:child_process';
import { rename, rm } from 'node:fs/promises';
import { promisify } from 'node:util';

import { FADE_SECONDS, SECONDS_PER_CARD, videoSeconds } from '@b-oss/b-wrap26-core';

export { FADE_SECONDS, SECONDS_PER_CARD, videoSeconds };

const FPS = 30;
/** Inside the ten minutes the service allows a step and a drawing slot. */
const MOST_ENCODING_MS = 8 * 60_000;

/** ffmpeg arguments for a silent portrait MP4: each card held, cross-fading into the next. The
 * silent audio track is there because some places refuse video without one. */
export function videoArgs(images: string[], output: string): string[] {
  if (images.length === 0) throw new Error('A video needs at least one card');
  const inputs = images.flatMap((image) => [
    '-loop',
    '1',
    '-framerate',
    String(FPS),
    '-t',
    String(SECONDS_PER_CARD + FADE_SECONDS),
    '-i',
    image,
  ]);
  const filters = images.map((_, i) => `[${i}:v]scale=1080:1920,format=yuv420p,setsar=1[v${i}]`);
  let last = 'v0';
  for (let i = 1; i < images.length; i++) {
    filters.push(
      `[${last}][v${i}]xfade=transition=fade:duration=${FADE_SECONDS}:offset=${i * SECONDS_PER_CARD}[x${i}]`,
    );
    last = `x${i}`;
  }
  return [
    '-y',
    '-loglevel',
    'error',
    ...inputs,
    '-f',
    'lavfi',
    '-i',
    'anullsrc=r=44100:cl=stereo',
    '-filter_complex',
    filters.join(';'),
    '-map',
    `[${last}]`,
    '-map',
    `${images.length}:a`,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-r',
    String(FPS),
    '-c:a',
    'aac',
    '-t',
    String(videoSeconds(images.length)),
    '-movflags',
    '+faststart',
    '-f',
    'mp4',
    output,
  ];
}

export async function makeVideo(images: string[], output: string): Promise<void> {
  const unfinished = `${output}.tmp`;
  try {
    await promisify(execFile)('ffmpeg', videoArgs(images, unfinished), {
      timeout: MOST_ENCODING_MS,
    });
    await rename(unfinished, output);
  } finally {
    await rm(unfinished, { force: true });
  }
}
