import { describe, expect, it } from 'vitest';
import { evaluate, runAudit, spawnOptions } from './audit-gate.mjs';

const adv = (id, severity) => ({
  url: `https://github.com/advisories/${id}`,
  severity,
  name: 'pkg',
  title: `t ${id}`,
});
const report = (...via) => ({ vulnerabilities: { pkg: { via }, dep: { via: ['pkg'] } } });

describe('evaluate', () => {
  it('blocks a high advisory that is not allowed', () => {
    const r = evaluate(report(adv('GHSA-new', 'high')), {});
    expect(r.blocked.map((b) => b.id)).toEqual(['GHSA-new']);
  });
  it('ignores an allowed high advisory and reports it', () => {
    const r = evaluate(report(adv('GHSA-ok', 'high')), { 'GHSA-ok': 'why' });
    expect(r.blocked).toEqual([]);
    expect(r.ignored).toEqual(['GHSA-ok']);
  });
  it('blocks critical, ignores moderate and low', () => {
    const r = evaluate(
      report(adv('GHSA-c', 'critical'), adv('GHSA-m', 'moderate'), adv('GHSA-l', 'low')),
      {},
    );
    expect(r.blocked.map((b) => b.id)).toEqual(['GHSA-c']);
  });
  it('still blocks a new advisory beside an allowed one', () => {
    const r = evaluate(report(adv('GHSA-ok', 'high'), adv('GHSA-new', 'high')), {
      'GHSA-ok': 'why',
    });
    expect(r.blocked.map((b) => b.id)).toEqual(['GHSA-new']);
  });
  it('is clean for an empty report', () => {
    expect(evaluate({}, {})).toEqual({ blocked: [], ignored: [] });
  });
});

describe('spawnOptions', () => {
  it('uses a shell on Windows only, where npm is npm.cmd', () => {
    expect(spawnOptions('win32')).toEqual({ shell: true });
    expect(spawnOptions('linux')).toEqual({ shell: false });
  });
});

describe('runAudit', () => {
  it('passes the shell option to the spawn call on Windows only', () => {
    const seen = [];
    const spawn = (cmd, args, opts) => seen.push({ cmd, args, shell: opts.shell });
    runAudit(spawn, 'win32');
    runAudit(spawn, 'linux');
    expect(seen.map((s) => s.shell)).toEqual([true, false]);
    expect(seen[0].cmd).toBe('npm');
    expect(seen[0].args).toEqual(['audit', '--omit=dev', '--json']);
  });
});
