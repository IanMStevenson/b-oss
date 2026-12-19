// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// How the Worker reaches the renderer when it runs as a Cloudflare container: starting one, waiting
// until it answers, and finding one that is free. No runtime imports, so that it can be tested.

import {
  httpRenderer,
  httpVideoMaker,
  type Renderer,
  type Send,
  type VideoMaker,
} from './renderer.js';

export const RENDER_PORT = 8080;
/** How long an idle container is left running, for another job to find it warm. Short, because a
 * container is billed for all its memory for as long as it runs. */
export const IDLE_MS = 20_000;
/** The idle time allowed while a job is in hand, which can take longer than `IDLE_MS`. Whether a
 * request still waiting for its answer counts as activity is not documented, so do not rely on it.
 * Longer than the renderer will spend on one. */
export const BUSY_MS = 15 * 60_000;
/** Requests each container has in hand. */
const inHand = new WeakMap<ContainerLike, number>();
const POLL_MS = 250;
const POLLS = 240;
/** The address is not looked up: requests go straight to the container. */
const BASE = 'http://renderer';

/** The parts of the Durable Object container API used here. */
export interface ContainerLike {
  readonly running: boolean;
  start(options: { enableInternet: boolean; entrypoint: string[] }): void;
  /** Settles when the container stops; it is the only place a failure to start is reported. */
  monitor(): Promise<void>;
  setInactivityTimeout(ms: number): Promise<void>;
  getTcpPort(port: number): { fetch(url: string, init?: RequestInit): Promise<Response> };
}

const unavailable = (): Response => Response.json({ error: 'unavailable' }, { status: 504 });

async function answers(container: ContainerLike): Promise<boolean> {
  try {
    const response = await container.getTcpPort(RENDER_PORT).fetch(`${BASE}/`);
    await response.body?.cancel();
    return response.ok;
  } catch {
    // Not listening yet.
    return false;
  }
}

/** Passes a request to the container, starting it first if need be. One that cannot be started or
 * never answers is reported as unavailable: unlike a busy one, it is not waited for for ever. */
export async function forward(
  container: ContainerLike,
  url: string,
  init: RequestInit,
  pause: (ms: number) => Promise<void>,
): Promise<Response> {
  inHand.set(container, (inHand.get(container) ?? 0) + 1);
  const idle = (): number => (inHand.get(container) ? BUSY_MS : IDLE_MS);
  try {
    try {
      if (!container.running) {
        container.start({
          // Photos are fetched while the cards are drawn.
          enableInternet: true,
          entrypoint: ['node', '/app/cli.mjs', '--serve', String(RENDER_PORT), '--host', '0.0.0.0'],
        });
        void container.monitor().catch((error: unknown) => {
          console.error('[b-wrap26] renderer stopped', error instanceof Error ? error.message : '');
        });
      }
      await container.setInactivityTimeout(idle());
    } catch (error) {
      console.error(
        '[b-wrap26] renderer did not start',
        error instanceof Error ? error.message : '',
      );
      return unavailable();
    }
    for (let i = 0; i < POLLS; i++) {
      if (await answers(container)) return await container.getTcpPort(RENDER_PORT).fetch(url, init);
      await pause(POLL_MS);
    }
    console.error('[b-wrap26] renderer did not answer');
    return unavailable();
  } finally {
    inHand.set(container, (inHand.get(container) ?? 1) - 1);
    // A container that never started has no timeout to set.
    if (container.running) await container.setInactivityTimeout(idle()).catch(() => {});
  }
}

type Slot = (name: string) => { fetch(url: string, init: RequestInit): Promise<Response> };

/** Tries each of the renderers there may be until one takes the work. If none does but one was
 * only busy, the answer is busy: that one is worth waiting for. */
function anyOf(slot: Slot, most: number): Send {
  return async (url, init) => {
    let busy = false;
    for (let i = 0; ; i++) {
      const response = await slot(`renderer-${i}`).fetch(url, init);
      if (response.status !== 503 && response.status !== 504) return response;
      busy ||= response.status === 503;
      if (i + 1 >= most) {
        return busy ? new Response(null, { status: 503 }) : response;
      }
      await response.body?.cancel();
    }
  };
}

export const containerRenderer = (slot: Slot, most: number): Renderer =>
  httpRenderer(BASE, anyOf(slot, most));

export const containerVideoMaker = (slot: Slot, most: number): VideoMaker =>
  httpVideoMaker(BASE, anyOf(slot, most));
