// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Until launch the welcome page says "Coming Soon!" in place of sign-in. Tapping its heading ten
// times brings sign-in back, for testers. A speed bump only: nothing is protected by it.

const KEY = 'b-wrap26-unlocked';
const TAPS = 10;

/** `store` is asked for each time: merely reaching for localStorage throws where storage is blocked. */
export function unlocker(store: () => Pick<Storage, 'getItem' | 'setItem'>): {
  unlocked: () => boolean;
  /** Counts a tap, and says whether it was the one that unlocked. */
  knock: () => boolean;
} {
  let taps = 0;
  return {
    unlocked: () => {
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
