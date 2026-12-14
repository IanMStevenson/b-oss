// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The Worker's answers, as the pages see them (src/routes.ts).

import type { RenderedCard } from '@b-oss/b-wrap26-core';

import type { AdminStats } from '../src/measures.js';

export interface WrapStatus {
  username: string;
  protected: boolean;
  /** Signed in and not yet agreed: the token is waiting. */
  consentPending: boolean;
  refusal:
    | { refused: 'made-today' | 'too-many-starts'; again: number }
    | { refused: 'monthly-cap' }
    | null;
  wrap: { id: string; madeAt: number; cards: RenderedCard[] } | null;
  /** The member's shared link, with the numbers of the cards it shows. */
  share: { id: string; cards: number[] } | null;
  /** The wrap's video, with the numbers of the cards in it. */
  video: { id: string; cards: number[]; madeAt: number } | null;
  /** A video being made, or one that failed. */
  videoJob: {
    state: 'waiting' | 'queued' | 'drawing' | 'failed';
    cards: number[];
    resumeAt: number | null;
    resumeWhy: 'limit' | 'unreachable' | 'renderer' | null;
  } | null;
  /** Why another video may not be asked for just now. */
  videoRefusal: { refused: 'made-today' | 'too-many-starts'; again: number } | null;
  job: {
    state: 'waiting' | 'reading' | 'people' | 'queued' | 'drawing' | 'failed';
    read: number;
    total: number;
    resumeAt: number | null;
    resumeWhy: 'limit' | 'unreachable' | 'renderer' | null;
    error: 'no-blips' | 'unreachable' | 'photo' | 'access-ended' | 'internal' | null;
    ahead: number;
  } | null;
}

export type Loaded =
  | { kind: 'signed-in'; status: WrapStatus }
  | { kind: 'signed-out' }
  | { kind: 'closed' }
  | { kind: 'offline' };

export async function load(): Promise<Loaded> {
  try {
    const response = await fetch('/api/wrap');
    if (response.status === 401) return { kind: 'signed-out' };
    if (response.status === 410) return { kind: 'closed' };
    if (!response.ok) return { kind: 'offline' };
    return { kind: 'signed-in', status: (await response.json()) as WrapStatus };
  } catch {
    return { kind: 'offline' };
  }
}

/** The current unread comment total, or null when it cannot be had. */
export async function unreadTotal(): Promise<number | null> {
  try {
    const response = await fetch('/api/consent');
    if (!response.ok) return null;
    return ((await response.json()) as { unread: number }).unread;
  } catch {
    return null;
  }
}

export async function send(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<boolean> {
  try {
    const init: RequestInit = { method };
    if (body !== undefined) {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(body);
    }
    return (await fetch(path, init)).ok;
  } catch {
    return false;
  }
}

/** Where Contact messages go: Web3Forms, straight from the browser (b-oss#1161). The access key is
 * public by design, and the same as the one the project website's contact form uses. */
const WEB3FORMS = 'https://api.web3forms.com/submit';
const WEB3FORMS_KEY = 'a08ad6d7-2406-4218-98a2-a7439426eef3';

/** Sends a Contact message: 'sent' or 'failed'. Only the status is ever looked at. */
export async function sendContact(message: {
  name: string;
  email: string;
  message: string;
  botcheck: boolean;
}): Promise<'sent' | 'failed'> {
  try {
    const response = await fetch(WEB3FORMS, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: WEB3FORMS_KEY,
        subject: 'New message from b-wrap26',
        from_name: 'b-wrap26',
        ...message,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { success?: boolean };
    return response.ok && body.success ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

/** The admin screen's counts, or null when there are none to show this visitor. */
export async function loadAdmin(): Promise<AdminStats | null> {
  try {
    const response = await fetch('/api/admin/stats');
    return response.ok ? ((await response.json()) as AdminStats) : null;
  } catch {
    return null;
  }
}

/** `use=download` is how a save is told from a look. The Worker counts it. */
const saving = (use: 'download' | undefined): string => (use ? `&use=${use}` : '');

export const cardUrl = (wrapId: string, number: number, use?: 'download'): string =>
  `/api/wrap/cards/${number}?wrap=${encodeURIComponent(wrapId)}${saving(use)}`;

export const videoUrl = (videoId: string, use?: 'download'): string =>
  `/api/wrap/video?v=${encodeURIComponent(videoId)}${saving(use)}`;
