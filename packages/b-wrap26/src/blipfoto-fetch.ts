// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// How the Worker reaches the Blipfoto API: no request is waited for indefinitely.

import type { FetchImpl } from '@b-oss/b-api';

export const BLIPFOTO_TIMEOUT_MS = 30_000;

/** The body is read here too, so that an answer which stalls part way fails as the request would,
 * and `b-api` reports it as a network error. */
export const blipfotoFetch: FetchImpl = async (input, init) => {
  const response = await fetch(input, {
    ...init,
    signal: AbortSignal.timeout(BLIPFOTO_TIMEOUT_MS),
  });
  const body = await response.arrayBuffer();
  return new Response(body.byteLength ? body : null, response);
};

export async function blipfotoPhoto(url: string): Promise<ArrayBuffer | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(BLIPFOTO_TIMEOUT_MS) });
    return response.ok ? await response.arrayBuffer() : null;
  } catch {
    return null;
  }
}
