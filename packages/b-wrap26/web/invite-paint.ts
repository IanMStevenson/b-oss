// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Draws an invite card on a canvas, 1080 wide in either shape, ready to be saved as a PNG.

import { BLIPFOTO_LOGO } from '@b-oss/b-wrap26-core';

import type { Block, InviteCard } from './invite-cards.js';

export const WIDTH = 1080;
/** 4:5 for a feed, which would crop anything taller; 9:16 for a status or story. */
export type Shape = 'feed' | 'tall';
export const HEIGHTS: Record<Shape, number> = { feed: 1350, tall: 1920 };
/** A feed card has less room, so its words are smaller. */
const FEED_TEXT = 0.78;
const SCALE = 2.5;
const W = WIDTH / SCALE;
const EDGE = 26;
const BOTTOM = 30;
const GRID = 9;
const GAP = 3;
const LOGO_WIDTH = 190;

const BACK = '33,33,33';
const COLOURS = { ink: '#f4f1ea', dim: '#9a9a9a', accent: '#ffc83d' };

const font = (block: Extract<Block, { kind: 'text' }>, size: number): string =>
  block.font === 'big'
    ? `400 ${size}px Anton, Impact, sans-serif`
    : `${block.weight ?? 600} ${size}px Inter, 'Noto Sans', sans-serif`;

/** The faces must be in before anything is measured: a canvas does not wait for them. */
export async function cardFonts(): Promise<void> {
  await Promise.all(
    ['400 40px Anton', '600 20px Inter', '800 20px Inter'].map((f) => document.fonts.load(f)),
  );
}

function wrapped(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return [...lines, line];
}

interface Laid {
  height: number;
  after: number;
  draw: (top: number) => void;
}

const smaller = (block: Block, k: number): Block =>
  block.kind === 'logo'
    ? block
    : {
        ...block,
        size: Math.max(block.size * k, block.feedMin ?? 0),
        after: (block.after ?? 0) * k,
      };

function lay(ctx: CanvasRenderingContext2D, block: Block, centred: boolean): Laid {
  const x = centred ? W / 2 : EDGE;
  if (block.kind === 'logo') {
    const scale = LOGO_WIDTH / 197;
    return {
      height: 6 + 54 * scale,
      after: block.after,
      draw: (top) => {
        ctx.save();
        ctx.translate(centred ? (W - LOGO_WIDTH) / 2 : EDGE, top + 6);
        ctx.scale(scale, scale);
        ctx.translate(1, 0);
        ctx.fillStyle = '#fff';
        for (const [, d] of BLIPFOTO_LOGO.matchAll(/ d="([^"]+)"/g)) ctx.fill(new Path2D(d));
        ctx.restore();
      },
    };
  }
  const room = W - 2 * EDGE;
  ctx.font = font(block, block.size);
  // A big line too long for the card is drawn smaller rather than broken.
  const widest = Math.max(...block.lines.map((l) => ctx.measureText(l).width));
  const size = block.font === 'big' && widest > room ? (block.size * room) / widest : block.size;
  ctx.font = font(block, size);
  const lines =
    block.font === 'big' ? block.lines : block.lines.flatMap((l) => wrapped(ctx, l, room));
  const leading = size * (block.font === 'big' ? 1.08 : 1.3);
  return {
    height: leading * lines.length,
    after: block.after ?? 0,
    draw: (top) => {
      ctx.font = font(block, size);
      ctx.fillStyle = COLOURS[block.colour ?? 'ink'];
      ctx.textAlign = centred ? 'center' : 'left';
      ctx.textBaseline = 'middle';
      lines.forEach((line, i) => ctx.fillText(line, x, top + leading * (i + 0.5)));
    },
  };
}

/** `photos` are square; `from` is where in them this card's grid starts, so that cards differ. */
export function paint(
  canvas: HTMLCanvasElement,
  card: InviteCard,
  photos: CanvasImageSource[],
  from: number,
  shape: Shape,
): void {
  const H = HEIGHTS[shape] / SCALE;
  canvas.width = WIDTH;
  canvas.height = HEIGHTS[shape];
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(SCALE, SCALE);
  ctx.fillStyle = `rgb(${BACK})`;
  ctx.fillRect(0, 0, W, H);

  const tile = (W - GAP * (GRID - 1)) / GRID;
  const rows = Math.ceil(H / (tile + GAP));
  ctx.globalAlpha = 0.6;
  for (let i = 0; photos.length && i < rows * GRID; i++) {
    const photo = photos[(from + i) % photos.length];
    if (photo) {
      ctx.drawImage(
        photo,
        (i % GRID) * (tile + GAP),
        Math.floor(i / GRID) * (tile + GAP),
        tile,
        tile,
      );
    }
  }
  ctx.globalAlpha = 1;

  const blocks = shape === 'feed' ? card.blocks.map((b) => smaller(b, FEED_TEXT)) : card.blocks;
  const laid = blocks.map((block) => lay(ctx, block, card.centred));
  const textTop = H - BOTTOM - laid.reduce((sum, b) => sum + b.height + b.after, 0);

  // A tall card has its fade set for it; on a shorter one the fade follows the words.
  const [start, solid] =
    shape === 'tall' ? card.fade : [Math.max(0, textTop / H - 0.14), textTop / H + 0.08];
  const fade = ctx.createLinearGradient(0, 0, 0, H);
  fade.addColorStop(start, `rgba(${BACK},0)`);
  fade.addColorStop(solid, `rgba(${BACK},0.93)`);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);

  let top = textTop;
  for (const block of laid) {
    block.draw(top);
    top += block.height + block.after;
  }
}
