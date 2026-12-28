// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import type { Manifest } from '@b-oss/b-wrap26-core';

import { callback, login } from './auth.js';
import { CLOSES_AT, dropToken, heldToken, storeToken, usageHash, type Context } from './context.js';
import { randomId } from './crypto.js';
import {
  createJob,
  deleteInvite,
  deleteShare,
  getJob,
  getToken,
  getUsage,
  getVideoJob,
  getWrap,
  queuedAhead,
  type WrapRow,
} from './db.js';
import { getJson, videoKey, wrapPrefix } from './files.js';
import { forgetJob, forgetMember } from './forget.js';
import { invitePhoto, inviteStatus } from './invite.js';
import { failJob } from './job.js';
import { mayStart, mayStartVideo, noteStart } from './limits.js';
import { serveVideo } from './range.js';
import { endSessions, readSession, setCookie, type Session } from './session.js';
import { adminStats, count } from './stats.js';
import { choose, closedShare, serveShare, shareStatus, videoOf } from './share.js';
import { askForVideo } from './video-job.js';

const SECURITY = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...SECURITY, 'Content-Type': 'application/json', ...headers },
  });
}

const error = (status: number, code: string): Response => json({ error: code }, status);

const signedOut = (request: Request): Record<string, string> => ({
  'Set-Cookie': setCookie(request, 'bw_session', '', 0),
});

const signOutDone = (request: Request): Response =>
  json({ signedOut: true }, 200, signedOut(request));

/** The wrap's video, any being made, and whether another may be asked for. */
async function videoStatus(ctx: Context, wrap: WrapRow) {
  const video = await videoOf(ctx, wrap);
  const job = await getVideoJob(ctx.db, wrap.member);
  return {
    video: video
      ? { id: video.id, cards: JSON.parse(video.cards) as number[], madeAt: video.made_at }
      : null,
    videoJob:
      job && job.wrap_id === wrap.id
        ? {
            state: job.state,
            cards: JSON.parse(job.cards) as number[],
            resumeAt: job.resume_at,
            resumeWhy: job.resume_why,
          }
        : null,
    videoRefusal: await mayStartVideo(ctx, wrap.member),
  };
}

/** Where the member stands: everything the pages need to choose a screen. */
async function status(ctx: Context, session: Session): Promise<Response> {
  const { member } = session;
  const wrap = await getWrap(ctx.db, member);
  const job = await getJob(ctx.db, member);
  const token = await getToken(ctx.db, member);
  const manifest = wrap
    ? await getJson<Manifest>(ctx.files, `${wrapPrefix(wrap.id)}manifest.json`)
    : null;
  return json({
    username: session.username,
    protected: session.protected,
    consentPending: token?.purpose === 'consent',
    refusal: await mayStart(ctx, member),
    wrap: wrap && manifest ? { id: wrap.id, madeAt: wrap.made_at, cards: manifest.cards } : null,
    share: wrap && manifest ? await shareStatus(ctx, wrap, manifest.cards) : null,
    ...(wrap && manifest
      ? await videoStatus(ctx, wrap)
      : { video: null, videoJob: null, videoRefusal: null }),
    job: job
      ? {
          state: job.state,
          read: job.blips_read,
          total: job.blips_total,
          resumeAt: job.resume_at,
          resumeWhy: job.resume_why,
          error: job.error,
          ahead: job.state === 'queued' ? await queuedAhead(ctx.db, job) : 0,
        }
      : null,
  });
}

async function consent(ctx: Context, session: Session): Promise<Response> {
  const row = await getToken(ctx.db, session.member);
  const token = row?.purpose === 'consent' ? await heldToken(ctx, session.member) : null;
  if (!token) return error(409, 'sign-in-needed');
  try {
    const totals = await ctx.api(token).getUnreadTotals();
    return json({ unread: totals.comments ?? 0 });
  } catch {
    return error(502, 'unreachable');
  }
}

async function start(ctx: Context, session: Session): Promise<Response> {
  const { member } = session;
  const row = await getToken(ctx.db, member);
  const token = row?.purpose === 'consent' ? await heldToken(ctx, member) : null;
  if (!token) return error(409, 'sign-in-needed');
  const refusal = await mayStart(ctx, member);
  if (refusal) return json({ error: refusal.refused, ...refusal }, 429);
  const jobId = randomId();
  await createJob(
    ctx.db,
    { member, id: jobId, username: session.username, protected: session.protected ? 1 : 0 },
    ctx.now(),
  );
  await storeToken(ctx, member, token, 'job');
  // Nobody who has started before has a usage record, and it outlives Delete.
  const known = await getUsage(ctx.db, await usageHash(ctx, member));
  await noteStart(ctx, member);
  if (!known) await count(ctx, 'new-users');
  try {
    await ctx.startWorkflow({ jobId, member });
  } catch (cause) {
    console.error('[b-wrap26] could not start', cause instanceof Error ? cause.name : 'unknown');
    await failJob(ctx, jobId, member, 'internal');
    return error(500, 'internal');
  }
  return json({ started: true }, 202);
}

/** The pages mark a save with `use=download`, on the first card of what is saved only, so that a
 * zip counts once. Sharing is told apart by its own call, since the cards are fetched before the
 * Share button is pressed. */
const asksToDownload = (request: Request): boolean =>
  request.method === 'GET' && new URL(request.url).searchParams.get('use') === 'download';

