// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// All D1 access. `DbLike` is the little of D1 that is used, so tests can run the real SQL on
// node:sqlite.

export interface StatementLike {
  bind(...values: unknown[]): StatementLike;
  first<T>(): Promise<T | null>;
  run(): Promise<unknown>;
  all<T>(): Promise<{ results: T[] }>;
}

export interface DbLike {
  prepare(query: string): StatementLike;
}

export type JobState = 'waiting' | 'reading' | 'people' | 'queued' | 'drawing' | 'failed';

export type JobError = 'no-blips' | 'unreachable' | 'access-ended' | 'internal';

export interface WrapRow {
  member: string;
  id: string;
  username: string;
  protected: number;
  made_at: number;
}

export interface JobRow {
  member: string;
  id: string;
  username: string;
  protected: number;
  state: JobState;
  blips_read: number;
  blips_total: number;
  resume_at: number | null;
  resume_why: 'limit' | 'unreachable' | 'renderer' | null;
  error: JobError | null;
  created_at: number;
  updated_at: number;
}

export type TokenPurpose = 'consent' | 'job';

export interface TokenRow {
  member: string;
  ciphertext: string;
  nonce: string;
  purpose: TokenPurpose;
  created_at: number;
}

export interface UsageRow {
  member_hash: string;
  starts_day: string;
  starts: number;
  finished_at: number | null;
}

export const memberKey = (username: string): string => username.toLowerCase();

const run = (db: DbLike, query: string, ...values: unknown[]): Promise<unknown> =>
  db
    .prepare(query)
    .bind(...values)
    .run();

const first = <T>(db: DbLike, query: string, ...values: unknown[]): Promise<T | null> =>
  db
    .prepare(query)
    .bind(...values)
    .first<T>();

const all = async <T>(db: DbLike, query: string, ...values: unknown[]): Promise<T[]> =>
  (
    await db
      .prepare(query)
      .bind(...values)
      .all<T>()
  ).results;

export const getWrap = (db: DbLike, member: string) =>
  first<WrapRow>(db, 'SELECT * FROM wraps WHERE member = ?', member);

/** Records a finished wrap, but only while the job that made it is still there: a cancel or delete
 * that got in first wins. */
export const putWrap = (db: DbLike, row: WrapRow) =>
  run(
    db,
    `INSERT OR REPLACE INTO wraps (member, id, username, protected, made_at)
     SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM jobs WHERE id = ?)`,
    row.member,
    row.id,
    row.username,
    row.protected,
    row.made_at,
    row.id,
  );

export const deleteWrap = (db: DbLike, member: string) =>
  run(db, 'DELETE FROM wraps WHERE member = ?', member);

export const allWraps = (db: DbLike) => all<WrapRow>(db, 'SELECT * FROM wraps');

export interface ShareRow {
  member: string;
  id: string;
  cards: string;
  consented_at: number;
}

export const getShare = (db: DbLike, member: string) =>
  first<ShareRow>(db, 'SELECT * FROM shares WHERE member = ?', member);

export const getShareById = (db: DbLike, id: string) =>
  first<ShareRow>(db, 'SELECT * FROM shares WHERE id = ?', id);

/** Records a link, but only while the wrap it was chosen from is still the member's. */
export const putShare = (db: DbLike, row: ShareRow, wrapId: string) =>
  run(
    db,
    `INSERT OR REPLACE INTO shares (member, id, cards, consented_at)
     SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM wraps WHERE member = ? AND id = ?)`,
    row.member,
    row.id,
    row.cards,
    row.consented_at,
    row.member,
    wrapId,
  );

export const deleteShare = (db: DbLike, member: string) =>
  run(db, 'DELETE FROM shares WHERE member = ?', member);

export const getJob = (db: DbLike, member: string) =>
  first<JobRow>(db, 'SELECT * FROM jobs WHERE member = ?', member);

export const createJob = (
  db: DbLike,
  job: Pick<JobRow, 'member' | 'id' | 'username' | 'protected'>,
  now: number,
) =>
  run(
    db,
    `INSERT OR REPLACE INTO jobs (member, id, username, protected, state, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'waiting', ?, ?)`,
    job.member,
    job.id,
    job.username,
    job.protected,
    now,
    now,
  );

export type JobChange = Partial<
  Pick<JobRow, 'state' | 'blips_read' | 'blips_total' | 'resume_at' | 'resume_why' | 'error'>
>;

