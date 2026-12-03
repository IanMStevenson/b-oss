#!/usr/bin/env node
// LOCAL DEVELOPMENT ONLY. Stands in for Blipfoto so the whole flow can run before a web app is
// registered: its "sign-in" page just asks which public journal to wrap, and its API passes reads
// on to the real one with the app's own client id (so nothing is marked as read for anyone). It
// also gives the Worker a way out from behind a proxy, which the local runtime lacks.
//
//   BLIPFOTO_CLIENT_ID=... node scripts/stand-in.mjs [port] [host]

import { createServer } from 'node:http';

const clientId = process.env.BLIPFOTO_CLIENT_ID;
if (!clientId) throw new Error('Set BLIPFOTO_CLIENT_ID');
const port = Number(process.argv[2] ?? 8788);
const host = process.argv[3] ?? '127.0.0.1';
const REAL = 'https://api.blipfoto.com/4/';
const PREFIX = 'stand-in:';

const escape = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const send = (res, status, body, type = 'application/json', headers = {}) => {
  res.writeHead(status, { 'Content-Type': type, ...headers });
  res.end(body);
};
const ok = (res, data) => send(res, 200, JSON.stringify({ error: null, data }));

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${host}:${port}`);
  const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
  const username = token.startsWith(PREFIX) ? decodeURIComponent(token.slice(PREFIX.length)) : '';

  if (url.pathname === '/authorize') {
    const back = url.searchParams.get('redirect_uri');
    const state = url.searchParams.get('state') ?? '';
    return send(
      res,
      200,
      `<!doctype html><meta name="viewport" content="width=device-width"><title>Stand-in sign-in</title>
<h1>Stand-in for Blipfoto sign-in</h1><p>Local testing only. Which public journal?</p>
<form action="${escape(back ?? '')}"><input type="hidden" name="state" value="${escape(state)}">
<input name="code" required autofocus> <button>Sign in</button></form>`,
      'text/html; charset=utf-8',
    );
  }

  const path = url.pathname.replace(/^\/4\//, '');
  if (path === 'oauth/token.json') {
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const code = new URLSearchParams(body).get('code') ?? '';
      return ok(res, { token: { access_token: PREFIX + encodeURIComponent(code) } });
    }
    if (req.method === 'DELETE') return ok(res, { success: 1 });
    return ok(res, { token: { username, scope: 'read' } });
  }
  if (path === 'messages/totals/unread.json') return ok(res, { comments: 3 });
  if (req.method !== 'GET') return send(res, 405, '');

  if (path === 'user/profile.json' && !url.searchParams.get('username')) {
    url.searchParams.set('username', username);
  }
  try {
    const upstream = await fetch(`${REAL}${path}?${url.searchParams}`, {
      headers: { Authorization: `Bearer ${clientId}` },
    });
    const limits = {};
    for (const name of ['x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset']) {
      const value = upstream.headers.get(name);
      if (value) limits[name] = value;
    }
    send(res, upstream.status, await upstream.text(), 'application/json', limits);
  } catch {
    send(res, 502, '');
  }
}).listen(port, host, () => console.log(`stand-in on http://${host}:${port}`));
