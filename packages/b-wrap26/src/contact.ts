// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The Contact page's messages (b-oss#1161): checked here, then handed to the maintainer's inbox.
// Nothing of what is written is logged or kept.

import type { Context } from './context.js';
import { getUsage, putUsage } from './db.js';
import { hmac } from './crypto.js';
import { day } from './limits.js';

export const MAX_NAME = 100;
export const MAX_EMAIL = 200;
export const MAX_MESSAGE = 4000;
/** Messages one address may send in a UTC day. */
export const MESSAGES_PER_DAY = 5;
/** Anything larger than this is not a message from our page. */
const MAX_BODY = 16 * 1024;

export interface Message {
  name: string;
  email: string;
  message: string;
}

/** Hands a message to the maintainer. Resolves false if it could not be delivered. */
export type Deliver = (message: Message) => Promise<boolean>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() !== '' && value.trim().length <= max
    ? value.trim()
    : null;

export type Outcome = 'sent' | 'bad-request' | 'too-many' | 'unavailable';

/** Whether `ip` has used up its messages for today; if not, counts this one. */
async function allowed(ctx: Context, ip: string): Promise<boolean> {
  const hash = await hmac(ctx.config.signingKey, `contact.${ip}`);
  const today = day(ctx.now());
  const usage = await getUsage(ctx.db, hash);
  if (usage?.starts_day === today && usage.starts >= MESSAGES_PER_DAY) return false;
  await putUsage(ctx.db, {
    member_hash: hash,
    starts_day: today,
    starts: usage?.starts_day === today ? usage.starts + 1 : 1,
    finished_at: null,
  });
  return true;
}

export async function receive(ctx: Context, request: Request): Promise<Outcome> {
  const raw = await request.text().catch(() => '');
  if (raw.length > MAX_BODY) return 'bad-request';
  let body: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>;
  } catch {
    // Not JSON: refused below.
  }
  if (!body) return 'bad-request';
  // A person never sees this field; a bot fills it in. It is told all is well and nothing is sent.
  if (typeof body['website'] === 'string' && body['website'] !== '') return 'sent';
  const name = text(body['name'], MAX_NAME);
  const email = text(body['email'], MAX_EMAIL);
  const message = text(body['message'], MAX_MESSAGE);
  if (!name || !email || !message || !EMAIL.test(email)) return 'bad-request';
  if (!ctx.deliver) return 'unavailable';
  // Without the address there is nothing to count by, so those share one allowance.
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  if (!(await allowed(ctx, ip))) return 'too-many';
  try {
    return (await ctx.deliver({ name, email, message })) ? 'sent' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

/** Delivery through Web3Forms, the account the project website's contact form uses. The key is a
 * Worker secret. Only the status is ever logged. */
export function web3forms(key: string, send: typeof fetch = fetch): Deliver {
  return async ({ name, email, message }) => {
    const response = await send('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: key,
        subject: 'New message from b-wrap26',
        from_name: 'b-wrap26',
        name,
        email,
        message,
      }),
    });
    if (!response.ok) console.warn('[b-wrap26] a message was not delivered', response.status);
    return response.ok;
  };
}
