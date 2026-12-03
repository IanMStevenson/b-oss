// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// What the renderer hands back and the web app serves.

import type { CardKind } from './cards.js';

export interface LinkArea {
  /** Fractions of the card's width and height. */
  x: number;
  y: number;
  w: number;
  h: number;
  href: string;
  label: string;
}

export interface RenderedCard {
  file: string;
  kind: CardKind;
  title: string;
  alt: string;
  namesOthers: boolean;
  links: LinkArea[];
}

export interface Manifest {
  templateVersion: number;
  width: number;
  height: number;
  cards: RenderedCard[];
}

/** The renderer service's answer: each card's JPEG, base64, in the manifest's order. */
export interface RenderResponse {
  manifest: Manifest;
  images: string[];
}
