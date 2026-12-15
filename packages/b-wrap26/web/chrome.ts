// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The dark top bar with the Blipfoto logo, and the menu that holds the same links on a phone.

import { logoLink, productLink } from '../src/brand.js';
import { button, esc } from './html.js';
import type { Screen } from './screen.js';

export function header(screen: Screen): { bar: string; drawer: string } {
  const status = 'status' in screen ? screen.status : null;
  const mine = status?.wrap ? '<a href="#ready">My wrap</a>' : '';
  const out = status ? button('Sign out', 'sign-out') : '';
  return {
    bar: `${logoLink}${productLink(status ? '#ready' : '/')}<nav class="links">${mine}<a href="#about">About</a><a href="#contact">Contact</a>${out}</nav><button class="burger" data-act="menu" aria-label="Menu">☰</button>`,
    drawer: `<div class="top"><b>Blipfoto Wrap26</b>${status ? esc(status.username) : 'not signed in'}</div>${mine}<a href="#about">About and privacy</a><a href="#contact">Contact</a>${out}`,
  };
}
