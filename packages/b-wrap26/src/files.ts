// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The private files, behind the little of R2 that is used.

export interface Files {
  put(key: string, body: string | Uint8Array, contentType: string): Promise<void>;
  get(key: string): Promise<ArrayBuffer | null>;
  size(key: string): Promise<number | null>;
  /** `length` bytes from `offset`, both within the file's size. */
  slice(key: string, offset: number, length: number): Promise<ArrayBuffer | null>;
  deletePrefix(prefix: string): Promise<void>;
}

export const rawPrefix = (jobId: string): string => `raw/${jobId}/`;
export const wrapPrefix = (wrapId: string): string => `wraps/${wrapId}/`;

export const videoKey = (wrapId: string, videoId: string): string =>
  `${wrapPrefix(wrapId)}video-${videoId}.mp4`;

export const putJson = (files: Files, key: string, value: unknown): Promise<void> =>
  files.put(key, JSON.stringify(value), 'application/json');

export async function getJson<T>(files: Files, key: string): Promise<T | null> {
  const found = await files.get(key);
  return found ? (JSON.parse(new TextDecoder().decode(found)) as T) : null;
}

export function r2Files(bucket: R2Bucket): Files {
  return {
    async put(key, body, contentType) {
      await bucket.put(key, body, { httpMetadata: { contentType } });
    },
    async get(key) {
      const found = await bucket.get(key);
      return found ? found.arrayBuffer() : null;
    },
    async size(key) {
      return (await bucket.head(key))?.size ?? null;
    },
    async slice(key, offset, length) {
      const found = await bucket.get(key, { range: { offset, length } });
      return found ? found.arrayBuffer() : null;
    },
    async deletePrefix(prefix) {
      let cursor: string | undefined;
      do {
        const page = await bucket.list({ prefix, cursor });
        if (page.objects.length) await bucket.delete(page.objects.map((o) => o.key));
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
    },
  };
}
