// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { mostCommon } from './count.js';
import type { EntryFacts, Kit } from './types.js';

const MAKER =
  /^(Apple|Canon|NIKON CORPORATION|Nikon|SONY|Sony|FUJIFILM|OLYMPUS[^ ]*|Panasonic|samsung|Google)\s+/;

/** Camera habits, from the blips that still carry camera details. Null below five of them. */
export function kitStats(entries: EntryFacts[]): Kit | null {
  const shots = entries.filter((e) => e.camera.camera);
  if (shots.length < 5) return null;
  const usual = (pick: (e: EntryFacts) => string | undefined): string | null =>
    mostCommon(shots.map(pick).filter((v): v is string => Boolean(v)))[0]?.[0] ?? null;
  const exposures = shots
    .filter((e) => /^\d+$/.test(e.camera.iso ?? ''))
    .map((e) => ({ iso: Number(e.camera.iso), entryId: e.id }));
  const sorted = exposures.map((x) => x.iso).sort((a, b) => a - b);
  const highestIso = exposures.reduce<Kit['highestIso']>(
    (best, x) => (!best || x.iso > best.iso ? x : best),
    null,
  );
  return {
    withDetails: shots.length,
    cameras: mostCommon(shots.map((e) => (e.camera.camera ?? '').replace(MAKER, ''))).slice(0, 4),
    aperture: usual((e) => e.camera.aperture),
    shutter: usual((e) => e.camera.shutter),
    iso: sorted[Math.floor(sorted.length / 2)] ?? null,
    highestIso,
  };
}
