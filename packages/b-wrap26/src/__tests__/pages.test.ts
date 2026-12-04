// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The static files behind the pages.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const web = (file: string): string =>
  fileURLToPath(new URL(`../../web/${file}`, import.meta.url).href);

describe('the static pages', () => {
  it('has the example cards the welcome screen shows', () => {
    for (const name of ['days', 'views', 'blip']) {
      expect(existsSync(web(`examples/${name}.jpg`))).toBe(true);
    }
  });

  it('has no GitHub link in the footer', () => {
    expect(readFileSync(web('index.html'), 'utf8')).not.toContain('github.com');
  });
});
