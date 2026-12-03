// @vitest-environment jsdom
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it } from 'vitest';
import { replaceRootPath } from '../startPath.js';

const at = () => window.location.pathname + window.location.search + window.location.hash;

describe('replaceRootPath', () => {
  it('rewrites / to /browse without adding a history entry, keeping query and hash', () => {
    window.history.replaceState({}, '', '/?a=1#b');
    const length = window.history.length;
    replaceRootPath();
    expect(at()).toBe('/browse?a=1#b');
    expect(window.history.length).toBe(length);
  });

  it('leaves any other path alone', () => {
    window.history.replaceState({}, '', '/entry/5');
    replaceRootPath();
    expect(at()).toBe('/entry/5');
  });
});
