// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Brings the invite cards screen to life: fetches the list and photos, redraws on each choice and
// saves a card as a PNG. It builds its part of the page once, so that a redraw of the rest does
// not disturb what has been chosen.

import { send } from './api.js';
import { inviteCards, phoneCount, type InviteCard } from './invite-cards.js';
import { cardFonts, paint } from './invite-paint.js';
import { inviteBody, inviteIntro, type Invite } from './invite-views.js';

const AT_ONCE = 6;

function image(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('photo'));
    img.src = url;
  });
}

/** A few at a time, each tried twice. One that will not come is left out. */
async function photos(invite: Invite): Promise<HTMLImageElement[]> {
  const found: (HTMLImageElement | null)[] = Array.from({ length: invite.photos }, () => null);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < invite.photos) {
      const i = next++;
      const url = `/api/invite/photos/${i}?list=${invite.madeAt}`;
      found[i] = await image(url)
        .catch(() => image(`${url}&again=1`))
        .catch(() => null);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return found.filter((img): img is HTMLImageElement => img !== null);
}

function save(canvas: HTMLCanvasElement, name: string): void {
  canvas.toBlob((blob) => {
    if (!blob) {
      window.alert("That didn't work. Try again.");
      return;
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    void send('POST', '/api/invite/download');
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }, 'image/png');
}

export async function mountInvite(
  host: HTMLElement,
  username: string,
  isProtected: boolean,
): Promise<void> {
  if (host.dataset['mounted']) return;
  host.dataset['mounted'] = '1';

  let invite: Invite;
  try {
    const response = await fetch('/api/invite');
    if (response.status === 404) {
      host.innerHTML = inviteIntro();
      return;
    }
    if (!response.ok) throw new Error('invite');
    invite = (await response.json()) as Invite;
  } catch {
    host.innerHTML = `<p class="centred">We can't reach Blipfoto Wrap26 just now. Reload to try again.</p>`;
    return;
  }

  const first = inviteCards({ blips: invite.count, phone: null });
  host.innerHTML = inviteBody(
    invite,
    isProtected,
    first.map((c) => c.title),
  );
  const form = host.querySelector('form');
  const said = host.querySelector<HTMLElement>('[role="status"]');
  if (!form || !said) return;

  const [loaded] = await Promise.all([photos(invite), cardFonts().catch(() => undefined)]);

  const cards = (): InviteCard[] => {
    const data = new FormData(form);
    const typed = data.get('count');
    return inviteCards({
      blips: data.get('blips') === '365' ? 365 : invite.count,
      phone: data.get('phone') === 'number' && typeof typed === 'string' ? phoneCount(typed) : null,
    });
  };
  const draw = (): void => {
    cards().forEach((card, i) => {
      const canvas = host.querySelector<HTMLCanvasElement>(`canvas[data-card="${i}"]`);
      if (!canvas) return;
      paint(canvas, card, loaded, Math.floor((i * loaded.length) / 4));
      canvas.setAttribute('aria-label', card.alt);
    });
  };

  draw();
  said.textContent = loaded.length ? '' : "We couldn't fetch your photos. Reload to try again.";
  for (const button of host.querySelectorAll<HTMLButtonElement>('[data-save]')) {
    button.disabled = loaded.length === 0;
    button.addEventListener('click', () => {
      const i = Number(button.dataset['save']);
      const canvas = host.querySelector<HTMLCanvasElement>(`canvas[data-card="${i}"]`);
      if (canvas) save(canvas, `${username}-blipfoto-invite-${i + 1}.png`);
    });
  }
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('input', (event) => {
    // Typing a number chooses it.
    if (event.target instanceof HTMLInputElement && event.target.name === 'count') {
      const number = form.querySelector<HTMLInputElement>('input[value="number"]');
      if (number) number.checked = true;
    }
    draw();
  });
}
