// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

/** How often each value occurs, most frequent first; ties keep first-seen order. */
export function mostCommon<T>(values: Iterable<T>): [T, number][] {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

export const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);
