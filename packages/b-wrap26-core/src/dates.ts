// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Calendar arithmetic on YYYY-MM-DD strings, in UTC so no local timezone can move a day.

const DAY_MS = 86_400_000;

const toMs = (date: string): number => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: string, days: number): string =>
  new Date(toMs(date) + days * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string): number =>
  Math.round((toMs(to) - toMs(from)) / DAY_MS);

/** 0 = Monday … 6 = Sunday. */
export const weekday = (date: string): number => (new Date(toMs(date)).getUTCDay() + 6) % 7;

export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

export const pad = (n: number): string => String(n).padStart(2, '0');
