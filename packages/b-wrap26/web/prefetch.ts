// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Files fetched ahead of the tap that shares them. One wrap's, or one video's, at a time.

export interface Fetched {
  /** Starts fetching whichever of `names` are not here, dropping everything if `owner` is new.
   * `done` is told each time one arrives or fails. */
  want(
    owner: string,
    names: number[],
    get: (name: number) => Promise<File>,
    done: (name: number, ok: boolean) => void,
  ): void;
  /** Those of `names` that are here, or null if any is not. */
  take(names: number[]): File[] | null;
}

export function fetched(): Fetched {
  let held = '';
  let files = new Map<number, File>();
  let asked = new Set<number>();
  return {
    want(owner, names, get, done) {
      if (owner !== held) {
        held = owner;
        files = new Map();
        asked = new Set();
      }
      for (const name of names) {
        if (asked.has(name)) continue;
        asked.add(name);
        get(name).then(
          (file) => {
            if (owner !== held) return;
            files.set(name, file);
            done(name, true);
          },
          () => {
            if (owner !== held) return;
            // Asked for again next time.
            asked.delete(name);
            done(name, false);
          },
        );
      }
    },
    take(names) {
      const found = names.flatMap((name) => files.get(name) ?? []);
      return found.length === names.length ? found : null;
    },
  };
}
