// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// What several screens share.

import type { AdminStats } from '../src/measures.js';
import { esc } from './html.js';

/** What the member is doing on a screen, kept while the figures behind it are refreshed. */
export type AdminRange = '14' | '30' | 'all';

export interface Local {
  card: number;
  /** Sign-in is offered on the welcome page: until launch, only once its heading has been tapped. */
  unlocked: boolean;
  chosen: Set<number>;
  /** The tick on "Create link". */
  understood: boolean;
  /** The tick on "Include my video". */
  /** This device can hand a video to other apps. */
  canShareVideo: boolean;
  /** The video is fetched before the tap that shares it: a browser only allows sharing straight
   * after one, and fetching can take longer than that. */
  videoFile: 'getting' | 'ready' | 'failed' | null;
  /** The card images fetched for sharing, by number; likewise. */
  cardFiles: Set<number>;
  /** undefined: still asking. null: could not be had. */
  unread: number | null | undefined;
  /** The total changed between showing the page and pressing Continue. */
  recounted: boolean;
  /** Work under way: buttons that would start more of it are disabled. */
  busy: string | null;
  /** Why the last thing asked for did not happen, or what did. */
  failure: string | null;
  canShare: boolean;
  canShareLink: boolean;
  canCopy: boolean;
  /** This site's own address. */
  origin: string;
  /** A wrap has been seen being made on this visit, so its owner is not just coming back. */
  watched: boolean;
  /** The admin screen's counts: undefined while asking, null when there are none to show. */
  admin: AdminStats | null | undefined;
  range: AdminRange;
  /** The Contact form: not yet sent, being sent, or sent. */
  contact: 'form' | 'sending' | 'sent';
}

export const row = (...items: string[]): string => `<div class="row">${items.join('')}</div>`;

export const back = (href = '#ready'): string => `<a class="button back" href="${href}">‹ Back</a>`;

/** A page's title with Back beside it. */
export const titled = (title: string, href?: string): string =>
  `<div class="titled">${back(href)}<h1>${title}</h1></div>`;

export const progress = (local: Local): string => {
  const said = local.busy ?? local.failure;
  return said ? `<p role="status">${esc(said)}</p>` : '';
};
