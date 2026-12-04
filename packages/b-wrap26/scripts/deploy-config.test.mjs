// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { databaseId, deployConfig, heldSecrets, secretsToSend } from './deploy-config.mjs';

const toml = readFileSync(fileURLToPath(new URL('../wrangler.toml', import.meta.url)), 'utf8');

describe('deploying b-wrap26', () => {
  it('puts the real database and the public address into the configuration', () => {
    const made = deployConfig(toml, 'abc-123');
    expect(made).toContain('database_id = "abc-123"');
    expect(made.indexOf('wrap26.b-oss.dev')).toBeLessThan(made.indexOf('['.concat('assets]')));
    expect(() => deployConfig(made, 'again')).toThrow('placeholder');
  });

  it('finds the database by name', () => {
    const list = JSON.stringify([{ name: 'b-wrap26', uuid: 'u' }]);
    expect(databaseId(list, 'b-wrap26')).toBe('u');
    expect(databaseId(list, 'other')).toBeNull();
  });

  it('makes the keys only when there are none, and never guesses', () => {
    const none = heldSecrets({
      status: 1,
      stdout: '',
      stderr: 'Worker "b-wrap26" not found.',
    });
    expect(Object.keys(secretsToSend(none, 'id', () => 'k'))).toEqual([
      'BLIPFOTO_CLIENT_ID',
      'TOKEN_KEY',
      'SIGNING_KEY',
    ]);
    const held = heldSecrets({
      status: 0,
      stdout: '[{"name":"TOKEN_KEY"},{"name":"SIGNING_KEY"}]',
      stderr: '',
    });
    expect(secretsToSend(held, 'id', () => 'k')).toEqual({ BLIPFOTO_CLIENT_ID: 'id' });
    expect(heldSecrets({ status: 1, stdout: '', stderr: 'missing [code: 10007]' })).toEqual([]);
    for (const stderr of ['fetch failed', 'Account not found', 'zone does not exist']) {
      expect(() => heldSecrets({ status: 1, stdout: '', stderr })).toThrow();
    }
  });
});
