# Releasing b-oss

> **Maintainer-only.** This is how the maintainer releases b-ark, using their own accounts and credentials.
> Agents: it applies only if `hostname` starts with `ims-dev-` (see [MAINTAINER-ENVIRONMENT.md](docs/MAINTAINER-ENVIRONMENT.md)).
> Otherwise you are a contributor: don't act on it, but feel free to use it as a model.

How to cut a public release of **b-ark** (Microsoft Store MSIX) and **b-ark-chrome** (Chrome Web Store zip),
which one `b-ark-v*` tag builds together. GitHub installer releases ended at 1.0.7 and there is no Mac build
(see [CONTRIBUTING.md](CONTRIBUTING.md#mac-build)).

## Overview

> **b-ark 1.0.7 (tag `b-ark-v1.0.7`) is the LAST b-ark release on GitHub.** From here on b-ark is released
> through the Microsoft Store only (see "Microsoft Store (MSIX)" below). Installs left on the GitHub build stay on
> 1.0.7. The sections from "Cutting a release" step 3 onward that describe the GitHub installer release
> (draft release, SHA-256, `b-ark-latest`) are kept as a record of how 1.0.7 and earlier were made; the workflow
> that did it has been removed.

Tag-driven. Pushing a `b-ark-v*` tag (e.g. `b-ark-v1.0.8`) fires
[`.github/workflows/release-b-ark.yml`](.github/workflows/release-b-ark.yml) ([b-oss#945](https://github.com/IanMStevenson/b-oss/issues/945)),
which has two jobs that use one GitHub Environment, `b-ark-release`: the b-ark Store MSIX (Windows) and the
b-ark-chrome zip (Linux). Both are attached to the run as artifacts; uploads to the Microsoft Store and the
Chrome Web Store are manual. Each job first checks that the tag matches the version in
`packages/b-ark/package.json`, `packages/b-ark-chrome/package.json` and `packages/b-ark-chrome/manifest.json`
(`b-ark-v1.2.3-rc1` counts as 1.2.3) and that the tagged commit is on `main`. There is no manual dispatch.

The text below about existing installs updating via electron-updater applies to the old GitHub builds only.

Once published, existing b-ark installs at older versions detect the
new release on next launch via electron-updater (which reads
`latest.yml` from the GitHub Releases feed) and prompt the user to
update.

## Microsoft Store (MSIX)

Tracked in [b-oss#805](https://github.com/IanMStevenson/b-oss/issues/805). The Store is now the only route for new b-ark releases (the GitHub installer route above ended with
1.0.7). The Store build is separate from it: it is an unsigned MSIX (the Store signs it), and it skips electron-updater
(`process.windowsStore`), because the Store delivers updates.

1. Do the usual release steps above (changelog, release note, version bump, audit) for the version to submit.
2. Tag the release commit (on `main`) `b-ark-v<version>` and push the tag (see step 5 below). The
   **Release b-ark family** workflow runs, waiting for nothing but the Environment's tag rule. The three Identity
   values from Partner Center (Product identity) are the Environment variables `MSIX_IDENTITY_NAME`,
   `MSIX_PUBLISHER` and `MSIX_PUBLISHER_DISPLAY_NAME`; they must match exactly or the upload is rejected, and
   the build fails if any is empty.
3. Download the `b-ark-msix` artifact and upload the `.appx` in a Partner Center submission. Paste the release
   note into "What's new in this version". The same run's `b-ark-chrome-zip` artifact is the Web Store upload;
   see [packages/b-ark-chrome/RELEASING.md](packages/b-ark-chrome/RELEASING.md).

**Start at sign-in in the Store build** (driven by the Scheduled backups setting). MSIX ignores the registry Run key, so the manifest declares a
`windows.startupTask` (`TaskId` `BArkStartup`, from `packages/b-ark/msix/startup-task-extension.xml`). In
a Store install the main process (`start-at-sign-in.ts`) reads and changes the task through the WinRT
StartupTask API in a small native Node-API add-on (`packages/b-win-startup`, Rust, Windows x64, shared with
b-mobile-pc; built by `build.mjs` in the MSIX workflows and copied beside the app by `electron-builder.store.json`). The
manifest starts the task disabled; the app enables it only while Scheduled backups is on. If the task is
not enabled while Scheduled is on, the app shows a red banner with one action: **Allow b-ark to start when
you sign in** (task merely `Disabled`) or **Open Windows Startup settings** (`DisabledByUser`,
`DisabledByPolicy`, or unreadable; an app cannot re-enable a task the user switched off). The NSIS
installer keeps the registry route. The Windows-touching code is unverified until tested on a real install
(sideload steps are in the PR that added it).

Local equivalent (Windows only; AppX can't be built under Wine):
`npm run dist:store --workspace=packages/b-ark -- --config.appx.identityName=... --config.appx.publisher=... --config.appx.publisherDisplayName=...`

## Components and the common checklist

Each distributable component has its own release process; this file is the b-ark one and holds
the checklist the others follow ([b-oss#444](https://github.com/IanMStevenson/b-oss/issues/444)).

| Component    | How it is released                                                                                           | Process                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| b-ark        | Microsoft Store only: MSIX built in CI from a `b-ark-v*` tag, uploaded by hand                               | This file                                                                                  |
| b-ark-chrome | Zip built in CI from the same `b-ark-v*` tag, uploaded to the Chrome Web Store by hand                       | [packages/b-ark-chrome/RELEASING.md](packages/b-ark-chrome/RELEASING.md)                   |
| b-mobile     | Built and signed in CI from a gated tag; AAB uploaded to Google Play by hand                                 | [packages/b-mobile/docs/RELEASING-android.md](packages/b-mobile/docs/RELEASING-android.md) |
| b-mobile-pc  | Microsoft Store only, via the MSIX workflow ([b-oss#612](https://github.com/IanMStevenson/b-oss/issues/612)) | [packages/b-mobile-pc/README.md](packages/b-mobile-pc/README.md)                           |
| b-api        | Source only: consumers pull it from the repo                                                                 | [packages/b-api/RELEASING.md](packages/b-api/RELEASING.md)                                 |

b-ark and b-ark-chrome share a version number and a CHANGELOG section (1.0.5 shipped both). b-mobile
and b-api version independently.

Every release, whatever the component:

1. **Changelog.** Move `[Unreleased]` into a dated section. `CHANGELOG.md` is the internal technical
   record and is never published.
2. **Release note.** Write it once in `packages/b-site/release-notes/<product>.md`: a `## <version> - <YYYY-MM-DD>`
   heading, newest first, then 500 characters or fewer in plain words, saying what the user will see. The
   site's What's new pages are built from it. Paste the same text into each channel: Play Console, Chrome
   Web Store, Microsoft Store "What's new", and the GitHub release body (b-ark).
3. **Version.** Bump every file that carries the version (listed per component) in one commit.
4. **Generated data is current.** Anything committed that is derived from dependencies or config
   must be regenerated and checked now, not per PR. Today that is only b-mobile's open-source
   licence lists (`npm run licences:generate`, then `npm run licences:check`, in `packages/b-mobile`);
   b-ark, b-ark-chrome and b-api have none.
5. **Release build.** Build with `RELEASE=1` so the in-app version is bare, from a clean tree.
6. **Smoke test the artifact** on a clean machine or profile, including signing in to Blipfoto.
7. **Publish** by the component's own route, then tag and finish the release notes. (b-mobile
   tags first: its tag starts the build.)
8. **Audit.** `node scripts/audit-gate.mjs` (`npm audit --omit=dev` minus the already-dismissed advisories in `scripts/audit-allowlist.json`) must be clean (the b-ark and b-mobile-pc workflows run it);
   anything tolerated is recorded as a dismissed Dependabot alert with a reason.

### Which tags does a change need?

One tag releases a whole family (b-oss#944, b-oss#945): `b-mobile-v*` builds the Android bundle and the
b-mobile-pc Store MSIX, `b-ark-v*` builds the b-ark Store MSIX and the b-ark-chrome zip. Whether a change
needs a family's tag follows the package dependencies:

| Changed package                                | b-mobile family                 | b-ark family                          |
| ---------------------------------------------- | ------------------------------- | ------------------------------------- |
| `b-api`                                        | yes                             | yes                                   |
| `b-view`, `b-visual`                           | yes (b-mobile)                  | yes (via b-view-backup, b-ark-chrome) |
| `backup-engine`, `b-view-backup`, `b-ark-ui-*` | no                              | yes                                   |
| `b-notify-core`                                | yes (b-mobile-pc)               | no                                    |
| `b-mobile`, `b-mobile-pc`                      | yes                             | no                                    |
| `b-ark`, `b-ark-chrome`                        | no                              | yes                                   |
| `b-win-startup` (shared native add-on)         | yes (b-mobile-pc)               | yes (b-ark)                           |
| `b-push`, `b-status`, `b-site`                 | no tag: they deploy from `main` | no tag                                |
| `b-wrap26-*` (nothing ships them yet)          | no tag                          | no tag                                |

The table is a summary; the script is the authority, because it follows the real imports. For each family
it diffs `HEAD` against that family's latest tag and prints whether a release is needed and what it builds:

```bash
git fetch --tags && node scripts/release-impact.mjs                      # each family since its last tag
node scripts/release-impact.mjs --files packages/b-api/src/client.ts   # what a given change would need
```

## Preparing a release PR (agents)

The release PR is prepared by an agent (version numbers, changelog, release note) and merged by Ian, who
then creates the tag. The agent works through this list and puts anything it cannot do in the PR body for
Ian. The family is `b-mobile` (b-mobile + b-mobile-pc, tag `b-mobile-v*`) or `b-ark` (b-ark + b-ark-chrome,
tag `b-ark-v*`); see "Which tags does a change need?" above.

1. **Scope.** `git fetch --tags && node scripts/release-impact.mjs` says whether the family needs a release
   and gives the baseline tag. Read `git log <last tag>..origin/main` for what changed.
2. **Do:**
   - Bump every version file in one commit: b-mobile family, `packages/b-mobile/package.json` and
     `packages/b-mobile-pc/package.json` (same major.minor); b-ark family, root `package.json`,
     `packages/b-ark/package.json`, `packages/b-ark-chrome/package.json` and
     `packages/b-ark-chrome/manifest.json`.
   - Move `[Unreleased]` in `CHANGELOG.md` into a dated section: `## [b-mobile <version>] - <date>` or
     `## [<version>] - <date>`.
   - Write the release note, `## <version> - <date>` then 500 characters or fewer in plain words, in
     `packages/b-site/release-notes/<product>.md` (b-mobile and b-ark; add b-mobile-pc and b-ark-chrome
     when they are being published).
   - b-mobile family only: `npm run licences:generate -w packages/b-mobile` and commit the result.
3. **Check mechanically:** `node scripts/release-check.mjs <family> <version>` must show no FAIL. It checks
   the version files, the release note and its length, the changelog section, the licence lists (b-mobile),
   the b-ark store listing limits and `npm audit`. A WARN (no note for b-mobile-pc or b-ark-chrome) is fine
   if that product is not being published this time.
4. **Check by judgement.** From `git diff <last tag>..origin/main`, list the changes a user would notice and
   for each say whether these still match the app, proposing the edit in the same PR: the settings
   reference (`packages/b-site/src/pages/settings-reference.astro`), the product's user guide
   (`b-mobile-guide`, `b-ark-guide`, `b-ark-chrome-guide`), and the store listing text in
   `packages/*/store/listing.md`. Put the result, including "nothing needed", in the PR body.
5. **Remind Ian**, in the PR body: smoke-test the built artefact on a clean machine including signing in;
   paste the release note into each store's "What's new"; approve the tag run and upload the artefacts by
   hand.

## Invariants (read once, internalise)

1. **All version files bump together.** Root `package.json`,
   [packages/b-ark/package.json](packages/b-ark/package.json),
   [packages/b-ark-chrome/package.json](packages/b-ark-chrome/package.json) and
   [packages/b-ark-chrome/manifest.json](packages/b-ark-chrome/manifest.json) must match
   (the 1.0.5 release commit changed all four).
   Root drives the in-app version (via [scripts/version.mjs](scripts/version.mjs)
   → `version.generated.json` → `__APP_VERSION__`); b-ark drives the
   installer filename and `app.getVersion()`.
2. **`RELEASE=1` is required at build time** for the in-app version to be
   bare `0.1.0` rather than dev-style `0.1.0.<commits>.<build>`. The CI
   workflow sets this on its `version:bump` step; locally use
   `npm run build:release` or set `$env:RELEASE='1'` before
   `npm run dist:win`.
3. **Never re-publish a tag.** Once `b-ark-v0.1.0` is published and someone
   has installed it, you cannot ship a fix as another `b-ark-v0.1.0` —
   electron-updater compares version strings and "same version" means
   "no update available", so the broken install is stuck. Bump the
   patch instead. Re-publishing is only safe if you are absolutely
   certain no one (you included) has downloaded the release yet.
4. **GitHub release finalisation is manual** every time: ensure "Set as
   the latest release" is ticked, paste GitHub's own SHA-256 digest for
   the .exe into the notes (per [SECURITY.md](SECURITY.md); drops out
   once Authenticode signing lands), then click Publish.
5. **Smoke-test OAuth.** `MAIN_VITE_BLIPFOTO_CLIENT_ID` is inlined into
   the main-process bundle at build time. The only way to verify it
   actually made it is to install the shipped .exe on a clean machine
   and click _Add account_ — if Blipfoto's auth page opens, the env
   var made it; if you see "`MAIN_VITE_BLIPFOTO_CLIENT_ID is not set`",
   it didn't.

## Prerequisites (once per repo)

- GitHub Environment `b-ark-release`, with a deployment tag policy limiting it to `b-ark-v*`, plus a tag
  ruleset for `b-ark-v*` (as for `b-mobile-v*`). It holds:
  - secrets `BLIPFOTO_CLIENT_ID` (b-ark's client ID; surfaced to the build as `MAIN_VITE_BLIPFOTO_CLIENT_ID`,
    the `MAIN_VITE_` prefix being required by electron-vite v5 for the main process) and
    `VITE_CHROME_CLIENT_ID` (b-ark-chrome's; written to a repo-root `.env.local` in the Chrome job);
  - variables `MSIX_IDENTITY_NAME`, `MSIX_PUBLISHER`, `MSIX_PUBLISHER_DISPLAY_NAME`.

  Both client IDs ship inside the built apps, so the Environment limits who can start a build rather than
  hiding them. A job fails with a named error if any value is empty.

- Branch protection on `main` requires changes via PR with passing CI and code-owner review.
- Code-signing secrets (`WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`) were never set: the old GitHub installer
  shipped unsigned; the Store signs the MSIX.

## Cutting a release

Steps 1, 2 and 4 apply to every release. Step 3 (local installer), step 6 and the sections after it describe
the GitHub installer route that ended at 1.0.7. Step 5 is how a Store release starts.

### 1. Pre-flight on a clean working tree

```powershell
git status                                    # clean tree
git pull
npm ci
npm run typecheck
npm run lint
npm test
node scripts/audit-gate.mjs                        # same gate CI enforces (npm audit minus scripts/audit-allowlist.json)
npm run build:release                         # writes bare version into version.generated.json
```

Review the [Dependabot queue](https://github.com/IanMStevenson/b-oss/pulls?q=is%3Aopen+author%3Aapp%2Fdependabot) —
merge or defer each open PR before tagging.

### 2. Update CHANGELOG.md

Move the contents of the `[Unreleased]` section in
[CHANGELOG.md](CHANGELOG.md) into a new section headed with the
target version and today's date, e.g. `## [0.1.1] - 2026-06-15`.
Leave a fresh empty `[Unreleased]` section above it for the next
cycle. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

`CHANGELOG.md` is the internal technical record and is never published. Write the user-facing
release note separately in `packages/b-site/release-notes/<product>.md` (500 characters
max, plain words); you'll paste it into GitHub at step 6.

### 3. Local dry-run installer

Verifies packaging end-to-end before any tag is pushed.

```powershell
$env:RELEASE='1'
npm run dist:win --workspace=packages/b-ark
Remove-Item Env:RELEASE
```

**On Linux** (no Windows machine handy, no Wine installed on the host):

```bash
./scripts/build-win-docker.sh --release
```

Runs electron-builder's official Wine-bundled image
(`electronuserland/builder:wine`) via a disposable `docker run --rm` — same
output path, nothing left behind on the host or in the image.

Install `packages/b-ark/dist-electron/b-ark Setup <version>.exe`, launch it,
**open About** (expect bare version, e.g. `0.1.0` — never `0.0.0-dev` and
never `0.1.0.<commits>.<build>`), then **click Add account and confirm
OAuth opens a Blipfoto auth page** (proves `MAIN_VITE_BLIPFOTO_CLIENT_ID`
made it into the bundle). If both check out, the release is safe to push.

### 4. Bump versions

For a patch release (e.g. 0.1.0 → 0.1.1) — all version files in
lockstep per invariant #1:

```powershell
npm version 0.1.1 --no-git-tag-version
npm version 0.1.1 --workspace=packages/b-ark --no-git-tag-version
npm version 0.1.1 --workspace=packages/b-ark-chrome --no-git-tag-version
# then set "version" in packages/b-ark-chrome/manifest.json to 0.1.1 by hand
```

(`npm version patch` is a shorthand for the version arithmetic, but
it only operates on one package and creates a git tag we don't want
yet — using explicit version strings + `--no-git-tag-version` keeps
both bumps under our control.)

Commit:

```powershell
git add package.json packages/b-ark/package.json packages/b-ark-chrome/package.json \
  packages/b-ark-chrome/manifest.json package-lock.json CHANGELOG.md
git commit -m "Release v0.1.1"
git push origin main
```

### 5. Tag and push

```powershell
git tag -a b-ark-v0.1.1 -m "b-ark v0.1.1"
git push origin b-ark-v0.1.1
```

In VS Code: Command Palette → **Git: Push Tags** (the default sync
button does not push tags). The **Release b-ark family** workflow fires within a few seconds —
watch at https://github.com/IanMStevenson/b-oss/actions, expect 5–10
minutes. The tag must match all three version files and be on `main`, so tag after the release commit is
merged.

### 6. Finalise the draft release (GitHub installer route, ended at 1.0.7)

When the workflow finished, a draft appeared at
https://github.com/IanMStevenson/b-oss/releases with three assets
attached. Click _Edit_ and:

1. Ensure **Set as the latest release** is ticked (we're past 1.0 now —
   this replaces the old "Set as a pre-release" step from the pre-1.0
   era).
2. Copy the SHA-256 digest GitHub already computes for
   `b-ark Setup <version>.exe` — visible next to the asset in the draft
   editor, or via `gh api repos/IanMStevenson/b-oss/releases/<id> --jq
'.assets[] | select(.name | endswith(".exe")) | .digest'`. No manual
   hashing needed; GitHub generates this itself for every uploaded
   asset.
3. Write release notes — paste the release note from
   `packages/b-site/release-notes/<product>.md` as the body, then add the SHA-256 and
   limitations footer. Template:

   ```
   <one-line headline of what changed>

   <release note for this version, unchanged>

   **Known limitations**: Windows x64 only; Mac build not yet shipped; unsigned installer.

   **SHA-256** (`b-ark Setup <version>.exe`): <paste digest, e.g. sha256:...>

   Please report issues at https://github.com/IanMStevenson/b-oss/issues.
   ```

4. Click **Publish release**.

**The "latest download" link updates itself.** Publishing a `b-ark-v*` release runs the
`b-ark latest download` workflow (`.github/workflows/b-ark-latest.yml`), which copies the installer
to a permanent release, `b-ark-latest`, as `b-ark-Setup.exe`. The website, README and user guide link
to `https://github.com/IanMStevenson/b-oss/releases/download/b-ark-latest/b-ark-Setup.exe`, so nothing
needs editing per release. Check the workflow run went green (it verifies the SHA-256). If it didn't,
re-run it from the Actions tab with the tag (e.g. `b-ark-v1.0.6`). Never edit or delete `b-ark-latest` by
hand. Only b-ark releases (`b-ark-v<number>`, or an old `v<number>`) feed it; b-mobile and pre-releases are ignored.

**Updates do not use GitHub's "Latest" flag.** Installed b-ark apps read their update feed (`latest.yml`,
the installer and its blockmap) from the same permanent `b-ark-latest` release
(`packages/b-ark/src/main/updater.ts`), so another package's release can't break them. The tick
box on a b-ark release is no longer load-bearing, and nothing about b-mobile or other packages'
releases affects updates. The workflow refuses to publish a feed whose `latest.yml` doesn't match the
installer (version, file name and SHA-512), and finishes by fetching the public feed address.

Versions before the one that introduced this (1.0.5 and older) still use GitHub's Latest flag, so
the first release carrying the change must be published with **Set as the latest release** ticked, once,
for those installs to find it.

### Holding a release back (publish as a pre-release first)

When someone else should test the installer before anyone is pointed at it, publish the draft with
**Set as a pre-release** ticked and **not** "Set as the latest release". A pre-release is ignored by
the `b-ark latest download` workflow (its `if` skips pre-releases) and by the in-app updater
(`allowPrerelease = false`), so `b-ark-latest` (the website download link and the update feed for
current installs) stays on the previous version. The tester downloads the installer from the
pre-release's own page.

To promote it after sign-off:

1. Edit the release: untick **Set as a pre-release** and tick **Set as the latest release** (the
   tick matters once, for the first release carrying the `b-ark-latest` feed; see above).
2. Run the workflow by hand: Actions → **b-ark latest download** → Run workflow with the tag, or
   `gh workflow run b-ark-latest.yml -f tag=b-ark-v1.0.6`. Changing a pre-release into a release
   fires GitHub's `released` event, which the workflow does not listen to (it runs on `published`),
   so it will not start on its own.
3. Check the run is green and `https://github.com/IanMStevenson/b-oss/releases/download/b-ark-latest/latest.yml`
   names the new version.

### 7. Smoke-test from a second machine

Download the published .exe on a different machine (or fresh VM), install,
launch, **check About shows the bare version**, **click Add account and
complete OAuth**, run a small backup. Catches the class of bug where dev
machine state masks a problem in the shipped artifact.

## Failure modes

Symptoms seen in the wild, with the diagnosis:

- **`MAIN_VITE_BLIPFOTO_CLIENT_ID is not set`** in the shipped app at
  OAuth time — the env was set on the wrong workflow step. Vite inlines
  `import.meta.env.MAIN_VITE_*` at build time, so the env must be on
  the `npm run build --workspace=packages/b-ark` step, not the publish
  step that just runs electron-builder.
- **Workflow fails with `Application entry file "dist\main\index.js" …
is corrupted`** — electron-builder was asked to package b-ark but
  b-ark itself was not built. The workflow's b-ark build step is
  required between the library builds and the publish step;
  `npm run release` is bare `electron-builder` and does not rebuild.
- **`HttpError: 404 Not Found` on
  `api.github.com/repos/<owner>/b-oss/releases`** — the
  [electron-builder publish target](packages/b-ark/electron-builder.json)
  `publish.owner` does not match the actual GitHub owner. Despite
  GitHub's HTML URLs being case-insensitive, the API treats
  `ianstevenson` and `IanMStevenson` as different identifiers — use
  the canonical case (`IanMStevenson`).
- **About dialog shows `0.0.0-dev` in the installed app** — the CI
  build ran without `RELEASE=1` (or without `version.generated.json`
  having been written). Confirm the workflow's `version:bump` step
  has `RELEASE: '1'` in its env block.
- **About dialog shows `0.1.0.<commits>.<build>` in the installed
  app** — same root cause as above, but `version:bump` ran without
  `RELEASE=1`. Bare version requires the env var.
- **Workflow fails at `npm run release` with "GitHub Personal Access
  Token is not set"** — repo workflow permissions are not Read+Write.
  Fix in Settings → Actions → General.
- **`git push origin main` rejected with
  `Changes must be made through a pull request`** — main is protected.
  Push to a branch, open a PR, wait for CI. The admin bypass exists for
  release-critical fixes; use sparingly.
- **SmartScreen blocks the .exe entirely** — expected for the first
  downloads of an unsigned binary from a new publisher. _More info →
  Run anyway_ is the documented escape hatch. Reputation accrues with
  downloads; persistent blocking is the argument for Authenticode
  (deferred — see [kick-off/TODO.md](kick-off/TODO.md)).
- **Need to retract a broken release** — delete the GitHub release
  (`gh release delete b-ark-v0.1.x --yes --cleanup-tag`), bump to the next
  patch version, cut a new release. Do not re-tag the same version
  once anyone has downloaded — electron-updater compares version
  strings and "same version" reads as "no update needed", leaving the
  broken install stuck.
- **Two draft releases appear for the same tag** — a `.exe` +
  `latest.yml` draft and a separate `.exe.blockmap`-only draft.
  Reproduced on both the 1.0.2 and 1.0.3 attempts; looks like an
  electron-builder GitHub-provider race uploading multiple assets
  right after tag creation, not anything in our config. Recovery:
  download the blockmap from the orphan draft
  (`gh api repos/<owner>/b-oss/releases/assets/<id> -H "Accept:
application/octet-stream" > blockmap`), upload it to the correct
  draft (`gh api --method POST -H "Content-Type:
application/octet-stream"
"https://uploads.github.com/repos/<owner>/b-oss/releases/<id>/assets?name=<exe>.blockmap"
--input blockmap`), then delete the now-empty orphan draft. Always
  check the release's asset count/list before trusting it — don't
  assume the first draft you see is complete.

## When the release process itself changes

Update this file in the same PR. The release runbook drifts faster
than any other doc because it lives at the seam between code, config,
and external services; out-of-date here costs an entire release cycle
to discover.
