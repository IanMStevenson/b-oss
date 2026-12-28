// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { dropToken, type Context } from './context.js';
import {
  deleteInvite,
  deleteJob,
  deleteOtherVideos,
  deleteShare,
  deleteWrap,
  getJob,
  getWrap,
} from './db.js';
import { rawPrefix, wrapPrefix } from './files.js';

/** Stops a wrap being made and removes what was read. A finished wrap stays. */
export async function forgetJob(ctx: Context, member: string): Promise<void> {
  const job = await getJob(ctx.db, member);
  await deleteJob(ctx.db, member);
  await dropToken(ctx, member);
  if (!job) return;
  await ctx.files.deletePrefix(rawPrefix(job.id));
  await ctx.files.deletePrefix(wrapPrefix(job.id));
}

/** Everything held about a member's wrap. The usage count stays, so limits are not reset. */
export async function forgetMember(ctx: Context, member: string): Promise<void> {
  const wrap = await getWrap(ctx.db, member);
  await deleteInvite(ctx.db, member);
  await deleteShare(ctx.db, member);
  await deleteOtherVideos(ctx.db, member);
  await deleteWrap(ctx.db, member);
  await forgetJob(ctx, member);
  if (wrap) await ctx.files.deletePrefix(wrapPrefix(wrap.id));
}
