// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The pages a link leads to, written by the Worker so that link previews can be read from them.

import type { RenderedCard } from '@b-oss/b-wrap26-core';

import { bars, deck, makeYourOwn } from './deck.js';
import { FOOTER_NOTICE, logoLink, productLink } from './brand.js';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

function page(title: string, main: string, extra = '', body = 'viewing'): string {
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#212121">
<title>${esc(title)}</title>
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/app.css">
${extra}</head>
<body class="${body}">
<header><div id="bar">${logoLink}${productLink('/')}</div></header>
<main>${main}</main>
<footer>
<p>${FOOTER_NOTICE}</p>
<p class="links"><a href="/#about">About and privacy</a> · <a href="/">Make your own</a></p>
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
  // The first card is there without scripts; the viewer takes over the same element. Its arrows
  // wait for the viewer.
  const stage = `${bars(cards.length, 0)}<img src="${first}" alt="${esc(cards[0]?.alt ?? title)}">`;
  return page(
    title,
    `<h1 class="unseen">${esc(title)}</h1>
<div id="viewer" data-id="${esc(id)}">${deck(stage, { previous: false, next: false }, makeYourOwn)}</div>`,
    `${preview}<meta name="twitter:card" content="summary_large_image">
<script type="module" src="/share.js"></script>
`,
    'viewing shared',
  );
}

const message = (text: string): string =>
  page('Blipfoto Wrap26', `<h1>${text}</h1><p><a class="button go" href="/">Make your own</a></p>`);

/** The same page for every reason, so that it says nothing about whether a link ever existed. */
export const unavailablePage = (): string =>
  message("This wrap isn't available. The owner may have turned the link off, or it has expired.");

export const closedPage = (): string =>
  page(
    'Blipfoto Wrap26',
    '<h1>Blipfoto Wrap26 has closed.</h1><p>Stored wraps have been deleted.</p>',
  );
