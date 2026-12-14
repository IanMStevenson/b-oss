// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { afterEach, describe, expect, it, vi } from 'vitest';

import { MAX_MESSAGE, MESSAGES_PER_DAY, web3forms, type Message } from '../contact.js';
import { handle } from '../routes.js';
import { world } from './fakes.js';

const ORIGIN = 'https://wrap.test';
const good = { name: 'Sam', email: 'sam@example.com', message: 'Hello there', website: '' };

function setup() {
  const w = world();
  const delivered: Message[] = [];
  w.ctx.deliver = (m) => {
    delivered.push(m);
    return Promise.resolve(true);
  };
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    handle(
      w.ctx,
      new Request(`${ORIGIN}/api/contact`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'CF-Connecting-IP': '203.0.113.7', ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
    );
  return { w, delivered, post };
}

afterEach(() => vi.restoreAllMocks());

describe('POST /api/contact', () => {
  it('delivers a message from someone who is not signed in', async () => {
    const { delivered, post } = setup();
    const response = await post(good);
    expect(response.status).toBe(200);
    expect(delivered).toEqual([{ name: 'Sam', email: 'sam@example.com', message: 'Hello there' }]);
  });

  it('checks the Origin like the other posts', async () => {
    const { delivered, post } = setup();
    expect((await post(good, { Origin: 'https://evil.test' })).status).toBe(403);
    expect(delivered).toHaveLength(0);
  });

  it('says all is well to a bot that fills the hidden field, and sends nothing', async () => {
    const { delivered, post } = setup();
    const response = await post({ ...good, website: 'http://spam.test' });
    expect(response.status).toBe(200);
    expect(delivered).toHaveLength(0);
  });

  it('refuses missing, over-long and malformed input', async () => {
    const { delivered, post } = setup();
    for (const body of [
      { ...good, name: '' },
      { ...good, email: 'not-an-email' },
      { ...good, message: '   ' },
      { ...good, name: 'x'.repeat(101) },
      { ...good, email: `${'x'.repeat(200)}@example.com` },
      { ...good, message: 'x'.repeat(MAX_MESSAGE + 1) },
      { ...good, message: 42 },
      'not json',
      '"a string"',
      JSON.stringify({ ...good, message: 'x'.repeat(20_000) }),
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    expect(delivered).toHaveLength(0);
  });

  it('accepts a message exactly at the limit', async () => {
    const { post } = setup();
    expect((await post({ ...good, message: 'x'.repeat(MAX_MESSAGE) })).status).toBe(200);
  });

  it('limits each address a day, and not another address, and starts afresh next day', async () => {
    const { w, delivered, post } = setup();
    for (let i = 0; i < MESSAGES_PER_DAY; i++) expect((await post(good)).status).toBe(200);
    expect((await post(good)).status).toBe(429);
    expect((await post(good, { 'CF-Connecting-IP': '203.0.113.8' })).status).toBe(200);
    expect(delivered).toHaveLength(MESSAGES_PER_DAY + 1);
    w.clock.now += 24 * 60 * 60 * 1000;
    expect((await post(good)).status).toBe(200);
  });

  it('does not keep the address itself, or anything written', async () => {
    const { w, post } = setup();
    await post(good);
    const rows = await w.ctx.db.prepare('SELECT * FROM usage').all<Record<string, unknown>>();
    const held = JSON.stringify(rows.results);
    expect(held).not.toContain('203.0.113.7');
    expect(held).not.toContain('sam@example.com');
  });

  it('is unavailable where no delivery key is set, and where delivery fails', async () => {
    const { w, post } = setup();
    w.ctx.deliver = () => Promise.resolve(false);
    expect((await post(good)).status).toBe(503);
    w.ctx.deliver = () => Promise.reject(new Error('boom'));
    expect((await post(good)).status).toBe(503);
    delete w.ctx.deliver;
    expect((await post(good)).status).toBe(503);
  });

  it('logs nothing of the message', async () => {
    const { w, post } = setup();
    const spies = (['log', 'warn', 'error', 'info'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    w.ctx.deliver = () => Promise.resolve(false);
    await post({ ...good, message: 'a secret thing' });
    await post({ ...good, message: 'x'.repeat(MAX_MESSAGE + 1) });
    expect(JSON.stringify(spies.map((s) => s.mock.calls))).not.toMatch(/secret|sam@/);
  });
});

describe('Web3Forms delivery', () => {
  it('posts the message with the key, and logs only the status on failure', async () => {
    const calls: { url: string; body: Record<string, string> }[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fake = ((url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(init.body as string) as Record<string, string> });
      return Promise.resolve(new Response('{"message":"a secret thing"}', { status: 403 }));
    }) as unknown as typeof fetch;
    const ok = await web3forms(
      'KEY',
      fake,
    )({ name: 'Sam', email: 'sam@example.com', message: 'a secret thing' });
    expect(ok).toBe(false);
    expect(calls[0]?.url).toBe('https://api.web3forms.com/submit');
    expect(calls[0]?.body).toMatchObject({
      access_key: 'KEY',
      name: 'Sam',
      message: 'a secret thing',
    });
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/secret|sam@|KEY/);
  });
});
