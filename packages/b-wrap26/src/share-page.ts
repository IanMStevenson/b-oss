// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The pages a link leads to, written by the Worker so that link previews can be read from them.

import type { RenderedCard } from '@b-oss/b-wrap26-core';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

const FAMILY = [
  ['b-oss home', 'https://b-oss.dev/'],
  ['b-mobile', 'https://b-oss.dev/b-mobile'],
  ['b-ark', 'https://b-oss.dev/b-ark'],
  ['Blipfoto status', 'https://b-oss.dev/status'],
]
  .map(([label, href]) => `<a href="${href}" target="_blank" rel="noopener">${label}</a>`)
  .join('');

function page(title: string, main: string, extra = ''): string {
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#1f4d3a">
<title>${esc(title)}</title>
<link rel="icon" href="/icon.png">
<link rel="stylesheet" href="/app.css">
${extra}</head>
<body class="viewing">
<header><div id="bar"><a class="brand" href="/"><img src="/icon.png" alt="b-oss">b-wrap26</a><nav class="family">${FAMILY}</nav></div></header>
<main>${main}</main>
<footer>
<p>b-wrap26 is an unofficial service, not run or endorsed by Blipfoto. Available until 31 March 2027.</p>
<p>&copy; b-oss : open-source tools for Blipfoto users</p>
<p class="more">${FAMILY}</p>
<p><a href="/#about">About and privacy</a> · <a href="https://b-oss.dev/" target="_blank" rel="noopener">b-oss.dev</a> · <a href="/">Make your own</a></p>
</footer>
</body>
</html>`;
}

export function sharedPage(
  origin: string,
  id: string,
  username: string,
  cards: RenderedCard[],
): string {
  const title = `${username}'s 2026 on Blipfoto`;
  const first = `/s/${id}/cards/1`;
  const preview = [
    ['og:type', 'website'],
    ['og:title', title],
    ['og:url', `${origin}/s/${id}`],
    ['og:image', `${origin}${first}`],
  ]
    .map(([name = '', value = '']) => `<meta property="${name}" content="${esc(value)}">\n`)
    .join('');
  // The first card is there without scripts; the viewer takes over the same element.
  return page(
    title,
    `<h1>${esc(title)}</h1>
<div id="viewer" data-id="${esc(id)}"><div class="stage"><img src="${first}" alt="${esc(cards[0]?.alt ?? title)}"></div></div>
<p><a class="button go" href="/">Make your own</a></p>`,
    `${preview}<meta name="twitter:card" content="summary_large_image">
<script type="module" src="/share.js"></script>
`,
  );
}

const message = (text: string): string =>
  page('b-wrap26', `<h1>${text}</h1><p><a class="button go" href="/">Make your own</a></p>`);

/** The same page for every reason, so that it says nothing about whether a link ever existed. */
export const unavailablePage = (): string =>
  message("This wrap isn't available. The owner may have turned the link off, or it has expired.");

export const closedPage = (): string =>
  page('b-wrap26', '<h1>b-wrap26 has closed.</h1><p>Stored wraps have been deleted.</p>');
