// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Signing in with Blipfoto (authorisation-code flow; the token never reaches the browser), and
// deciding whether a wrap already stored under that username is really this member's.

import { BlipfotoError } from '@b-oss/b-api';
import type { WrapStats } from '@b-oss/b-wrap26-core';

import { dropToken, heldToken, revoke, storeToken, type Api, type Context } from './context.js';
import { randomId, seal, unseal } from './crypto.js';
import { deleteInvite, getJob, getWrap, memberKey, type WrapRow } from './db.js';
import { getJson, wrapPrefix } from './files.js';
import { forgetJob, forgetMember } from './forget.js';
import { keepInvite, readInvite } from './invite.js';
import {
  cookieValue,
  endSessions,
  sessionCookie,
  setCookie,
  STATE_MS,
  type Session,
} from './session.js';

interface State {
  state: string;
  again: boolean;
  /** Signing in to make invite cards, not a wrap. */
  invite?: boolean;
  until: number;
}

function redirect(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
}

export async function login(ctx: Context, request: Request): Promise<Response> {
  const state: State = {
    state: randomId(),
    again: new URL(request.url).searchParams.get('again') === '1',
    invite: new URL(request.url).searchParams.get('to') === 'invite',
    until: ctx.now() + STATE_MS,
  };
  const url = new URL(ctx.config.authorizeUrl);
  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: ctx.config.clientId,
    redirect_uri: ctx.config.redirectUri,
    scope: 'read',
    state: state.state,
  }).toString();
  const cookie = await seal(ctx.config.signingKey, 'state', state);
  return redirect(url.href, [setCookie(request, 'bw_state', cookie, STATE_MS / 1000)]);
}

type Owner = 'same' | 'different' | 'unknown';

const TRIED = 3;

/** Reads up to three blips recorded in the wrap, without their comments, and sees whose they are. */
export async function checkOwner(ctx: Context, api: Api, wrap: WrapRow): Promise<Owner> {
  const stats = await getJson<WrapStats>(ctx.files, `${wrapPrefix(wrap.id)}stats.json`);
  for (const entry of stats?.entries.slice(-TRIED).reverse() ?? []) {
    try {
      const found = await api.getEntry(entry.id);
      return memberKey(found.entry.username) === wrap.member ? 'same' : 'different';
    } catch (error) {
      // Deleted or withheld says nothing either way; anything else will not improve by repeating.
      if (!(error instanceof BlipfotoError && (error.code === 201 || error.code === 202))) break;
    }
  }
  return 'unknown';
}

async function heldIsFor(ctx: Context, member: string): Promise<boolean> {
  try {
    const token = await heldToken(ctx, member);
    if (!token) return false;
    const found = await ctx.api(token).verifyToken(ctx.config.clientId);
    return memberKey(found.username) === member;
  } catch {
    return false;
  }
}

/** Holds a new token until the member consents, ending any still waiting from an earlier sign-in.
 * With no wrap to have proved the name against, earlier sessions go too: one may belong to a
 * previous holder of the name, who must not act with this token. */
async function holdForConsent(
  ctx: Context,
  session: Session,
  token: string,
  proved: boolean,
): Promise<void> {
  await dropToken(ctx, session.member);
  if (!proved) {
    await endSessions(ctx, session.member, session.issued);
    await deleteInvite(ctx.db, session.member);
  }
  await storeToken(ctx, session.member, token, 'consent');
}

/** What to do with a good new token: keep it for the consent page, or end it. */
async function settle(
  ctx: Context,
  api: Api,
  token: string,
  session: Session,
  again: boolean,
): Promise<'consent' | 'known' | 'unconfirmed'> {
  const { member } = session;
  const wrap = await getWrap(ctx.db, member);
  const job = await getJob(ctx.db, member);
  const running = job !== null && job.state !== 'failed';
  if (wrap) {
    const owner = await checkOwner(ctx, api, wrap);
    if (owner === 'unknown') {
      await revoke(ctx, token);
      return 'unconfirmed';
    }
    if (owner === 'same') {
      if (running || !again) {
        await revoke(ctx, token);
        return 'known';
      }
      await holdForConsent(ctx, session, token, true);
      return 'consent';
    }
    // The name has changed hands: nothing of the last holder's survives, nor do their sessions.
    await forgetMember(ctx, member);
  } else if (running && (await heldIsFor(ctx, member))) {
    await revoke(ctx, token);
    return 'known';
  } else if (job) {
    await forgetJob(ctx, member);
  }
  await holdForConsent(ctx, session, token, false);
  return 'consent';
}

/** Whether a granted scope goes beyond reading. Blipfoto's scopes are `read` and `read,write`
 * (b-api's API notes). Only a sign of write access refuses, so an unexpected spelling of a
 * read-only grant, or none at all, does not lock members out. */
function canWrite(scope: string | undefined): boolean {
  return scope?.toLowerCase().includes('write') ?? false;
}

export async function callback(ctx: Context, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const clear = setCookie(request, 'bw_state', '', 0);
  const raw = cookieValue(request, 'bw_state');
  const expected = raw
    ? ((await unseal(ctx.config.signingKey, 'state', raw)) as State | null)
    : null;
  if (!expected || expected.until < ctx.now() || url.searchParams.get('state') !== expected.state) {
    return redirect('/?signin=failed', [clear]);
  }
  if (url.searchParams.get('error') === 'access_denied')
    return redirect('/?signin=declined', [clear]);
  const code = url.searchParams.get('code');
  if (!code) return redirect('/?signin=failed', [clear]);

  let token: string | null = null;
  try {
    const exchanged = await ctx
      .api(ctx.config.clientId)
      .exchangeCode({ clientId: ctx.config.clientId, code, redirectUri: ctx.config.redirectUri });
    token = exchanged.token.access_token;
    const api = ctx.api(token);
    // Only Blipfoto's word for whose token this is, and that it was issued to this app.
    const { username, scope } = await api.verifyToken(ctx.config.clientId);
    if (canWrite(scope)) {
      console.warn('[b-wrap26] sign-in refused: token can write', scope);
      await revoke(ctx, token);
      return redirect('/?signin=failed', [clear]);
    }
    const profile = await api.getUserProfile({ returnDetails: true });
    const session: Session = {
      member: memberKey(username),
      username,
      protected: profile.details?.privacy === 1,
      issued: ctx.now(),
    };
    // Read before settling, which may end the token.
    const invite = expected.invite ? await readInvite(api, username) : null;
    const result = await settle(ctx, api, token, session, expected.again);
    if (result === 'unconfirmed') return redirect('/?signin=unconfirmed', [clear]);
    if (invite) {
      await keepInvite(ctx, session.member, invite);
      // Nothing more is read, so a token settle() kept for consent is ended here.
      if (result === 'consent') await dropToken(ctx, session.member);
    }
    const to = invite ? '/#invite' : '/';
    return redirect(to, [clear, await sessionCookie(ctx, request, session)]);
  } catch (error) {
    console.warn('[b-wrap26] sign-in failed', error instanceof Error ? error.name : 'unknown');
    if (token) await revoke(ctx, token);
    return redirect('/?signin=failed', [clear]);
  }
}
