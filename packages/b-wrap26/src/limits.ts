// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { usageHash, type Context } from './context.js';
import { getUsage, monthCount, putUsage } from './db.js';

const DAY = 24 * 60 * 60 * 1000;
export const STARTS_PER_DAY = 3;

const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const month = (ms: number): string => day(ms).slice(0, 7);

export type Refusal =
  | { refused: 'made-today'; again: number }
  | { refused: 'too-many-starts'; again: number }
  | { refused: 'monthly-cap' };

export async function mayStart(ctx: Context, member: string): Promise<Refusal | null> {
  const now = ctx.now();
  const usage = await getUsage(ctx.db, await usageHash(ctx, member));
  if (usage?.finished_at && now - usage.finished_at < DAY) {
    return { refused: 'made-today', again: usage.finished_at + DAY };
  }
  if (usage && usage.starts_day === day(now) && usage.starts >= STARTS_PER_DAY) {
    return { refused: 'too-many-starts', again: Date.parse(`${day(now)}T00:00:00Z`) + DAY };
  }
  if ((await monthCount(ctx.db, month(now))) >= ctx.config.monthlyCap) {
    return { refused: 'monthly-cap' };
  }
  return null;
}

export async function noteStart(ctx: Context, member: string): Promise<void> {
  const hash = await usageHash(ctx, member);
  const usage = await getUsage(ctx.db, hash);
  const today = day(ctx.now());
  await putUsage(ctx.db, {
    member_hash: hash,
    starts_day: today,
    starts: usage?.starts_day === today ? usage.starts + 1 : 1,
    finished_at: usage?.finished_at ?? null,
  });
}

export async function noteFinish(ctx: Context, member: string): Promise<void> {
  const hash = await usageHash(ctx, member);
  const usage = await getUsage(ctx.db, hash);
  await putUsage(ctx.db, {
    member_hash: hash,
    starts_day: usage?.starts_day ?? day(ctx.now()),
    starts: usage?.starts ?? 1,
    finished_at: ctx.now(),
  });
}
