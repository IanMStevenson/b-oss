#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson
//
// Foldable / large-screen checks on the headless emulator (b-oss#1070). See README.md.
//   node foldable-checks.mjs [--apk <debug.apk>] [--out <dir>]
// Needs the emulator booted (emu.sh start). Drives the display through the sizes Google's adaptive
// app quality guidelines name (https://developer.android.com/docs/quality-guidelines/adaptive-app-quality),
// using `wm size` + a rotation change, which the app sees as the same configuration changes a fold,
// unfold or resize produce. There is no hinge, so this does not exercise Jetpack WindowManager
// posture APIs (the app uses none). State is seeded through the app's own plugins, no real account.
// Always restores the display size and rotation on exit.

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';
import * as L from './lib.mjs';

const { values: o } = parseArgs({
  options: { apk: { type: 'string' }, out: { type: 'string', default: './foldable-results' } },
});
mkdirSync(o.out, { recursive: true });

// Sizes in dp, from Google's adaptive app quality guidelines and Play's foldable screenshot guide.
// The emulator's software renderer caps a display at 1920 px on either axis (the screen grab comes
// back at most 1920 wide or tall), so the density is lowered where needed to keep the dp size right.
// Screenshots for Play's pixel sizes are scaled from these.
const MAX_PX = 1920;
const SIZES = {
  phone: [412, 915],
  'folded-10x16': [600, 960],
  'unfolded-1x1': [802, 802],
  'unfolded-4x3': [1024, 768],
};
/** The display (px) and density for a dp size, at 420 dpi or lower if the cap needs it. */
function display([wdp, hdp]) {
  const dpi = Math.min(420, Math.floor((MAX_PX * 160) / Math.max(wdp, hdp)));
  return { dpi, w: Math.round((wdp * dpi) / 160), h: Math.round((hdp * dpi) / 160) };
}

const results = [];
let current = null;
function check(name, ok, detail = '') {
  const status = ok ? 'PASS' : 'FAIL';
  results.push({ check: current, name, ok: !!ok, status, detail });
  console.log(`${status}  [${current}] ${name}${detail ? ` — ${detail}` : ''}`);
}

const ADB = `${process.env.ANDROID_HOME ?? `${homedir()}/Android/Sdk`}/platform-tools/adb`;
/** Full-frame PNG of the emulator display (status bar included), as Play's screenshots are. */
function screencap(file) {
  const png = execFileSync(ADB, ['-s', L.SERIAL, 'exec-out', 'screencap', '-p'], {
    maxBuffer: 64 << 20,
  });
  writeFileSync(file, png);
}

function setSize(dp, rotation = 0) {
  const d = display(dp);
  L.sh(`wm size ${d.w}x${d.h}`);
  L.sh(`wm density ${d.dpi}`);
  L.sh('settings put system accelerometer_rotation 0');
  L.sh(`settings put system user_rotation ${rotation}`);
}
function restoreDisplay() {
  L.sh('wm size reset');
  L.sh('wm density reset');
  L.sh('settings put system user_rotation 0');
  L.sh('settings put system accelerometer_rotation 1');
}

const ACCOUNT = {
  id: 'emu-1',
  username: 'emulator-test',
  avatarUrl: null,
  appTokenScope: 'read,write',
  hasServiceToken: false,
  notificationRegistrationId: null,
  notificationStatus: null,
};
async function seed(c) {
  await c.evaluate(`(async () => {
    const P = Capacitor.Plugins;
    await P.Preferences.set({ key: 'b-mobile:accounts', value: JSON.stringify({ accounts: [${JSON.stringify(ACCOUNT)}], activeAccountId: 'emu-1' }) });
    await P.Preferences.set({ key: 'b-mobile:device-prefs', value: JSON.stringify({ schema: 2, overrides: { seenFirstRunExplainer: true } }) });
    await P.SecureStorage.internalSetItem({ prefixedKey: 'capacitor-storage_token:emu-1:app', data: JSON.stringify('dev-token-not-real'), sync: false });
    return true; })()`);
}
const tap = (c, label) =>
  c.evaluate(
    `(() => { const e=[...document.querySelectorAll('ion-item,button,ion-button')].find(x=>x.innerText.trim()===${JSON.stringify(label)}); if(!e) return false; e.click(); return true; })()`,
  );

/** What the page reports about itself right now. */
const probe = (c) =>
  c.evaluate(`(() => {
    const q = document.querySelector('input[type=search]');
    return { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, path: location.pathname,
      marker: window.__fold ?? null, typed: q ? q.value : null };
  })()`);

