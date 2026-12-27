// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Every fifteen minutes: end tokens nothing is waiting on, give up on wraps that have gone silent,
// and after the closing date remove everything.

import { CLOSES_AT, dropToken, type Context } from './context.js';
import {
  allTokens,
  allWraps,
  deleteInvitesBefore,
  deletePlainAccounts,
  strayTokens,
  unfinishedSince,
  unfinishedVideosSince,
  wipe,
} from './db.js';
import { wrapPrefix } from './files.js';
import { INVITE_MS } from './invite.js';
import { failJob } from './job.js';
import { failVideo } from './video-job.js';

const CONSENT_MS = 60 * 60 * 1000;
/** A run that has written nothing for this long, and is not due to wake later, is dead. A healthy
 * one writes before every wait, and one step with all its retries takes little over an hour. */
const SILENT_MS = 3 * 60 * 60 * 1000;

export async function sweep(ctx: Context): Promise<void> {
  const now = ctx.now();
  if (now >= CLOSES_AT) {
    for (const row of await allTokens(ctx.db)) await dropToken(ctx, row.member);
    for (const wrap of await allWraps(ctx.db)) await ctx.files.deletePrefix(wrapPrefix(wrap.id));
    await ctx.files.deletePrefix('raw/');
    await ctx.files.deletePrefix('wraps/');
    await wipe(ctx.db);
    return;
  }
  for (const job of await unfinishedSince(ctx.db, now - SILENT_MS)) {
    await failJob(ctx, job.id, job.member, 'internal');
  }
  for (const job of await unfinishedVideosSince(ctx.db, now - SILENT_MS)) {
    await failVideo(ctx, job.id, job.member, 'internal');
  }
  for (const row of await strayTokens(ctx.db, now - CONSENT_MS)) await dropToken(ctx, row.member);
  await deletePlainAccounts(ctx.db);
  await deleteInvitesBefore(ctx.db, now - INVITE_MS);
}
