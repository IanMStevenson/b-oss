// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// What each invite card says. Pure: the choices in, a description of the card out, which
// invite-paint.ts draws. Sizes are in the card's own units,
// 432 wide.

export interface InviteChoices {
  /** The number of blips to claim: the member's own, or 365. */
  blips: number;
  /** Photos on their phone, or null for "Thousands". */
  phone: number | null;
}

export type Block =
  | {
      kind: 'text';
      lines: string[];
      /** Anton for the big lines, Inter otherwise. */
      font: 'big' | 'plain';
      size: number;
      weight?: 600 | 800;
      colour?: 'dim' | 'accent';
      after?: number;
      /** The smallest it is drawn on a feed card, where words are otherwise made smaller. */
      feedMin?: number;
    }
  | { kind: 'logo'; after: number };

export interface InviteCard {
  title: string;
  /** What the card says, for screen readers. */
  alt: string;
  centred: boolean;
  /** Where the fade starts and becomes solid, as parts of the height. */
  fade: [number, number];
  blocks: Block[];
}

export const URL_LINE = 'https://blipfoto.com';
const JOIN = 'Why not join us in 2027?';

const num = (n: number): string => n.toLocaleString('en-GB');

/** A typed number of phone photos, or null when it holds none. */
export function phoneCount(typed: string): number | null {
  const n = Number(typed.replace(/[^0-9]/g, '').slice(0, 7));
  return n > 0 ? n : null;
}

const big = (size: number, lines: string[], after = 0): Block => ({
  kind: 'text',
  font: 'big',
  size,
  lines,
  after,
});

const plain = (size: number, text: string, more: Partial<Block> = {}): Block =>
  ({ kind: 'text', font: 'plain', size, weight: 600, lines: [text], ...more }) as Block;

const ending: Block[] = [
  plain(25, JOIN, { weight: 800, colour: 'accent', after: 8 }),
  plain(19, URL_LINE),
];

const spoken = (blocks: Block[]): string =>
  blocks.map((b) => (b.kind === 'logo' ? 'Blipfoto' : b.lines.join(' '))).join('. ');

function card(
  title: string,
  centred: boolean,
  fade: [number, number],
  blocks: Block[],
): InviteCard {
  const all = [...blocks, ...ending];
  return { title, centred, fade, blocks: all, alt: spoken(all) };
}

export function inviteCards({ blips, phone }: InviteChoices): InviteCard[] {
  const photos = blips === 1 ? 'photo' : 'photos';
  return [
    card(
      'Phone and journal',
      false,
      [0.14, 0.46],
      [
        big(118, ['2026'], 18),
        { ...big(76, [phone === null ? 'Thousands' : num(phone)]), colour: 'dim' } as Block,
        {
          ...plain(22, '', { after: 18, feedMin: 20 }),
          lines: [`${phone === null ? 'of pictures' : 'pictures'} on my phone –`, 'mostly junk'],
        } as Block,
        big(76, [num(blips)]),
        {
          ...plain(22, '', { after: 30, feedMin: 20 }),
          lines: [`${photos} on my Blipfoto journal –`, 'every one a memory'],
        } as Block,
      ],
    ),
    card(
      'No big tech',
      true,
      [0.28, 0.62],
      [
        big(45, ['An online community', 'without big tech.'], 26),
        { kind: 'logo', after: 14 },
        plain(21, 'Community owned and run', { after: 30 }),
      ],
    ),
    card(
      'Save your life',
      true,
      [0.3, 0.64],
      [
        big(52, ['Save your life,', 'one day at a time'], 22),
        { kind: 'logo', after: 14 },
        plain(21, 'The daily photo journal', { after: 30 }),
      ],
    ),
    card(
      'Not a negative comment',
      true,
      [0.22, 0.56],
      [
        big(100, [`${num(blips)} ${blips === 1 ? 'post' : 'posts'}.`], 10),
        big(37, ['Not a single negative comment.'], 30),
        { kind: 'logo', after: 14 },
        plain(21, 'Community owned and run', { after: 30 }),
      ],
    ),
  ];
}
