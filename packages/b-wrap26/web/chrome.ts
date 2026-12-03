// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The green bar and menu that place b-wrap26 in the b-oss family.

import { button, esc } from './html.js';
import type { Screen } from './screen.js';

const FAMILY: [string, string][] = [
  ['b-oss home', 'https://b-oss.dev/'],
  ['b-mobile', 'https://b-oss.dev/b-mobile'],
  ['b-ark', 'https://b-oss.dev/b-ark'],
  ['Blipfoto status', 'https://b-oss.dev/status'],
];

const links = FAMILY.map(
  ([label, href]) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`,
).join('');

export function header(screen: Screen): { bar: string; drawer: string } {
  const status = 'status' in screen ? screen.status : null;
  const mine = status?.wrap ? '<a href="#ready">My wrap</a>' : '';
  const out = status ? button('Sign out', 'sign-out') : '';
  return {
    bar: `<a class="brand" href="${status ? '#ready' : '/'}"><img src="/icon.png" alt="b-oss">b-wrap26</a><nav class="family">${links}${out}</nav><button class="burger" data-act="menu" aria-label="Menu">☰</button>`,
    drawer: `<div class="top"><b>b-wrap26</b>${status ? esc(status.username) : 'not signed in'}</div>${mine}<a href="#about">About and privacy</a>${out}<h3>More from b-oss</h3>${links}`,
  };
}