async function card(
  ctx: Context,
  session: Session,
  request: Request,
  number: number,
): Promise<Response> {
  const wrap = await getWrap(ctx.db, session.member);
  if (!wrap) return error(404, 'not-found');
  const prefix = wrapPrefix(wrap.id);
  const manifest = await getJson<Manifest>(ctx.files, `${prefix}manifest.json`);
  const found = manifest?.cards[number - 1];
  const image = found ? await ctx.files.get(`${prefix}${found.file}`) : null;
  if (!image) return error(404, 'not-found');
  if (asksToDownload(request)) await count(ctx, 'card-downloads');
  return new Response(image, {
    // The pages ask with the wrap's id in the address, so a new wrap is a new address.
    headers: {
      ...SECURITY,
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}

async function photo(ctx: Context, session: Session, index: number): Promise<Response> {
  const image = await invitePhoto(ctx, session.member, index);
  if (!image) return error(404, 'not-found');
  return new Response(image, {
    // The pages ask with the list's date in the address, so a new list is a new address.
    headers: {
      ...SECURITY,
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}

async function privateVideo(ctx: Context, session: Session, request: Request): Promise<Response> {
  const wrap = await getWrap(ctx.db, session.member);
  const video = wrap ? await videoOf(ctx, wrap) : null;
  // The pages name the video in the address, so a new one is a new address.
  const asked = new URL(request.url).searchParams.get('v');
  if (!wrap || !video || (asked !== null && asked !== video.id)) return error(404, 'not-found');
  const served = await serveVideo(ctx.files, videoKey(wrap.id, video.id), request, {
    ...SECURITY,
    'Cache-Control': 'private, max-age=3600',
  });
  // A save asks for the whole file, or from its start; a player asks in parts, and so does a
  // browser asking again for the rest, which is not another save.
  const from = request.headers.get('Range');
  if (served && asksToDownload(request) && (from === null || /^bytes=0-/.test(from))) {
    await count(ctx, 'video-downloads');
  }
  return served ?? error(404, 'not-found');
}

async function makeVideo(ctx: Context, session: Session, request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const outcome = await askForVideo(ctx, session.member, body);
  switch (outcome.kind) {
    case 'started':
      return json({ started: true }, 202);
    case 'refused':
      return json({ error: outcome.refusal.refused, ...outcome.refusal }, 429);
    case 'bad-request':
      return error(400, outcome.kind);
    case 'internal':
      return error(500, outcome.kind);
    default:
      return error(409, outcome.kind);
  }
}

async function share(ctx: Context, session: Session, request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const outcome = await choose(ctx, session.member, body);
  if (outcome === 'saved') return json({ saved: true });
  return error(outcome === 'bad-request' ? 400 : 409, outcome);
}

export async function handle(ctx: Context, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const route = `${request.method} ${url.pathname}`;
  // HEAD too: some link previewers ask that first.
  const shared = ['GET', 'HEAD'].includes(request.method) && url.pathname.startsWith('/s/');
  if (ctx.now() >= CLOSES_AT) return shared ? closedShare() : error(410, 'closed');
  if (shared) return serveShare(ctx, request);
  if (route === 'GET /auth/login') return login(ctx, request);
  if (route === 'GET /auth/callback') return callback(ctx, request);
  if (!url.pathname.startsWith('/api/')) return error(404, 'not-found');
  // Anything that changes something must come from our own pages.
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) {
    return error(403, 'wrong-origin');
  }
  const session = await readSession(ctx, request);
  if (!session) {
    // Signing out where the session has already ended, say from another device, still succeeds.
    return route === 'DELETE /api/session' ? signOutDone(request) : error(401, 'signed-out');
  }
  const { member } = session;

  const cardRoute = /^GET \/api\/wrap\/cards\/(\d{1,2})$/.exec(route);
  if (cardRoute) return card(ctx, session, request, Number(cardRoute[1]));

  const photoRoute = /^GET \/api\/invite\/photos\/(\d{1,3})$/.exec(route);
  if (photoRoute) return photo(ctx, session, Number(photoRoute[1]));

  switch (route) {
    case 'GET /api/invite': {
      const invite = await inviteStatus(ctx, member);
      return invite ? json(invite) : error(404, 'not-found');
    }
    case 'POST /api/invite/download':
      // A card saved: the browser draws it, so only the page knows.
      if (!(await inviteStatus(ctx, member))) return error(404, 'not-found');
      await count(ctx, 'invite-downloads');
      return json({ counted: true });
    case 'GET /api/wrap':
      return status(ctx, session);
    case 'GET /api/admin/stats':
      // Anyone else is told what a missing page would be.
      return ctx.config.admins.includes(member)
        ? json(await adminStats(ctx))
        : error(404, 'not-found');
    case 'POST /api/stats/share':
      // Cards or a video handed to the share sheet: the intent, whether or not it was sent.
      if (!(await getWrap(ctx.db, member))) return error(404, 'not-found');
      await count(ctx, 'shares');
      return json({ counted: true });
    case 'GET /api/consent':
      return consent(ctx, session);
    case 'POST /api/wrap':
      return start(ctx, session);
    case 'POST /api/wrap/cancel':
      await forgetJob(ctx, member);
      return json({ cancelled: true });
    case 'GET /api/wrap/video':
      return privateVideo(ctx, session, request);
    case 'POST /api/wrap/video':
      return makeVideo(ctx, session, request);
    case 'PUT /api/wrap/share':
      return share(ctx, session, request);
    case 'DELETE /api/wrap/share':
      await deleteShare(ctx.db, member);
      return json({ off: true });
    case 'DELETE /api/wrap':
      await forgetMember(ctx, member);
      return json({ deleted: true }, 200, signedOut(request));
    case 'DELETE /api/session':
      await endSessions(ctx, member, ctx.now() + 1);
      await deleteInvite(ctx.db, member);
      // A wrap being made keeps its token, so that closing the page does not stop it.
      if ((await getToken(ctx.db, member))?.purpose === 'consent') await dropToken(ctx, member);
      return signOutDone(request);
    default:
      return error(404, 'not-found');
  }
}
