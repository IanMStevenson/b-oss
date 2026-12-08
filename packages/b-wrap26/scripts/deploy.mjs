#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Deploys b-wrap26, creating on the first run what it needs. Run by .github/workflows/
// deploy-b-wrap26.yml after the packages, pages and renderer context are built. Needs Docker, and
// CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and WRAP26_BLIPFOTO_CLIENT_ID.

import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { databaseId, deployConfig, heldSecrets, secretsToSend } from './deploy-config.mjs';

const NAME = 'b-wrap26';
const pkg = join(dirname(fileURLToPath(import.meta.url)), '..');
// Beside wrangler.toml, so that the paths in it still hold.
const config = join(pkg, 'wrangler.deploy.toml');

for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'WRAP26_BLIPFOTO_CLIENT_ID']) {
  if (!process.env[name]) throw new Error(`${name} is not set`);
}

function wrangler(args, { capture = false, mayFail = false } = {}) {
  const result = spawnSync('npx', ['wrangler', ...args], {
    cwd: pkg,
    encoding: 'utf8',
    stdio: capture ? 'pipe' : 'inherit',
  });
  if (result.status !== 0 && !mayFail) {
    throw new Error(`wrangler ${args.join(' ')} failed\n${result.stderr ?? ''}`);
  }
  return result;
}

const findDatabase = () =>
  databaseId(wrangler(['d1', 'list', '--json'], { capture: true }).stdout, NAME);

let id = findDatabase();
if (!id) {
  wrangler(['d1', 'create', NAME, '--location', 'weur']);
  id = findDatabase();
}
if (!id) throw new Error('The database could not be found after creating it');
writeFileSync(config, deployConfig(readFileSync(join(pkg, 'wrangler.toml'), 'utf8'), id));

const scratch = mkdtempSync(join(tmpdir(), 'wrap26-'));
try {
  // The schema leaves an existing table alone, apart from dropping any no longer used.
  wrangler(['d1', 'execute', NAME, '--remote', '--yes', '--file', 'src/schema.sql', '-c', config]);
  if (wrangler(['r2', 'bucket', 'info', NAME], { capture: true, mayFail: true }).status !== 0) {
    wrangler(['r2', 'bucket', 'create', NAME]);
  }
  const held = heldSecrets(
    wrangler(['secret', 'list', '--format', 'json', '-c', config], {
      capture: true,
      mayFail: true,
    }),
  );
  const secrets = join(scratch, 'secrets.json');
  writeFileSync(
    secrets,
    JSON.stringify(
      secretsToSend(held, process.env.WRAP26_BLIPFOTO_CLIENT_ID, () =>
        randomBytes(32).toString('base64'),
      ),
    ),
    { mode: 0o600 },
  );
  wrangler(['deploy', '-c', config, '--secrets-file', secrets]);
} finally {
  rmSync(scratch, { recursive: true, force: true });
  rmSync(config, { force: true });
}
