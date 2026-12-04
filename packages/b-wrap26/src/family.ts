// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The b-oss website's own header links, used by the app's pages and by shared pages. Keep in step
// with packages/b-site/src/components/Header.astro, where "b-oss" is called "Home".

const SITE: [label: string, path: string][] = [
  ['b-oss', ''],
  ['b-ark', 'b-ark'],
  ['b-mobile', 'b-mobile'],
  ['b-api', 'b-api'],
  ['Status', 'status'],
  ['About', 'about'],
  ['Contact', 'contact'],
];

export const familyLinks = SITE.map(
  ([label, path]) =>
    `<a href="https://b-oss.dev/${path}" target="_blank" rel="noopener">${label}</a>`,
).join('');
