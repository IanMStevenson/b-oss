# b-wrap26

The year-in-review (an official Blipfoto experiment) for a Blipfoto journal (b-oss#1087): the Cloudflare Worker, its D1
records and the workflow that makes each wrap. Design: [docs/b-wrap26/](../../docs/b-wrap26/). The
logic is in `b-wrap26-core`; the cards are drawn by `b-wrap26-render`.

The pages are in `web/` (plain TypeScript, styled from `b-visual`), built into `public/`.

## Tests

On a fresh clone, from the repository root (Node 22.12 or later):

```bash
npm ci
node scripts/ci-scope.mjs run test --packages b-wrap26,b-wrap26-core,b-wrap26-render
```

Use this rather than `npm test -w @b-oss/b-wrap26`, which skips the repository's test
configuration and fails on a fresh clone.

## Running it locally

Needs Node 22.12 or later, `npm ci`, Docker (the renderer uses host networking) and
`VITE_BLIPFOTO_CLIENT_ID` in the repository's `.env.local`. The script rewrites this package's
`.dev.vars`.

```bash
npm run image -w @b-oss/b-wrap26-render
npm run dev -w @b-oss/b-wrap26            # http://127.0.0.1:8787/ (HOST=<address> to use another)
```

Blipfoto is replaced by `scripts/stand-in.mjs`: its sign-in page asks which public journal to wrap
and reads are made with the app's own client id.

## Configuration

Plain settings are in `wrangler.toml`: `REDIRECT_URI`, `MAX_RENDERS`, `MONTHLY_CAP` and `ADMINS` (the Blipfoto usernames, comma-separated, who may open the admin screen at `/#admin`).
`BLIPFOTO_CLIENT_ID`, `TOKEN_KEY` (32 random bytes, base64) and `SIGNING_KEY` are Worker secrets.
Locally, `.dev.vars` holds the secrets and overrides `REDIRECT_URI`.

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

A new column in an existing table needs applying by hand: the schema load does not alter existing tables.

## Still to settle

- Time and cost of a wrap and of a video on Cloudflare.
