// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it } from 'vitest';

import { unlocker } from '../unlock.js';

const memory = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
};

const tap = (testers: ReturnType<typeof unlocker>, times: number) =>
  Array.from({ length: times }, () => testers.knock());

describe('unlocker', () => {
  it('unlocks on the tenth tap and remembers it', () => {
    const store = memory();
    const testers = unlocker(() => store);
    expect(tap(testers, 9)).not.toContain(true);
    expect(testers.unlocked()).toBe(false);
    expect(testers.knock()).toBe(true);
    expect(unlocker(() => store).unlocked()).toBe(true);
  });

  it('still unlocks the visit where storage is blocked', () => {
    const testers = unlocker(() => {
      throw new Error('blocked');
    });
    expect(testers.unlocked()).toBe(false);
    expect(tap(testers, 10).at(-1)).toBe(true);
  });
});
