// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Which screen to show (docs/b-wrap26/SCREENS.md), from where the member stands and the address.

import type { Loaded, WrapStatus } from './api.js';

export type Screen =
  | { name: 'welcome'; notice: 'declined' | 'failed' | 'unconfirmed' | null }
  | { name: 'unconfirmed' }
  | { name: 'before'; status: WrapStatus }
  | { name: 'making'; status: WrapStatus }
  | { name: 'problem'; status: WrapStatus }
  | { name: 'ready'; status: WrapStatus }
  | { name: 'invite'; status: WrapStatus | null }
  | { name: 'view'; status: WrapStatus }
  | { name: 'download'; status: WrapStatus }
  | { name: 'video'; status: WrapStatus }
  | { name: 'video-cards'; status: WrapStatus }
  | { name: 'create-link'; status: WrapStatus }
  | { name: 'manage-link'; status: WrapStatus }
  | { name: 'delete'; status: WrapStatus }
  | { name: 'about'; status: WrapStatus | null }
  | { name: 'contact'; status: WrapStatus | null }
  | { name: 'admin'; status: WrapStatus }
  | { name: 'closed' }
  | { name: 'offline' };

export function screenFor(loaded: Loaded, hash: string, query: string): Screen {
  if (loaded.kind === 'closed') return { name: 'closed' };
  const status = loaded.kind === 'signed-in' ? loaded.status : null;
  if (hash === '#about') return { name: 'about', status };
  if (hash === '#contact') return { name: 'contact', status };
  if (loaded.kind === 'offline') return { name: 'offline' };
  if (hash === '#invite') return { name: 'invite', status };
  if (!status) {
    const signin = new URLSearchParams(query).get('signin');
    if (signin === 'unconfirmed') return { name: 'unconfirmed' };
    const notice = signin === 'declined' || signin === 'failed' ? signin : null;
    return { name: 'welcome', notice };
  }
  // Reached by address only; the Worker says whether this member may see it.
  if (hash === '#admin') return { name: 'admin', status };
  const { job, wrap } = status;
  const running = job !== null && job.state !== 'failed';
  // A wrap can still be looked at while its replacement is made, or after that failed.
  if (wrap) {
    if (hash === '#view') return { name: 'view', status };
    if (hash === '#download') return { name: 'download', status };
    if (hash === '#video') return { name: 'video', status };
    if (hash === '#video-cards') return { name: 'video-cards', status };
    if (hash === '#link')
      return { name: wrap && status.share ? 'manage-link' : 'create-link', status };
    if (hash === '#change') return { name: 'create-link', status };
    if (hash === '#delete') return { name: 'delete', status };
    if (hash === '#ready') return { name: 'ready', status };
  }
  if (running) return { name: 'making', status };
  if (status.consentPending) return { name: 'before', status };
  if (job) return { name: 'problem', status };
  return wrap ? { name: 'ready', status } : { name: 'before', status };
}
