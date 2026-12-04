// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The shape of a wrap's video, which the renderer makes and the pages describe beforehand.

export const SECONDS_PER_CARD = 3;
export const FADE_SECONDS = 0.4;
/** More cards than any wrap has. */
export const MOST_VIDEO_CARDS = 30;

export const videoSeconds = (cards: number): number => cards * SECONDS_PER_CARD + FADE_SECONDS;

/** What the renderer is sent to make a video: the card images, in order, as base64 JPEG. */
export interface VideoRequest {
  images: string[];
}
