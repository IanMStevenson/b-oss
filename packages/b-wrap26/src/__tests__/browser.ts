// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { handle } from '../routes.js';
import type { World } from './fakes.js';

export const ORIGIN = 'https://wrap.test';

/** A browser: keeps cookies between requests. */
export function browser(w: World) {
  const jar = new Map<string, string>();
  const send = async (
    method: string,
    path: string,
    headers: Record<string, string> = {},
    body?: object,
  ) => {
    const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const response = await handle(
      w.ctx,
      new Request(`${ORIGIN}${path}`, {
        method,
        headers: { Cookie: cookie, Origin: ORIGIN, ...headers },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
    for (const set of response.headers.getSetCookie()) {
      const [name = '', value = ''] = (set.split(';')[0] ?? '').split('=');
      if (value) jar.set(name, value);
      else jar.delete(name);
    }
    return response;
  };
  const signIn = async (username: string, again = false) => {
    const away = await send('GET', `/auth/login${again ? '?again=1' : ''}`);
    const state = new URL(away.headers.get('Location') ?? '').searchParams.get('state');
    const back = await send('GET', `/auth/callback?code=${username}&state=${state}`);
    return back.headers.get('Location');
  };
  const status = async () =>
    (await send('GET', '/api/wrap')).json<{
      consentPending: boolean;
      wrap: { id: string; cards: unknown[] } | null;
      share: { id: string; cards: number[] } | null;
      job: { state: string; error: string | null; read: number; total: number } | null;
      refusal: { refused: string } | null;
    }>();
  return { send, signIn, status, jar };
}
