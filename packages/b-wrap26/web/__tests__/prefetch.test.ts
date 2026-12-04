// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it } from 'vitest';

import { fetched } from '../prefetch.js';

const file = (n: number) => Promise.resolve(new File([String(n)], `${n}.jpg`));
const settled = () => new Promise((resolve) => setTimeout(resolve));

describe('fetched', () => {
  it('has files in hand only once all asked for have arrived, fetching each once', async () => {
    const store = fetched();
    let asked = 0;
    const get = (n: number) => (asked++, file(n));
    store.want('w1', [1, 2], get, () => {});
    expect(store.take([1, 2])).toBeNull();
    await settled();
    store.want('w1', [1, 2], get, () => {});
    expect(store.take([2, 1])?.map((f) => f.name)).toEqual(['2.jpg', '1.jpg']);
    expect(asked).toBe(2);
    store.want('w2', [], get, () => {});
    expect(store.take([1])).toBeNull();
  });

  it('asks again for one that failed', async () => {
    const store = fetched();
    const told: boolean[] = [];
    const done = (_: number, ok: boolean) => told.push(ok);
    store.want('w', [1], () => Promise.reject(new Error('net')), done);
    await settled();
    store.want('w', [1], file, done);
    await settled();
    expect(told).toEqual([false, true]);
    expect(store.take([1])).toHaveLength(1);
  });
});
