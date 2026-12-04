// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The green bar and menu that place b-wrap26 in the b-oss family.

import { familyLinks } from '../src/family.js';
import { button, esc } from './html.js';
import type { Screen } from './screen.js';

export function header(screen: Screen): { bar: string; drawer: string } {
  const status = 'status' in screen ? screen.status : null;
  const mine = status?.wrap ? '<a href="#ready">My wrap</a>' : '';
  const out = status ? button('Sign out', 'sign-out') : '';
  return {
    bar: `<a class="brand" href="${status ? '#ready' : '/'}">b-wrap26</a><nav class="family">${familyLinks}${out}</nav><button class="burger" data-act="menu" aria-label="Menu">☰</button>`,
    drawer: `<div class="top"><b>b-wrap26</b>${status ? esc(status.username) : 'not signed in'}</div>${mine}<a href="#about">About and privacy</a>${out}<h3>More from b-oss</h3>${familyLinks}`,
  };
}
