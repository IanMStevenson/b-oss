// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The parts of a deploy that decide something, kept apart from the commands so they can be tested.

/** Where the service lives. Not in wrangler.toml: `wrangler dev` would answer as that host. */
const ROUTES =
  'routes = [{ pattern = "wrap26.b-oss.dev", custom_domain = true }]\nworkers_dev = false\n';

/** wrangler.toml as it is deployed: with the real database id and the public address. */
export function deployConfig(toml, databaseId) {
  const placeholder = 'database_id = "local"';
  if (!toml.includes(placeholder)) throw new Error('wrangler.toml has no database placeholder');
  // Top-level keys must come before the first table.
  return ROUTES + toml.replace(placeholder, `database_id = "${databaseId}"`);
}

/** The id of the named database in the output of `wrangler d1 list --json`, or null. */
export function databaseId(listJson, name) {
  return JSON.parse(listJson).find((d) => d.name === name)?.uuid ?? null;
}

/** The names of the secrets the Worker holds, from `wrangler secret list`. A failure counts as
 * "none" only when it says there is no Worker yet: guessing otherwise would replace live keys. */
export function heldSecrets({ status, stdout, stderr }) {
  if (status === 0) return JSON.parse(stdout).map((s) => s.name);
  // Wrangler's own words for a missing Worker, or Cloudflare's code for it. Nothing looser.
  if (/code: 10007\b|Worker "b-wrap26" not found/.test(`${stdout}\n${stderr}`)) return [];
  throw new Error(`Could not list the Worker's secrets:\n${stderr || stdout}`);
}

/** The secrets to send with this deploy. The keys are made once and never replaced. */
export function secretsToSend(held, clientId, newKey) {
  const secrets = { BLIPFOTO_CLIENT_ID: clientId };
  for (const name of ['TOKEN_KEY', 'SIGNING_KEY']) {
    if (!held.includes(name)) secrets[name] = newKey();
  }
  return secrets;
}
