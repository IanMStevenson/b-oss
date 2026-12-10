// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it } from 'vitest';

import { OPENS_AT, unlocker } from '../unlock.js';

const memory = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
};

const before = () => OPENS_AT - 1;

const tap = (testers: ReturnType<typeof unlocker>, times: number) =>
  Array.from({ length: times }, () => testers.knock());

describe('unlocker', () => {
  it('opens to everyone at 7am UK time on 18 December', () => {
    expect(OPENS_AT).toBe(Date.UTC(2026, 11, 18, 7));
    expect(unlocker(memory, before).unlocked()).toBe(false);
    expect(unlocker(memory, () => OPENS_AT).unlocked()).toBe(true);
  });

  it('unlocks on the tenth tap and remembers it', () => {
    const store = memory();
    const testers = unlocker(() => store, before);
    expect(tap(testers, 9)).not.toContain(true);
    expect(testers.unlocked()).toBe(false);
    expect(testers.knock()).toBe(true);
    expect(unlocker(() => store, before).unlocked()).toBe(true);
  });

  it('still unlocks the visit where storage is blocked', () => {
    const testers = unlocker(() => {
      throw new Error('blocked');
    }, before);
    expect(testers.unlocked()).toBe(false);
    expect(tap(testers, 10).at(-1)).toBe(true);
  });
});
