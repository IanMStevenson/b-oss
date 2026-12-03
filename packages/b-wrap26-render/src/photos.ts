// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

/** Where blip photos are served from. Nothing else is fetched while drawing. */
export const PHOTO_HOSTS: readonly string[] = [
  'd1zkpmdxaytijy.cloudfront.net',
  'd3ba8mq6xd4ncz.cloudfront.net',
  'd3jf2jipiivcgq.cloudfront.net',
];

const MAX_BYTES = 15 * 1024 * 1024;
const ATTEMPTS = 3;

export interface Photo {
  body: Buffer;
  contentType: string;
}

export function isPhotoUrl(url: string, hosts: readonly string[] = PHOTO_HOSTS): boolean {
  if (!URL.canParse(url)) return false;
  const parsed = new URL(url);
  return parsed.protocol === 'https:' && parsed.port === '' && hosts.includes(parsed.hostname);
}

/** Fetches each photo once, a few at a time. Resolves to null when it cannot be had. */
export function photoStore(
  options: {
    hosts?: readonly string[];
    concurrency?: number;
    retryMs?: number;
    fetchImpl?: typeof fetch;
  } = {},
): (url: string) => Promise<Photo | null> {
  const { hosts = PHOTO_HOSTS, concurrency = 8, retryMs = 500, fetchImpl = fetch } = options;
  const cache = new Map<string, Promise<Photo | null>>();
  const waiting: (() => void)[] = [];
  let free = concurrency;

  async function download(url: string): Promise<Photo | null> {
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        const response = await fetchImpl(url, {
          redirect: 'error',
          signal: AbortSignal.timeout(20_000),
        });
        const contentType = response.headers.get('content-type') ?? '';
        if (response.ok && contentType.startsWith('image/')) {
          const body = Buffer.from(await response.arrayBuffer());
          return body.length <= MAX_BYTES ? { body, contentType } : null;
        }
        // A refusal will not change; a server or rate-limit trouble might.
        if (response.status < 500 && response.status !== 429) return null;
      } catch {
        // Network trouble or a time-out: try again.
      }
      if (attempt < ATTEMPTS) await new Promise((r) => setTimeout(r, retryMs * attempt));
    }
    return null;
  }

  async function queued(url: string): Promise<Photo | null> {
    if (free > 0) free--;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await download(url);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  }

  return (url) => {
    if (!isPhotoUrl(url, hosts)) return Promise.resolve(null);
    let found = cache.get(url);
    if (!found) {
      found = queued(url);
      cache.set(url, found);
    }
    return found;
  };
}
