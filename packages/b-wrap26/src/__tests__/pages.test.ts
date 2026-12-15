// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The static files behind the pages.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { FOOTER_NOTICE } from '../brand.js';

const web = (file: string): string =>
  fileURLToPath(new URL(`../../web/${file}`, import.meta.url).href);

describe('the static pages', () => {
  it('has the example cards the welcome screen shows', () => {
    for (const name of ['days', 'views', 'blip']) {
      expect(existsSync(web(`examples/${name}.jpg`))).toBe(true);
    }
  });

  it('has Contact in the footer', () => {
    expect(readFileSync(web('index.html'), 'utf8')).toContain('<a href="#contact">Contact</a>');
  });

  it('lets the pages post to Web3Forms and nowhere else', () => {
    const headers = readFileSync(web('_headers'), 'utf8');
    expect(headers).toContain("connect-src 'self' https://api.web3forms.com");
    expect(headers.match(/connect-src[^\n]*/)?.[0]).not.toMatch(/\*/);
  });

  it('has no GitHub link in the footer', () => {
    expect(readFileSync(web('index.html'), 'utf8')).not.toContain('github.com');
  });

  it('says in the footer that it is an experimental project from Blipfoto, and nothing about b-oss', () => {
    const html = readFileSync(web('index.html'), 'utf8').replace(/\s+/g, ' ');
    expect(html).toContain(FOOTER_NOTICE);
    expect(html).not.toMatch(/b-oss|unofficial/i);
  });

  it("uses Blipfoto's own icons, not the b-oss one", () => {
    const html = readFileSync(web('index.html'), 'utf8');
    expect(html).toContain('href="/favicon.ico"');
    expect(html).toContain('href="/apple-touch-icon.png"');
    expect(html).not.toContain('href="/icon.png"');
    expect(existsSync(web('favicon.ico'))).toBe(true);
    expect(existsSync(web('apple-touch-icon.png'))).toBe(true);
  });
});
