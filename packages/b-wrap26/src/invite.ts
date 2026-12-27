// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Invite cards: the list they are drawn from, and their photos. The pages draw them; the photos
// come through here because a browser cannot save a picture that holds another site's images.

import { inviteList, type InviteList } from '@b-oss/b-wrap26-core';

import { YEAR, type Api, type Context } from './context.js';
import { hmac } from './crypto.js';
import { addInviteUser, getInvite, hasInviteUser, putInvite, type InviteRow } from './db.js';
import { count } from './stats.js';

/** As long as a sign-in. */
export const INVITE_MS = 7 * 24 * 60 * 60 * 1000;

export const readInvite = (api: Api, username: string): Promise<InviteList> =>
  inviteList(api, username, YEAR);

export async function keepInvite(ctx: Context, member: string, list: InviteList): Promise<void> {
  const { count: blips, photos } = list;
  await putInvite(ctx.db, {
    member,
    count: blips,
    photos: JSON.stringify(photos),
    made_at: ctx.now(),
  });
  await countUser(ctx, member);
}

/** Once for each member, ever. Like any count, failing to keep it stops nothing. */
async function countUser(ctx: Context, member: string): Promise<void> {
  try {
    const hash = await hmac(ctx.config.signingKey, `invite.${member}`);
    if (await hasInviteUser(ctx.db, hash)) return;
    await addInviteUser(ctx.db, hash);
    await count(ctx, 'invite-users');
  } catch {
    console.warn('[b-wrap26] a count was not kept');
  }
}

async function current(ctx: Context, member: string): Promise<InviteRow | null> {
  const row = await getInvite(ctx.db, member);
  return row && ctx.now() - row.made_at <= INVITE_MS ? row : null;
}

export async function inviteStatus(
  ctx: Context,
  member: string,
): Promise<{ count: number; photos: number; madeAt: number } | null> {
  const row = await current(ctx, member);
  if (!row) return null;
  const photos = (JSON.parse(row.photos) as string[]).length;
  return { count: row.count, photos, madeAt: row.made_at };
}

/** Photo `index` of the member's own list, and nothing else: no address is taken from the asker. */
export async function invitePhoto(
  ctx: Context,
  member: string,
  index: number,
): Promise<ArrayBuffer | null> {
  const row = await current(ctx, member);
  const url = row ? (JSON.parse(row.photos) as string[])[index] : undefined;
  return url ? ctx.photo(url) : null;
}
