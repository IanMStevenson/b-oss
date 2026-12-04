// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Screens 11 and 12: making a shared link, and looking after it.

import { cardUrl, type WrapStatus } from './api.js';
import { chooser } from './chooser.js';
import { button, esc } from './html.js';
import { back, progress, row, type Local } from './parts.js';

export const linkAddress = (origin: string, id: string): string => `${origin}/s/${id}`;

/** "Include my video", saying so when it shows cards the link would not. */
function includeVideo(status: WrapStatus, local: Local): string {
  const { wrap, video } = status;
  if (!wrap || !video) return '';
  const extra = video.cards.filter((n) => !local.chosen.has(n));
  const naming = extra.some((n) => wrap.cards[n - 1]?.namesOthers);
  const said = extra.length
    ? `<p class="dim">Your video also shows ${extra.length} ${extra.length === 1 ? 'card' : 'cards'} you haven't ticked here${naming ? ", including other members' names" : ''}.</p>`
    : '';
  return `<p><button class="check" data-act="with-video" role="checkbox" aria-checked="${local.withVideo}">${local.withVideo ? '☑' : '☐'} Include my video</button></p>${said}
`;
}

export function createLink(status: WrapStatus, local: Local): string {
  const wrap = status.wrap;
  if (!wrap) return '';
  const included = local.withVideo ? (status.video?.cards ?? []) : [];
  const names = (n: number): boolean => wrap.cards[n - 1]?.namesOthers ?? false;
  const others = [...local.chosen, ...included].some(names);
  const ready = local.understood && local.chosen.size > 0 && local.busy === null;
  return `${back}<h1>${status.share ? 'Change your link' : 'Create a link'}</h1>
${chooser(wrap.cards, local.chosen, (n) => cardUrl(wrap.id, n))}
${includeVideo(status, local)}<div class="box warn"><p>Anyone with this link can see the cards you've chosen, including your photos, blip titles and figures, without signing in. They can pass the link on. You can turn it off at any time, but copies people have saved stay with them.</p>
${others ? "<p><b>These cards show other members' names.</b></p>" : ''}
${status.protected ? '<p><b>Your journal is protected. Anyone with this link will see these cards and photos without being your follower.</b></p>' : ''}
<p><button class="check" data-act="understood" role="checkbox" aria-checked="${local.understood}">${local.understood ? '☑' : '☐'} I understand who can see this.</button></p></div>
${progress(local)}${row(button(status.share ? 'Save' : 'Create link', 'share-link', { style: 'go', disabled: !ready }), `<a class="button" href="${status.share ? '#link' : '#ready'}">Cancel</a>`)}`;
}

export function manageLink(status: WrapStatus, local: Local): string {
  const { wrap, share } = status;
  if (!wrap || !share) return '';
  const address = linkAddress(local.origin, share.id);
  const buttons = [
    local.canCopy ? button('Copy', 'copy', { style: 'go' }) : '',
    local.canShareLink ? button('Share', 'send-link') : '',
    `<a class="button" href="${esc(address)}" target="_blank" rel="noopener">Open</a>`,
  ];
  const nothing = share.cards.length
    ? ''
    : '<p><b>None of the cards you chose are in your wrap now, so the link shows nothing.</b></p>';
  const video = share.video
    ? ' It includes your video.'
    : status.video
      ? ' Your video is not on it: choose Change to include it.'
      : '';
  return `${back}<h1>Your link is on</h1><input class="address" readonly value="${esc(address)}" aria-label="Your link">
${progress(local)}${row(...buttons)}${nothing}<p>It shows ${share.cards.length} of your ${wrap.cards.length} cards.${video}</p>${row('<a class="button" href="#change">Change</a>', button('Turn off link', 'unshare', { style: 'bad' }))}
<p class="dim">This link stops working on 31 March 2027.</p>`;
}
