// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The invite cards screen as markup. The cards themselves are drawn by invite-page.ts.

import { esc } from './html.js';
import { titled } from './parts.js';

export interface Invite {
  count: number;
  photos: number;
  madeAt: number;
}

const signIn = (label: string): string =>
  `<div class="row middle"><a class="button go" href="/auth/login?to=invite">${esc(label)}</a></div>`;

/** Before there is anything to draw: signed out, or nothing read yet. */
export const inviteIntro = (): string =>
  `<div class="centred"><p>Cards to post that invite people to join Blipfoto in 2027, made with your own 2026 photos.</p>
<p class="dim">You sign in with Blipfoto (read-only). We read the list of your 2026 blips. Nothing is marked as read and nothing is posted for you.</p>${signIn('Sign in with Blipfoto')}</div>`;

export function inviteScreen(signedIn: boolean): string {
  return `${titled('Help promote Blipfoto', '#')}${signedIn ? '<div id="invite"><p class="centred">Loading…</p></div>' : inviteIntro()}`;
}

/** A switch between two, the first chosen. */
function pair(label: string, name: string, options: [value: string, text: string][]): string {
  const sides = options.map(
    ([value, text], i) =>
      `<label><input type="radio" name="${name}" value="${value}"${i ? '' : ' checked'}><span>${text}</span></label>`,
  );
  return `<fieldset><legend>${label}</legend><div class="pair">${sides.join('')}</div></fieldset>`;
}

export function inviteBody(invite: Invite, isProtected: boolean, titles: string[]): string {
  if (!invite.count) {
    return '<p class="centred">There are no 2026 blips in your journal yet.</p>';
  }
  const own = invite.count.toLocaleString('en-GB');
  const posts =
    invite.count === 365
      ? ''
      : pair('Posts shown', 'blips', [
          ['own', `${own} to date`],
          ['365', '365 full year'],
        ]);
  const shape = pair('Card shape suitable for', 'shape', [
    ['feed', 'Facebook / Instagram'],
    ['tall', 'WhatsApp / Stories'],
  ]);
  const cards = titles.map(
    (title, i) =>
      `<figure><canvas data-card="${i}" width="1080" height="1350" role="img" aria-label="${esc(title)}"></canvas><button class="go" data-save="${i}" disabled>Download PNG</button></figure>`,
  );
  return `${isProtected ? '<div class="box">Your journal is protected. These cards show your photos to anyone you send them to.</div>' : ''}
<form class="invite-choices">${shape}${posts}<label class="phone">Photos on your phone<input type="text" name="count" inputmode="numeric" maxlength="9" placeholder="Thousands"></label></form>
<p class="centred">When you post, add <b>https://blipfoto.com</b> to your text.</p>
<p role="status" class="centred dim">Fetching your photos…</p>
<div class="invite-cards">${cards.join('')}</div>`;
}
