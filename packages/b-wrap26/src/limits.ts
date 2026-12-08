// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { usageHash, type Context } from './context.js';
import { getUsage, monthCount, putUsage, type UsageTable } from './db.js';

const DAY = 24 * 60 * 60 * 1000;
export const STARTS_PER_DAY = 3;

export const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const month = (ms: number): string => day(ms).slice(0, 7);

export type Refusal =
  | { refused: 'made-today'; again: number }
  | { refused: 'too-many-starts'; again: number }
  | { refused: 'monthly-cap' };

/** A wrap or a video: one finished a day, and three tries at it. Admins are not held to this. */
async function daily(ctx: Context, member: string, table: UsageTable): Promise<Refusal | null> {
  if (ctx.config.admins.includes(member)) return null;
  const now = ctx.now();
  const usage = await getUsage(ctx.db, await usageHash(ctx, member), table);
  if (usage?.finished_at && now - usage.finished_at < DAY) {
    return { refused: 'made-today', again: usage.finished_at + DAY };
  }
  if (usage && usage.starts_day === day(now) && usage.starts >= STARTS_PER_DAY) {
    return { refused: 'too-many-starts', again: Date.parse(`${day(now)}T00:00:00Z`) + DAY };
  }
  return null;
}

async function started(ctx: Context, member: string, table: UsageTable): Promise<void> {
  const hash = await usageHash(ctx, member);
  const usage = await getUsage(ctx.db, hash, table);
  const today = day(ctx.now());
  await putUsage(
    ctx.db,
    {
      member_hash: hash,
      starts_day: today,
      starts: usage?.starts_day === today ? usage.starts + 1 : 1,
      finished_at: usage?.finished_at ?? null,
    },
    table,
  );
}

async function finished(ctx: Context, member: string, table: UsageTable): Promise<void> {
  const hash = await usageHash(ctx, member);
  const usage = await getUsage(ctx.db, hash, table);
  await putUsage(
    ctx.db,
    {
      member_hash: hash,
      starts_day: usage?.starts_day ?? day(ctx.now()),
      starts: usage?.starts ?? 1,
      finished_at: ctx.now(),
    },
    table,
  );
}

export async function mayStart(ctx: Context, member: string): Promise<Refusal | null> {
  const refusal = await daily(ctx, member, 'usage');
  if (refusal) return refusal;
  if ((await monthCount(ctx.db, month(ctx.now()))) >= ctx.config.monthlyCap) {
    return { refused: 'monthly-cap' };
  }
  return null;
}

export const mayStartVideo = (ctx: Context, member: string) => daily(ctx, member, 'video_usage');
export const noteStart = (ctx: Context, member: string) => started(ctx, member, 'usage');
export const noteFinish = (ctx: Context, member: string) => finished(ctx, member, 'usage');
export const noteVideoStart = (ctx: Context, member: string) => started(ctx, member, 'video_usage');
export const noteVideoFinish = (ctx: Context, member: string) =>
  finished(ctx, member, 'video_usage');
