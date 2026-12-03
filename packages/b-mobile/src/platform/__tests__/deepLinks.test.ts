// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// §19 layer 1 — the deep-link surface is `appUrlOpen` alone, cold start included (b-oss#1102).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { onAppUrlOpen } from '../deepLinks.js';

let isNative = true;
const remove = vi.fn();
const addListener = vi.fn((_name: string, cb: (e: { url: string }) => void) => {
  cb({ url: 'bmobile://entry/123' });
  return Promise.resolve({ remove });
});

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => isNative },
}));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: (name: string, cb: (e: { url: string }) => void) => addListener(name, cb),
  },
}));

afterEach(() => {
  vi.clearAllMocks();
  isNative = true;
});

describe('onAppUrlOpen', () => {
  it('does nothing on web', () => {
    isNative = false;
    onAppUrlOpen(vi.fn())();
    expect(addListener).not.toHaveBeenCalled();
  });

  it('passes each URL to the handler and removes the listener when disposed', async () => {
    const handler = vi.fn();
    const dispose = onAppUrlOpen(handler);
    await Promise.resolve();
    await Promise.resolve();
    expect(addListener).toHaveBeenCalledWith('appUrlOpen', expect.any(Function));
    expect(handler).toHaveBeenCalledExactlyOnceWith('bmobile://entry/123');
    dispose();
    expect(remove).toHaveBeenCalledOnce();
  });
});
