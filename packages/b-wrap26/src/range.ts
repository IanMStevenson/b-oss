// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Serving a stored file in parts. Safari on iOS will not play a video from a server that cannot.

import type { Files } from './files.js';

type Part = { from: number; to: number } | 'whole' | 'unsatisfiable';

/** The one range asked for. Anything else, several ranges included, gets the whole file, as HTTP
 * allows. */
export function rangeOf(header: string | null, size: number): Part {
  const asked = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  const [, start = '', end = ''] = asked ?? [];
  if (!asked || (!start && !end)) return 'whole';
  if (!start) {
    // The last so many bytes.
    const length = Math.min(Number(end), size);
    return length > 0 ? { from: size - length, to: size - 1 } : 'unsatisfiable';
  }
  const from = Number(start);
  const to = end ? Math.min(Number(end), size - 1) : size - 1;
  if (end && Number(end) < from) return 'whole';
  return from < size ? { from, to } : 'unsatisfiable';
}

/** The video at `key`, or the part of it asked for; null if there is none. */
export async function serveVideo(
  files: Files,
  key: string,
  request: Request,
  headers: Record<string, string>,
): Promise<Response | null> {
  const size = await files.size(key);
  if (size === null) return null;
  const base = { ...headers, 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes' };
  const part = rangeOf(request.headers.get('Range'), size);
  if (part === 'unsatisfiable') {
    return new Response(null, {
      status: 416,
      headers: { ...base, 'Content-Range': `bytes */${size}` },
    });
  }
  const { from, to } = part === 'whole' ? { from: 0, to: size - 1 } : part;
  const length = to - from + 1;
  const sent = {
    ...base,
    'Content-Length': String(length),
    ...(part === 'whole' ? {} : { 'Content-Range': `bytes ${from}-${to}/${size}` }),
  };
  const status = part === 'whole' ? 200 : 206;
  if (request.method === 'HEAD') return new Response(null, { status, headers: sent });
  const body = await files.slice(key, from, length);
  return body ? new Response(body, { status, headers: sent }) : null;
}
