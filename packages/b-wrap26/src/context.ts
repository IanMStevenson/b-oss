// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Everything the routes, the workflow and the sweep need, so tests can supply their own.

import type { BlipfotoClient } from '@b-oss/b-api';
import type { WrapApi } from '@b-oss/b-wrap26-core';

import { decrypt, encrypt, hmac } from './crypto.js';
import { deleteToken, getToken, putToken, type DbLike, type TokenPurpose } from './db.js';
import type { Deliver } from './contact.js';
import type { Files } from './files.js';
import type { Renderer, VideoMaker } from './renderer.js';
import type { VideoRun } from './video-job.js';

export const YEAR = 2026;
/** After this moment the service is closed and everything goes. */
export const CLOSES_AT = Date.parse('2027-04-01T00:00:00Z');

export type Api = WrapApi &
  Pick<BlipfotoClient, 'exchangeCode' | 'verifyToken' | 'revokeToken' | 'getUnreadTotals'>;

export interface Config {
  clientId: string;
  redirectUri: string;
  authorizeUrl: string;
  /** 32 random bytes, base64. */
  tokenKey: string;
  /** Any long random string: signs cookies and hashes usernames for the usage count. */
  signingKey: string;
  maxRenders: number;
  monthlyCap: number;
  /** Usernames, lower-cased, who may see the admin screen. */
  admins: string[];
}

/** What a workflow run is for: a wrap when `kind` is left out. */
export type WorkflowRun = { kind?: undefined; jobId: string; member: string } | VideoRun;

export interface Context {
  config: Config;
  db: DbLike;
  files: Files;
  /** A client acting with `token`: a member's, or the app's own id. */
  api: (token: string) => Api;
  renderer: Renderer;
  videoMaker: VideoMaker;
  startWorkflow: (run: WorkflowRun) => Promise<void>;
  now: () => number;
  /** Hands a Contact message to the maintainer; absent where no delivery key is set. */
  deliver?: Deliver;
}

export const usageHash = (ctx: Context, member: string): Promise<string> =>
  hmac(ctx.config.signingKey, `usage.${member}`);

/** The name a member's `accounts` row goes under. That row outlives Delete, so it holds no username.
 * The colon keeps it apart from one. */
export const accountKey = async (ctx: Context, member: string): Promise<string> =>
  `h:${await hmac(ctx.config.signingKey, `account.${member}`)}`;

export async function storeToken(
  ctx: Context,
  member: string,
  token: string,
  purpose: TokenPurpose,
): Promise<void> {
  const sealed = await encrypt(ctx.config.tokenKey, member, token);
  await putToken(ctx.db, { member, ...sealed, purpose, created_at: ctx.now() });
}

export async function heldToken(ctx: Context, member: string): Promise<string | null> {
  const row = await getToken(ctx.db, member);
  return row ? decrypt(ctx.config.tokenKey, member, row) : null;
}

/** Asks Blipfoto to end a token. Failure is tolerated: the copy here is destroyed regardless. */
export async function revoke(ctx: Context, token: string): Promise<void> {
  try {
    await ctx.api(token).revokeToken();
  } catch (error) {
    console.warn('[b-wrap26] revoke failed', error instanceof Error ? error.name : 'unknown');
  }
}

export async function dropToken(ctx: Context, member: string): Promise<void> {
  let token: string | null = null;
  try {
    token = await heldToken(ctx, member);
  } catch {
    console.warn('[b-wrap26] a stored token could not be read');
  }
  if (token) await revoke(ctx, token);
  await deleteToken(ctx.db, member);
}
