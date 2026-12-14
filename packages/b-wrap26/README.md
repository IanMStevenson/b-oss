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
`WEB3FORMS_KEY` is an optional Worker secret: the access key of the Web3Forms account that delivers Contact
messages to the maintainer (the same account the project website's contact form uses). Without it, Contact
answers "unavailable" and nothing else is affected. **The owner sets it by hand, once; the deploy does not
touch it:**

```bash
cd packages/b-wrap26 && npx wrangler secret put WEB3FORMS_KEY
```

Paste the key when asked. Never put it in the repository. Web3Forms may refuse calls made from a server on its
free plan; if Contact shows "That didn't send" after the secret is set, check the account's plan first.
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

## Rolling back

The tag `b-wrap26-pre-rebrand` marks the commit deployed as `b-wrap26-v0.10.0` before the rebrand
(b-oss#1158). To put that version back on `wrap26.b-oss.dev` (maintainer-only, as above), either:

- re-run the **Deploy b-wrap26** run for `b-wrap26-v0.10.0` in GitHub Actions and approve it; or
- tag that commit with a new version and push it, then approve the waiting job:

  ```bash
  git tag b-wrap26-v0.10.1 b-wrap26-pre-rebrand && git push origin b-wrap26-v0.10.1
  ```

Either redeploys the Worker, the pages and the renderer image from the tagged commit. The D1 tables
and R2 files are left as they are, so the old code has to be able to read what newer code stored.
That holds only while rebrand changes stay additive.

### Rollback red flags

A PR needs a **ROLLBACK RED FLAG** section (or "none") and must say so if it:

- changes the D1 schema other than by adding a nullable column or a new table (no rename, drop or
  tightening);
- changes what is stored in R2 (`manifest.json`, `stats.json`, card file names or numbering) so old
  code cannot read it;
- renames or removes a binding, Workflow class, Durable Object or Container class, or adds a Wrangler
  migration;
- changes the session cookie's name, format or signing, or the share-link URLs;
- changes the Blipfoto sign-in return address or the scopes asked for;
- changes what is held in the Workflow instance state.

## Still to settle

- Time and cost of a wrap and of a video on Cloudflare.
