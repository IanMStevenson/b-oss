// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Wraps @capacitor/app's `appUrlOpen` event, which delivers links for both cold and warm start.
// On a cold start Capacitor replays the launch intent as that event and holds it until the first
// listener subscribes, so `App.getLaunchUrl()` is deliberately not read as well: acting on both
// opened the link twice, and Back then needed two presses (b-oss#1102).
// flows/deepLinkResolver.ts is the one resolver for the inbound URL paths (the OAuth redirect,
// entry/profile deep links, and the opt-in blipfoto.com web link) (§16). The OAuth round
// (flows/oauthRound.ts) also listens to `onAppUrlOpen` directly, scoped to just its own redirect
// prefix, for the duration of one in-progress round — both listeners coexist safely since
// deepLinkResolver's own resolution explicitly ignores the OAuth redirect (never routes it).

import { App } from '@capacitor/app';
import { isCapacitorNative } from './platformKind.js';

export function onAppUrlOpen(handler: (url: string) => void): () => void {
  if (!isCapacitorNative()) return () => {};
  let handle: { remove: () => void } | undefined;
  void App.addListener('appUrlOpen', (event) => handler(event.url)).then((h) => {
    handle = h;
  });
  return () => handle?.remove();
}
