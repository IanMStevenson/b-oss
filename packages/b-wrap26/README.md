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

Variables are in `wrangler.toml`. `BLIPFOTO_CLIENT_ID`, `TOKEN_KEY` (32 random bytes, base64),
`SIGNING_KEY` and `REDIRECT_URI` are Worker secrets, or `.dev.vars` locally.

The renderer runs as a Cloudflare container owned by the `RenderContainer` Durable Object, which
needs the Workers Paid plan. Setting `RENDERER_URL` uses a renderer at that address instead.

## Deploying

> **Maintainer-only.** Applies only if `hostname` starts with `ims-dev-` (see
> [MAINTAINER-ENVIRONMENT.md](../../docs/MAINTAINER-ENVIRONMENT.md)).

Not done yet. Needed once: a D1 database (its id goes in `wrangler.toml`; load `src/schema.sql`
into it), the R2 bucket `b-wrap26`, a Blipfoto web app whose return address is
`https://wrap26.b-oss.dev/auth/callback`, the four secrets, and that address routed to the Worker.
Each deploy needs a running Docker, which builds and uploads the renderer image:

```bash
npm run build -w @b-oss/b-wrap26-core -w @b-oss/b-api
npm run build:web -w @b-oss/b-wrap26
npm run image:context -w @b-oss/b-wrap26-render
cd packages/b-wrap26 && npx wrangler deploy
```

## Still to settle

- Whether Blipfoto's web-app sign-in needs the client secret on the first redirect. It is not sent.
- Time and cost of a wrap on Cloudflare.
- That the Worker can start the renderer container: the local container emulation does not work
  under rootless Docker, so only a deploy shows it.
