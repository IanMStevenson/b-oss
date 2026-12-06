// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { cardUrl, videoUrl, type WrapStatus } from './api.js';
import { zip } from './zip.js';

const cardName = (status: WrapStatus, number: number): string =>
  `${status.username}-2026-${String(number).padStart(2, '0')}.jpg`;

/** `saved`: this card is the one that counts as a download, which is the first of any set. */
export async function fetchCard(status: WrapStatus, number: number, saved = false): Promise<File> {
  const response = await fetch(
    cardUrl(status.wrap?.id ?? '', number, saved ? 'download' : undefined),
  );
  if (!response.ok) throw new Error('card');
  return new File([await response.arrayBuffer()], cardName(status, number), { type: 'image/jpeg' });
}

const fetchCards = (status: WrapStatus, numbers: number[]): Promise<File[]> =>
  Promise.all(numbers.map((n, i) => fetchCard(status, n, i === 0)));

function saveAs(blob: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export async function saveCard(status: WrapStatus, number: number): Promise<void> {
  const file = await fetchCard(status, number, true);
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

/** Whether this device can hand files of a kind to other apps. */
function canShare(name: string, type: string): boolean {
  const probe = new File([new Uint8Array()], name, { type });
  return typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] });
}

export const canShareImages = (): boolean => canShare('a.jpg', 'image/jpeg');
export const canShareVideos = (): boolean => canShare('a.mp4', 'video/mp4');

export async function fetchVideo(status: WrapStatus): Promise<File> {
  const response = await fetch(videoUrl(status.video?.id ?? ''));
  if (!response.ok) throw new Error('video');
  return new File([await response.arrayBuffer()], `${status.username}-wrap-2026.mp4`, {
    type: 'video/mp4',
  });
}

/** Opens the share sheet. The files must be in hand already: call it straight from a tap. */
export const shareFiles = (files: File[]): Promise<void> => navigator.share({ files });
