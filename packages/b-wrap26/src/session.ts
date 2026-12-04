// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { seal, unseal } from './crypto.js';
import { accountKey, type Context } from './context.js';
import { sessionsFrom, setSessionsFrom } from './db.js';

const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
export const STATE_MS = 10 * 60 * 1000;
/** What a session cookie is sealed as. Changing it signs everyone out, which is needed whenever
 * the records of ended sessions can no longer be found. */
const SEAL = 'session.2';

export interface Session {
  member: string;
  username: string;
  protected: boolean;
  issued: number;
}

export function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return null;
}

/** `__Host-` pins a cookie to this host over https; local development is plain http. */
const cookieName = (request: Request, name: string): string =>
  new URL(request.url).protocol === 'https:' ? `__Host-${name}` : name;

export function setCookie(
  request: Request,
  name: string,
  value: string,
  maxAgeSeconds: number,
): string {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${cookieName(request, name)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}

export const cookieValue = (request: Request, name: string): string | null =>
  readCookie(request, cookieName(request, name));

export async function sessionCookie(
  ctx: Context,
  request: Request,
  session: Session,
): Promise<string> {
  const value = await seal(ctx.config.signingKey, SEAL, session);
  return setCookie(request, 'bw_session', value, SESSION_MS / 1000);
}

export async function readSession(ctx: Context, request: Request): Promise<Session | null> {
  const raw = cookieValue(request, 'bw_session');
  if (!raw) return null;
  const session = (await unseal(ctx.config.signingKey, SEAL, raw)) as Session | null;
  if (!session || ctx.now() - session.issued > SESSION_MS) return null;
  const from = await sessionsFrom(ctx.db, await accountKey(ctx, session.member));
  return session.issued >= from ? session : null;
}

/** Ends every session of the member's issued before `from`, on whatever device. */
export async function endSessions(ctx: Context, member: string, from: number): Promise<void> {
  await setSessionsFrom(ctx.db, await accountKey(ctx, member), from);
}