/** Changes a job only while it is still the same one: a cancelled or replaced job is left be. */
export function updateJob(db: DbLike, id: string, change: JobChange, now: number) {
  const columns = Object.keys(change);
  const sets = [...columns, 'updated_at'].map((c) => `${c} = ?`).join(', ');
  return run(db, `UPDATE jobs SET ${sets} WHERE id = ?`, ...Object.values(change), now, id);
}

/** Takes a drawing slot if one is free. Drawing jobs not heard from since `staleBefore` do not
 * count. */
export async function claimRender(
  db: DbLike,
  id: string,
  most: number,
  staleBefore: number,
  now: number,
): Promise<boolean> {
  await run(
    db,
    `UPDATE jobs SET state = 'drawing', resume_at = NULL, updated_at = ? WHERE id = ?
     AND (SELECT COUNT(*) FROM jobs WHERE state = 'drawing' AND updated_at > ? AND id != ?) < ?`,
    now,
    id,
    staleBefore,
    id,
    most,
  );
  const job = await first<JobRow>(db, 'SELECT * FROM jobs WHERE id = ?', id);
  return job?.state === 'drawing';
}

export async function queuedAhead(db: DbLike, job: JobRow): Promise<number> {
  const found = await first<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM jobs WHERE state IN ('queued', 'drawing') AND created_at < ?",
    job.created_at,
  );
  return found?.n ?? 0;
}

export const deleteJob = (db: DbLike, member: string) =>
  run(db, 'DELETE FROM jobs WHERE member = ?', member);

export const unfinishedSince = (db: DbLike, before: number) =>
  all<JobRow>(db, "SELECT * FROM jobs WHERE state != 'failed' AND updated_at < ?", before);

export const getToken = (db: DbLike, member: string) =>
  first<TokenRow>(db, 'SELECT * FROM tokens WHERE member = ?', member);

export const putToken = (db: DbLike, row: TokenRow) =>
  run(
    db,
    'INSERT OR REPLACE INTO tokens (member, ciphertext, nonce, purpose, created_at) VALUES (?, ?, ?, ?, ?)',
    row.member,
    row.ciphertext,
    row.nonce,
    row.purpose,
    row.created_at,
  );

export const deleteToken = (db: DbLike, member: string) =>
  run(db, 'DELETE FROM tokens WHERE member = ?', member);

/** Tokens nothing is waiting on: unconsented ones older than `consentBefore`, and any left behind
 * by a wrap that is no longer being made. */
export const strayTokens = (db: DbLike, consentBefore: number) =>
  all<TokenRow>(
    db,
    `SELECT * FROM tokens t WHERE (t.purpose = 'consent' AND t.created_at < ?)
     OR (t.purpose = 'job' AND NOT EXISTS
       (SELECT 1 FROM jobs j WHERE j.member = t.member AND j.state != 'failed'))`,
    consentBefore,
  );

export const allTokens = (db: DbLike) => all<TokenRow>(db, 'SELECT * FROM tokens');

export const getUsage = (db: DbLike, hash: string) =>
  first<UsageRow>(db, 'SELECT * FROM usage WHERE member_hash = ?', hash);

export const putUsage = (db: DbLike, row: UsageRow) =>
  run(
    db,
    'INSERT OR REPLACE INTO usage (member_hash, starts_day, starts, finished_at) VALUES (?, ?, ?, ?)',
    row.member_hash,
    row.starts_day,
    row.starts,
    row.finished_at,
  );

export async function monthCount(db: DbLike, month: string): Promise<number> {
  const found = await first<{ wraps: number }>(
    db,
    'SELECT wraps FROM months WHERE month = ?',
    month,
  );
  return found?.wraps ?? 0;
}

export const countWrap = (db: DbLike, month: string) =>
  run(
    db,
    'INSERT INTO months (month, wraps) VALUES (?, 1) ON CONFLICT(month) DO UPDATE SET wraps = wraps + 1',
    month,
  );

export async function sessionsFrom(db: DbLike, member: string): Promise<number> {
  const found = await first<{ sessions_from: number }>(
    db,
    'SELECT sessions_from FROM accounts WHERE member = ?',
    member,
  );
  return found?.sessions_from ?? 0;
}

export const setSessionsFrom = (db: DbLike, member: string, from: number) =>
  run(db, 'INSERT OR REPLACE INTO accounts (member, sessions_from) VALUES (?, ?)', member, from);

export async function wipe(db: DbLike): Promise<void> {
  for (const table of ['accounts', 'wraps', 'shares', 'jobs', 'tokens', 'usage', 'months']) {
    await run(db, `DELETE FROM ${table}`);
  }
}
