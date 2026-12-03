# b-wrap26

The unofficial year-in-review for a Blipfoto journal (b-oss#1087): the Cloudflare Worker, its D1
records and the workflow that makes each wrap. Design: [docs/b-wrap26/](../../docs/b-wrap26/). The
logic is in `b-wrap26-core`; the cards are drawn by `b-wrap26-render`.

The pages are in `web/` (plain TypeScript, styled from `b-visual`), built into `public/`.

**Not deployed, and not complete:** no share links or video yet.

## Running it locally

```bash
npm run image -w @b-oss/b-wrap26-render
packages/b-wrap26/scripts/local.sh        # http://127.0.0.1:8787/ (HOST=<address> to use another)
```

Blipfoto is replaced by `scripts/stand-in.mjs`: its sign-in page asks which public journal to wrap
and reads are made with the app's own client id.

## Configuration

Variables are in `wrangler.toml`. Secrets and addresses (`BLIPFOTO_CLIENT_ID`, `TOKEN_KEY` (32
random bytes, base64), `SIGNING_KEY`, `REDIRECT_URI`, `RENDERER_URL`) are Worker secrets, or
`.dev.vars` locally.

## Still to settle before deploying

- How the renderer container is bound on Cloudflare (here it is an address, `RENDERER_URL`).
- Whether Blipfoto's web-app sign-in needs the client secret on the first redirect. It is not sent.
