// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

/**
 * The app starts at `/`, which only redirects to `/browse`. Rewriting the URL before the router
 * mounts means no redirect is left to run during startup: run late, it replaced whatever a launch
 * link, share or notification tap had already navigated to (b-oss#1102).
 */
export function replaceRootPath(): void {
  const { pathname, search, hash } = window.location;
  if (pathname === '/')
    window.history.replaceState(window.history.state, '', `/browse${search}${hash}`);
}
