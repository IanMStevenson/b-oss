-- b-wrap26's records. Members are keyed by lower-cased username, the only identifier there is,
-- except where a record outlives Delete.

-- Sessions issued before this moment no longer count for the name. `member` is a keyed hash of the
-- username.
CREATE TABLE IF NOT EXISTS accounts (
  member TEXT PRIMARY KEY,
  sessions_from INTEGER NOT NULL
);

-- A finished wrap. Its files live under wraps/{id}/.
CREATE TABLE IF NOT EXISTS wraps (
  member TEXT PRIMARY KEY,
  id TEXT NOT NULL,
  username TEXT NOT NULL,
  protected INTEGER NOT NULL,
  made_at INTEGER NOT NULL
);

-- A wrap being made, or one that failed. Resume points live under raw/{id}/.
CREATE TABLE IF NOT EXISTS jobs (
  member TEXT PRIMARY KEY,
  id TEXT NOT NULL,
  username TEXT NOT NULL,
  protected INTEGER NOT NULL,
  state TEXT NOT NULL,
  blips_read INTEGER NOT NULL DEFAULT 0,
  blips_total INTEGER NOT NULL DEFAULT 0,
  resume_at INTEGER,
  -- Why it is waiting until then: 'limit', 'unreachable' or 'renderer'.
  resume_why TEXT,
  error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- A member's shared link. It follows whatever wrap the member has; `cards` names the cards chosen,
-- by key, so that the choice survives a wrap being made again.
CREATE TABLE IF NOT EXISTS shares (
  member TEXT PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  cards TEXT NOT NULL,
  consented_at INTEGER NOT NULL
);

-- Read tokens, encrypted. 'consent': signed in, not yet agreed. 'job': a wrap is being made.
CREATE TABLE IF NOT EXISTS tokens (
  member TEXT PRIMARY KEY,
  ciphertext TEXT NOT NULL,
  nonce TEXT NOT NULL,
  purpose TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Outlives Delete, so deleting does not reset the limits. Holds no username.
CREATE TABLE IF NOT EXISTS usage (
  member_hash TEXT PRIMARY KEY,
  starts_day TEXT NOT NULL,
  starts INTEGER NOT NULL,
  finished_at INTEGER
);

CREATE TABLE IF NOT EXISTS months (
  month TEXT PRIMARY KEY,
  wraps INTEGER NOT NULL
);

-- A wrap's finished video, one at most: wraps/{wrap_id}/video-{id}.mp4. `cards` is the JSON list of
-- the card numbers in it.
CREATE TABLE IF NOT EXISTS videos (
  member TEXT PRIMARY KEY,
  id TEXT NOT NULL,
  wrap_id TEXT NOT NULL,
  cards TEXT NOT NULL,
  made_at INTEGER NOT NULL
);

-- A video being made, or one that failed.
CREATE TABLE IF NOT EXISTS video_jobs (
  member TEXT PRIMARY KEY,
  id TEXT NOT NULL,
  wrap_id TEXT NOT NULL,
  cards TEXT NOT NULL,
  state TEXT NOT NULL,
  resume_at INTEGER,
  resume_why TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Links no longer include a video (b-oss#1140).
DROP TABLE IF EXISTS share_videos;

-- As `usage`, for videos.
CREATE TABLE IF NOT EXISTS video_usage (
  member_hash TEXT PRIMARY KEY,
  starts_day TEXT NOT NULL,
  starts INTEGER NOT NULL,
  finished_at INTEGER
);

-- How many times each thing happened on each UTC day (b-oss#1138). Nothing about members, so it
-- outlives Delete and the closing date, and is not part of `wipe`.
CREATE TABLE IF NOT EXISTS daily_counts (
  day TEXT NOT NULL,
  measure TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, measure)
);

-- What a member's invite cards are drawn from: the year's blip count and thumbnail addresses
-- (a JSON list). Removed after seven days, on sign out and on Delete.
CREATE TABLE IF NOT EXISTS invites (
  member TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  photos TEXT NOT NULL,
  made_at INTEGER NOT NULL
);

-- Who has made invite cards, so that each is counted once. Outlives Delete. Holds no username.
CREATE TABLE IF NOT EXISTS invite_users (
  member_hash TEXT PRIMARY KEY
);
