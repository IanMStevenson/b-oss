// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// What the app's pages and the share page say about who stands behind b-wrap26: the logo in the top
// bar and the footer line. One copy, used by the web pages (index.html is checked against it in the
// tests) and by the server-rendered share page.

import { BLIPFOTO_LOGO } from '@b-oss/b-wrap26-core';

export const BLIPFOTO_URL = 'https://www.blipfoto.com/';

/** The Blipfoto logo, pure white on the dark bar, linking to the Blipfoto website. */
export const logoLink = `<a class="blipfoto" href="${BLIPFOTO_URL}" target="_blank" rel="noopener" aria-label="Blipfoto">${BLIPFOTO_LOGO}</a>`;

/** The product name beside the logo, linking to the app's home. */
export const productLink = (href: string): string => `<a class="brand" href="${href}">b-wrap26</a>`;

export const FOOTER_NOTICE =
  'b-wrap26 is an official Blipfoto experiment, built and run by Blipfuture CIC. Available until 31 March 2027.';