async function foldChecks() {
  L.stop();
  if (o.apk) L.adb('install', '-r', '-d', o.apk);
  L.clearData();
  setSize(SIZES.phone);
  L.launch();
  const c = await L.connect();
  await c.waitFor(`document.querySelector('ion-menu')`);
  await seed(c);
  await c.close();
  L.stop();
  L.launch();
  const c2 = await L.connect();
  await c2.waitFor(`document.querySelector('ion-menu')`);
  await L.sleep(2000);

  // A screen with a typed value, and a marker only a surviving page would still hold.
  await tap(c2, 'Search');
  await L.sleep(1500);
  await c2.evaluate(`document.querySelector('ion-menu').close(false)`).catch(() => {});
  await c2.waitFor(`document.querySelector('input[type=search]')`);
  await c2.evaluate(`(() => {
    const i = document.querySelector('input[type=search]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'fold test');
    i.dispatchEvent(new Event('input', { bubbles: true }));
    window.__fold = 'alive';
    return true; })()`);
  const start = await probe(c2);
  const pid0 = L.pid();
  check(
    'typed text and marker set on Search',
    start.typed === 'fold test' && start.marker === 'alive',
  );

  // Each step is a size (and rotation) the app must adapt to without restarting.
  const steps = [
    ['folded-10x16', SIZES['folded-10x16'], 0],
    ['unfolded-1x1', SIZES['unfolded-1x1'], 0],
    ['unfolded-4x3', SIZES['unfolded-4x3'], 0],
    ['unfolded-4x3-rotated', SIZES['unfolded-4x3'], 1],
    ['unfolded-4x3', SIZES['unfolded-4x3'], 0],
    ['unfolded-1x1-rotated', SIZES['unfolded-1x1'], 1],
    ['folded-10x16', SIZES['folded-10x16'], 0],
    ['phone', SIZES.phone, 0],
  ];
  for (const [name, size, rot] of steps) {
    setSize(size, rot);
    const [W, H] = rot % 2 ? [size[1], size[0]] : size;
    // Poll for the viewport to reach the new width (up to 8 s) and report how long it took.
    const t0 = Date.now();
    let p;
    do {
      await L.sleep(500);
      p = await probe(c2).catch((e) => ({ error: e.message }));
    } while (!p.error && Math.abs(p.w - W) > 2 && Date.now() - t0 < 8000);
    await L.sleep(1000);
    p = await probe(c2).catch((e) => ({ error: e.message }));
    console.log(`  ${name}: viewport settled after ~${Date.now() - t0 - 1000} ms`);
    const where = `${name}${rot ? ` (rot ${rot * 90})` : ''}`;
    check(`${where}: same process`, L.pid() === pid0, `${pid0} -> ${L.pid()}`);
    if (p.error) {
      check(`${where}: page still reachable`, false, p.error);
      continue;
    }
    check(`${where}: content fills the display width`, Math.abs(p.w - W) <= 2, `${p.w} dp of ${W}`);
    check(
      `${where}: content fills the display height (less system bars)`,
      p.h >= H - 120 && p.h <= H + 2,
      `${p.h} dp of ${H}`,
    );
    check(`${where}: page not reloaded (marker kept)`, p.marker === 'alive');
    check(`${where}: typed text kept`, p.typed === 'fold test', String(p.typed));
    check(`${where}: same screen`, p.path === start.path, `${start.path} -> ${p.path}`);
  }

  // Screenshots at the three Play foldable sizes, on Browse (no route out, so an empty state, only
  // for a smoke check of the layout; the listing set is taken separately with the demo account).
  await tap(c2, 'Browse');
  await L.sleep(1500);
  for (const name of ['folded-10x16', 'unfolded-1x1', 'unfolded-4x3']) {
    setSize(SIZES[name]);
    await L.sleep(2500);
    screencap(`${o.out}/browse-${name}.png`);
  }
  check(
    'no uncaught page errors during the run',
    c2.errors.filter((e) => e.startsWith('exception')).length === 0,
    c2.errors.join(' | '),
  );
  await c2.close();
}

current = 'fold';
try {
  await foldChecks();
} catch (e) {
  check('check ran to completion', false, e.message);
} finally {
  restoreDisplay();
}
writeFileSync(
  `${o.out}/results.json`,
  JSON.stringify({ at: new Date().toISOString(), results }, null, 2),
);
const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} passed, ${failed} failed`);
console.log(
  'Not automated: split screen / freeform windows, external keyboard, mouse and stylus (see README).',
);
process.exit(failed ? 1 : 0);
