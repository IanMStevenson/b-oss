// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { mostCommon } from './count.js';
import { STOP_WORDS } from './stop-words.js';
import type { EntryFacts, Words } from './types.js';

/** Removes the BBCode tags Blipfoto renders, and web addresses, leaving the written words. */
export function plainText(description: string): string {
  return description
    .replace(/\[\/?(?:b|i|u|s|url|email)(?:=[^\]]*)?\]/gi, ' ')
    .replace(/(?:https?:\/\/|www\.)\S+/gi, ' ')
    .trim();
}

function tokens(text: string): string[] {
  const found =
    text
      .toLowerCase()
      .replaceAll('’', "'")
      .match(/\p{L}[\p{L}']+/gu) ?? [];
  return found.map((w) => w.replace(/^'+|'+$/g, '').replace(/'s$/, ''));
}

export function wordStats(username: string, entries: EntryFacts[]): Words | null {
  const counted: string[] = [];
  let total = 0;
  let longest: Words['longest'] = null;
  const own = username.toLowerCase();
  for (const entry of entries) {
    const written = tokens(entry.description);
    total += written.length;
    if (written.length > 0 && (!longest || written.length > longest.words)) {
      longest = { entryId: entry.id, words: written.length };
    }
    for (const word of [...tokens(entry.title), ...written]) {
      if (word.length > 2 && !STOP_WORDS.has(word) && word !== own) counted.push(word);
    }
  }
  if (total === 0 && counted.length === 0) return null;
  return { top: mostCommon(counted).slice(0, 14), total, longest };
}
