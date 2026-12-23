#!/usr/bin/env node
// The dependency audit gate (b-oss#1083): `npm audit --omit=dev` fails on any high or critical advisory
// except those listed in scripts/audit-allowlist.json, which are advisories accepted with a recorded
// reason (and dismissed on GitHub where there is a Dependabot alert). Replaces `npm audit --omit=dev --audit-level=high` in the release and nightly
// workflows so an accepted advisory with no available fix does not block a release, while a new one still does.
//
//   node scripts/audit-gate.mjs        # exit 1 and list the advisories if any are not allowed

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BLOCKING = new Set(['high', 'critical']);

/** On Windows npm is npm.cmd, which spawn cannot start without a shell (it fails with no exit status).
 * The command and arguments are fixed, so the shell is safe. */
export function spawnOptions(platform = process.platform) {
  return { shell: platform === 'win32' };
}

/** Runs the production audit as JSON. `spawn` and `platform` are injectable for the test. */
export function runAudit(spawn = spawnSync, platform = process.platform) {
  return spawn('npm', ['audit', '--omit=dev', '--json'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 << 20,
    ...spawnOptions(platform),
  });
}

/** The GHSA id at the end of an advisory URL, or the URL itself. */
function idOf(advisory) {
  return advisory.url?.split('/').pop() || String(advisory.source ?? advisory.title);
}

/** Splits an `npm audit --json` report into blocking advisories that are not allowed, and allowed ones seen. */
export function evaluate(report, allowed) {
  const blocked = new Map();
  const ignored = new Set();
  for (const [name, vuln] of Object.entries(report.vulnerabilities ?? {})) {
    for (const via of vuln.via ?? []) {
      if (typeof via === 'string' || !BLOCKING.has(via.severity)) continue;
      const id = idOf(via);
      if (id in allowed) ignored.add(id);
      else
        blocked.set(id, {
          id,
          severity: via.severity,
          package: via.name ?? name,
          title: via.title,
        });
    }
  }
  return { blocked: [...blocked.values()], ignored: [...ignored] };
}

function main() {
  const { advisories } = JSON.parse(
    readFileSync(join(ROOT, 'scripts/audit-allowlist.json'), 'utf8'),
  );
  const r = runAudit();
  let report;
  try {
    report = JSON.parse(r.stdout);
  } catch {
    console.error(
      `audit-gate: could not read npm audit output (exit ${r.status}): ${r.error?.message ?? (r.stderr || r.stdout)}`,
    );
    process.exit(1);
  }
  if (report.error) {
    console.error(
      `audit-gate: npm audit failed: ${report.error.summary ?? JSON.stringify(report.error)}`,
    );
    process.exit(1);
  }
  const { blocked, ignored } = evaluate(report, advisories);
  for (const id of ignored)
    console.log(`audit-gate: ignoring ${id} (allowlisted: ${advisories[id]})`);
  if (blocked.length > 0) {
    for (const b of blocked)
      console.error(`audit-gate: ${b.severity} ${b.package}: ${b.title} (${b.id})`);
    console.error(`audit-gate: ${blocked.length} advisory(ies) not on the allowlist`);
    process.exit(1);
  }
  console.log('audit-gate: no blocking advisories outside the allowlist');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
