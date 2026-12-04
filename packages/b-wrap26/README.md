# b-wrap26

The unofficial year-in-review for a Blipfoto journal (b-oss#1087): the Cloudflare Worker, its D1
records and the workflow that makes each wrap. Design: [docs/b-wrap26/](../../docs/b-wrap26/). The
logic is in `b-wrap26-core`; the cards are drawn by `b-wrap26-render`.

The pages are in `web/` (plain TypeScript, styled from `b-visual`), built into `public/`.

**Not complete:** no video yet.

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

Push a `b-wrap26-v*` tag on a commit of `main` and approve the waiting job. The workflow runs
`scripts/deploy.mjs`, which creates the D1 database and R2 bucket if they are missing, loads the
schema, makes the Worker's keys the first time, and deploys the Worker and the renderer image to
`wrap26.b-oss.dev`.

Needed once:

- The account on the Workers Paid plan, with R2 turned on.
- A Cloudflare API token with, for the account: Workers Scripts, D1, Workers R2 Storage and
  Containers (all Edit); and for the `b-oss.dev` zone: Workers Routes and DNS (Edit), Zone (Read).
- A GitHub Environment `b-wrap26`, limited to the tag pattern and requiring approval, holding the
  values listed in [CI-SECRETS.md](../../docs/CI-SECRETS.md).

A new column in an existing table needs applying by hand: the schema load only adds missing tables.

## Still to settle

- Whether Blipfoto's web-app sign-in needs the client secret on the first redirect. It is not sent.
- Time and cost of a wrap on Cloudflare.
- That the Worker can start the renderer container: the local container emulation does not work
  under rootless Docker, so only a deploy shows it.
