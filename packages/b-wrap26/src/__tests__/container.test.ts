// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it } from 'vitest';

import { BUSY_MS, containerRenderer, forward, IDLE_MS, type ContainerLike } from '../container.js';

/** A container that answers after `after` tries. */
function fake(after: number, running = false) {
  const state = { starts: [] as string[][], asked: [] as string[], running };
  let tries = 0;
  const container: ContainerLike = {
    get running() {
      return state.running;
    },
    start: ({ entrypoint }) => {
      state.starts.push(entrypoint);
      state.running = true;
    },
    monitor: () => Promise.resolve(),
    setInactivityTimeout: () => Promise.resolve(),
    getTcpPort: () => ({
      fetch: (url) => {
        if (tries++ < after) return Promise.reject(new Error('not listening'));
        state.asked.push(url);
        return Promise.resolve(new Response('ok'));
      },
    }),
  };
  return { container, state };
}

const pause = () => Promise.resolve();

describe('forward', () => {
  it('starts a stopped container as a server and waits until it answers', async () => {
    const { container, state } = fake(3);
    const response = await forward(container, 'http://renderer/render', {}, pause);
    expect(await response.text()).toBe('ok');
    expect(state.starts).toHaveLength(1);
    expect(state.starts[0]).toContain('--serve');
    expect(state.asked).toEqual(['http://renderer/', 'http://renderer/render']);
  });

  it('leaves a running container running', async () => {
    const { container, state } = fake(0, true);
    await forward(container, 'http://renderer/render', {}, pause);
    expect(state.starts).toHaveLength(0);
  });

  it('says unavailable, not busy, when no container can be had', async () => {
    const never = fake(Number.POSITIVE_INFINITY).container;
    expect((await forward(never, 'http://renderer/render', {}, pause)).status).toBe(504);
    const refused: ContainerLike = {
      ...never,
      running: false,
      start: () => {
        throw new Error('no instance');
      },
    };
    expect((await forward(refused, 'http://renderer/render', {}, pause)).status).toBe(504);
  });
});

describe('forward, idle time', () => {
  it.each(['render', 'video'])('is long until the %s is back, then short', async (job) => {
    const { container } = fake(0, true);
    const set: number[] = [];
    container.setInactivityTimeout = (ms) => Promise.resolve(void set.push(ms));
    await forward(container, `http://renderer/${job}`, {}, pause);
    expect(set).toEqual([BUSY_MS, IDLE_MS]);
  });

  it('stays long while another request is still in hand', async () => {
    const set: number[] = [];
    let finish = (): void => {};
    const slow = new Promise<Response>((resolve) => {
      finish = () => resolve(new Response('ok'));
    });
    const { container } = fake(0, true);
    container.setInactivityTimeout = (ms) => Promise.resolve(void set.push(ms));
    container.getTcpPort = () => ({
      fetch: (url) => (url.endsWith('/render') ? slow : Promise.resolve(new Response('ok'))),
    });
    const first = forward(container, 'http://renderer/render', {}, pause);
    await forward(container, 'http://renderer/video', {}, pause);
    expect(set.at(-1)).toBe(BUSY_MS);
    finish();
    await first;
    expect(set.at(-1)).toBe(IDLE_MS);
  });
});

describe('containerRenderer', () => {
  const answering = (statuses: number[]) => {
    const asked: string[] = [];
    const render = containerRenderer(
      (name) => ({
        fetch: () => {
          asked.push(name);
          const status = statuses[asked.length - 1] ?? 200;
          return Promise.resolve(Response.json({ manifest: null, images: [] }, { status }));
        },
      }),
      2,
    );
    return { asked, render: () => render({} as Parameters<typeof render>[0]) };
  };

  it('moves on from a busy renderer', async () => {
    const { asked, render } = answering([503, 200]);
    await render();
    expect(asked).toEqual(['renderer-0', 'renderer-1']);
  });

  it('tries the next when one cannot be had', async () => {
    const { asked, render } = answering([504, 200]);
    await render();
    expect(asked).toEqual(['renderer-0', 'renderer-1']);
  });

  it('says unavailable only when none can be had, and busy if one was only busy', async () => {
    await expect(answering([504, 504]).render()).rejects.toMatchObject({ reason: 'unavailable' });
    await expect(answering([503, 504]).render()).rejects.toMatchObject({ reason: 'busy' });
  });

  it('reports busy when they all are', async () => {
    const { asked, render } = answering([503, 503]);
    await expect(render()).rejects.toMatchObject({ reason: 'busy' });
    expect(asked).toHaveLength(2);
  });
});
