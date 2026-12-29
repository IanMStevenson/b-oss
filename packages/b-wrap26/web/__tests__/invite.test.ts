// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

import { describe, expect, it } from 'vitest';

import { inviteCards, phoneCount } from '../invite-cards.js';
import { inviteBody, inviteScreen } from '../invite-views.js';
import type { WrapStatus } from '../api.js';
import { screenFor } from '../screen.js';
import { render, type Local } from '../views.js';

describe('invite cards', () => {
  it('has its own screen, signed in or not', () => {
    expect(screenFor({ kind: 'signed-out' }, '#invite', '').name).toBe('invite');
    expect(inviteScreen(false)).toContain('/auth/login?to=invite');
  });

  it('can be got back to from Before we start', () => {
    const status = {
      username: 'Owner',
      wrap: null,
      job: null,
      consentPending: false,
      refusal: null,
    };
    const screen = { name: 'before' as const, status: status as unknown as WrapStatus };
    expect(render(screen, {} as Local, 0)).toContain('href="#invite"');
  });

  it("says the member's figures, or the ones chosen", () => {
    const [phone, , , comments] = inviteCards({ blips: 212, phone: null });
    expect(phone?.alt).toContain('Thousands. of pictures on my phone');
    expect(phone?.alt).toContain('212. photos on my Blipfoto journal –');
    expect(comments?.alt).toContain('212 posts.');
    expect(inviteCards({ blips: 365, phone: 4731 })[0]?.alt).toContain('4,731. pictures');
    expect(inviteCards({ blips: 1, phone: null })[3]?.alt).toContain('1 post.');
  });

  it('reads a typed number of phone photos', () => {
    expect(phoneCount('4,731')).toBe(4731);
    expect(phoneCount('')).toBeNull();
    expect(phoneCount('lots')).toBeNull();
  });

  it('offers 365 only when it differs, two shapes, and a download for each card', () => {
    const invite = { count: 212, photos: 144, madeAt: 1 };
    const html = inviteBody(invite, false, ['a', 'b', 'c', 'd']);
    expect(html).toContain('value="365"');
    expect(html.match(/data-save=/g)).toHaveLength(4);
    expect(html).toContain('Card shape suitable for');
    expect(html).toContain('212 to date');
    expect(html).toContain('value="feed" checked');
    expect(inviteBody({ ...invite, count: 365 }, false, [])).not.toContain('value="365"');
    expect(inviteBody({ ...invite, count: 0 }, false, [])).toContain('no 2026 blips');
  });
});
