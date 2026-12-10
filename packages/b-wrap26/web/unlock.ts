// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Until launch the welcome page says "Coming Soon!" in place of sign-in. Sign-in appears for
// everyone at OPENS_AT, by the browser's clock; before then, tapping the heading ten times brings
// it back, for testers. A speed bump only: nothing is protected by it.

/** 7am UK time on 18 December 2026 (GMT, so the same in UTC). */
export const OPENS_AT = Date.parse('2026-12-18T07:00:00Z');

const KEY = 'b-wrap26-unlocked';
const TAPS = 10;

/** `store` is asked for each time: merely reaching for localStorage throws where storage is blocked. */
export function unlocker(
  store: () => Pick<Storage, 'getItem' | 'setItem'>,
  now: () => number = Date.now,
): {
  unlocked: () => boolean;
  /** Counts a tap, and says whether it was the one that unlocked. */
  knock: () => boolean;
} {
  let taps = 0;
  return {
    unlocked: () => {
      if (now() >= OPENS_AT) return true;
      try {
        return store().getItem(KEY) !== null;
      } catch {
        return false;
      }
    },
    knock: () => {
      taps += 1;
      if (taps !== TAPS) return false;
      try {
        store().setItem(KEY, '1');
      } catch {
        // Unlocked for this visit only.
      }
      return true;
    },
  };
}
