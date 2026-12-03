// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { cardUrl, type WrapStatus } from './api.js';
import { zip } from './zip.js';

const cardName = (status: WrapStatus, number: number): string =>
  `${status.username}-2026-${String(number).padStart(2, '0')}.jpg`;

async function fetchCard(status: WrapStatus, number: number): Promise<File> {
  const response = await fetch(cardUrl(status.wrap?.id ?? '', number));
  if (!response.ok) throw new Error('card');
  return new File([await response.arrayBuffer()], cardName(status, number), { type: 'image/jpeg' });
}

const fetchCards = (status: WrapStatus, numbers: number[]): Promise<File[]> =>
  Promise.all(numbers.map((n) => fetchCard(status, n)));

function saveAs(blob: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export async function saveCard(status: WrapStatus, number: number): Promise<void> {
  const file = await fetchCard(status, number);
  saveAs(file, file.name);
}

export async function saveZip(status: WrapStatus, numbers: number[]): Promise<void> {
  const files = await fetchCards(status, numbers);
  const entries = await Promise.all(
    files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })),
  );
  saveAs(
    new Blob(zip(entries) as BlobPart[], { type: 'application/zip' }),
    `${status.username}-wrap-2026.zip`,
  );
}

/** Whether this device can hand image files to other apps. */
export function canShareImages(): boolean {
  const probe = new File([new Uint8Array()], 'a.jpg', { type: 'image/jpeg' });
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] });
}

export async function shareCards(status: WrapStatus, numbers: number[]): Promise<void> {
  await navigator.share({ files: await fetchCards(status, numbers) });
}
