# b-mobile headless emulator rig

Automates the device checks the Playwright web harness cannot see, on a headless Android emulator
([b-oss#796](https://github.com/IanMStevenson/b-oss/issues/796)). It drives the real Capacitor
WebView over CDP and uses `adb shell` for system actions. No phone is involved: every adb call is
pinned to the emulator serial (`emulator-5554`, override `EMU_SERIAL`/`EMU_PORT`).

| File                         | What                                                                      |
| ---------------------------- | ------------------------------------------------------------------------- |
| `emu.sh`                     | `setup` (install emulator + image, create AVD), `start`, `stop`, `status` |
| `run-checks.mjs`             | The checks; writes `results.json` and screenshots                         |
| `foldable-checks.mjs`        | Fold, unfold, rotate and resize checks and Play's foldable sizes (below)  |
| `lib.mjs`                    | adb helpers and a minimal CDP client                                      |
| `build-sender.sh`, `sender/` | A tiny test "gallery" APK that shares an image with a URI grant           |

## Prerequisites

- `/dev/kvm` readable by your user (group `kvm`: `sudo usermod -aG kvm $USER`, then a new login).
- Android SDK at `~/Android/Sdk` (`ANDROID_HOME`) with cmdline-tools, build-tools, a platform, JDK 17+, Node 22+ (built-in `WebSocket`).
- Behind an egress proxy (the maintainer's dev VMs use squid), SDK downloads go through it; `emu.sh setup`
  passes the proxy to the JVM and retries on the rate-limit `403`s. First run downloads ~2 GB.

## Run

```bash
cd packages/b-mobile/scripts/emulator
./emu.sh setup && ./emu.sh start              # boots in ~75 s cold

# debug APKs: build each branch in its own worktree (see the root CLAUDE.md, "Debug build beside the Play build")
#   npm run build:android-debug -w @b-oss/b-mobile && (cd packages/b-mobile && npx cap sync android) \
#     && (cd packages/b-mobile/android && ./gradlew assembleDebug --max-workers=2)
./build-sender.sh /tmp/emu/sender.apk
node run-checks.mjs --main /tmp/emu/main.apk --integ /tmp/emu/integ.apk --sender /tmp/emu/sender.apk --out /tmp/emu/results
# one check only: --only update | start | links | share | back | resume | offline
./emu.sh stop
```

Exit status is non-zero only for `FAIL`. `WARN` marks a known finding the rig records without
failing (see below). The two APKs can be any two builds: "main" is the old build installed first,
"integ" is the one installed over it.

## What it checks

| Check                            | How                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `update`                         | Install old build, seed accounts/device prefs and a fake secure-storage token through the app's own plugins, `install -r` the new build over it, compare the on-disk prefs files and read everything back (prefs, token, account in the menu, dark theme)                                                                                                                                                |
| `start`                          | Cold start with cleared data reaches Browse, no console errors                                                                                                                                                                                                                                                                                                                                           |
| `links`                          | `bmobile-debug://entry/…` and `user/…` cold and warm; malformed escape ignored; `https://www.blipfoto.com/…` not handled by default, handled after opting in (via the preference, as a user does): 10 cold starts, each landing on the entry with one Back to Browse. A "System UI isn't responding" dialog just after a cold boot swallows Back; rerun the check                                        |
| `share`                          | Sender APK shares a PNG with a read grant, cold and warm; expects `/compose`                                                                                                                                                                                                                                                                                                                             |
| `back`                           | Back on Browse is swallowed; Back from Map, Search, Settings and Help returns to Browse; Back with the menu open closes it                                                                                                                                                                                                                                                                               |
| `resume`                         | Background 4 s and resume keeps the screen; kill in background and relaunch starts cleanly                                                                                                                                                                                                                                                                                                               |
| `oauth` (opt-in, `--only oauth`) | Real sign-in with a test account of your own through the in-app WebView: fills the login form, approves, checks the app returns signed in with a stored token. Needs `~/.config/b-mobile/emulator-account.env` (`BLIPFOTO_USER`, `BLIPFOTO_PASSWORD`, mode 600), read only from that file; never printed, logged, screenshotted or written to results. One login per run; skipped if the file is missing |
| `offline`                        | Airplane mode (`cmd connectivity airplane-mode`) shows "You seem to be offline"; restoring it clears that                                                                                                                                                                                                                                                                                                |

The default checks seed a made-up token and account and use no real account. Only the opt-in
`oauth` check uses a real test account, and no credential or token value is logged or stored in results.

### Reaching Blipfoto (for `oauth`, or to see real feeds)

By default the emulator has no route out, so feeds show "can't reach Blipfoto". To go through a
proxy on the host (such as squid), after `emu.sh start` run
`adb -s emulator-5554 shell settings put global http_proxy 10.0.2.2:3128` (and
`... settings put global http_proxy :0` to undo). Images from CDNs the proxy does not allow still
fail, which the rig treats as known noise. The default checks do not need this (the offline check
expects the unreachable baseline).

## Cost

Measured on a Linux VM (15 GB RAM, 2 vCPU emulator, API 35 `google_apis` x86_64):
full run of all checks about 2m40s after boot; emulator peak about 4.3 GB RSS (one at a time);
cold boot about 75 s; first-time `setup` about 20 min through the proxy.

## Limits (what it cannot do)

- **No route to Blipfoto by default** (see above); the native API base is fixed to `api.blipfoto.com`, so there is no stub switch. FCM push and anything needing real account data beyond sign-in are not covered and stay manual.
- **The emulator WebView is old (124).** On it `new URL('bmobile-debug://entry/1').host` is empty, so
  custom-scheme links reach the app (asserted) but the resolver cannot route them: recorded as
  `WARN`. Phones with a current WebView are not affected by the emulator's version; the rig cannot
  show which WebView versions are.
- `am start` cannot grant MediaStore URIs, hence the sender APK.
- A scripted click on a side-menu item leaves the menu open (a real tap closes it), so `back`
  closes the menu through its API before pressing Back.
- Known harmless console noise is filtered and listed in `run-checks.mjs` (`favicon.ico` 404,
  "Error injecting safe area CSS", map tiles with no route).
- Playwright `connectOverCDP` does not work against Android WebView (it rejects
  `Browser.setDownloadBehavior`), hence the small raw-CDP client in `lib.mjs`.

## Foldable and large-screen checks

`AVD=bmobile-fold EMU_PORT=5556 AVD_LCD=2688x2016 ./emu.sh setup`, then `start` with the same variables, then
`node foldable-checks.mjs --apk <debug.apk> --out <dir>` (b-oss#1070). The AVD's own screen is 2688x2016 at 420 dpi so it
can show every size Google Play's [adaptive app quality guidelines](https://developer.android.com/docs/quality-guidelines/adaptive-app-quality)
and [screenshot guide](https://developer.android.com/google/play/requirements/screenshots-android-cli) name (folded
1260x2016, unfolded 1:1 2106x2106, unfolded 4:3 2688x2016 px); the script moves between them with `wm size`, plus
rotation. (On the phone-sized AVD a resized display is capped at about 1920 px, hence the dedicated AVD.) At each step
it checks the app is the same process and page (no restart), typed text and the screen are kept, and the content fills
the display (no letterboxing). The viewport takes up to a few seconds to settle after a size change, so it polls for it.
It restores the display size and rotation on exit. Use a separate AVD name and port when another session is using the
emulator: `emu.sh stop` kills every emulator of the same AVD name.

Limits: `wm size` gives the same configuration changes a fold produces but there is no hinge, so Jetpack WindowManager
posture APIs are not exercised (b-mobile uses none). Split screen and freeform windows, an external keyboard, mouse and
stylus are not automated: check them by hand on the emulator. Scroll position across size changes is not checked either, and the script covers the Search screen only.

`emu.sh start` refuses to boot with less than 6000 MB of memory available (`EMU_MIN_FREE_MB` overrides). The `oauth`
check reads its sign-in from `~/.config/b-mobile/emulator-account.env`; `EMU_ACCOUNT_ENV` points it at another file.
