// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// The Contact page (b-oss#1161): a message to Blipfuture CIC about b-wrap26.

import type { WrapStatus } from './api.js';
import { titled, type Local } from './parts.js';

/** The longest each field may be; the Worker holds to the same (src/contact.ts). */
export const LIMITS = { name: 100, email: 200, message: 4000 } as const;

export function contactPage(status: WrapStatus | null, local: Local): string {
  const heading = titled('Contact', status ? '#ready' : '#');
  if (local.contact === 'sent') {
    return `${heading}<div class="box"><p>Thank you. Your message has been passed on, and the maintainer will answer by email.</p></div>`;
  }
  return `${heading}<p>Questions, problems or ideas about b-wrap26? Write to Blipfuture CIC, the organisation behind it. Your message goes to the maintainer, who answers by email.</p>
<form id="contact-form" class="contact" novalidate>
<label for="contact-name">Your name</label>
<input id="contact-name" name="name" type="text" required maxlength="${LIMITS.name}" autocomplete="name">
<label for="contact-email">Your email address (so we can reply)</label>
<input id="contact-email" name="email" type="email" required maxlength="${LIMITS.email}" autocomplete="email">
<label for="contact-message">Message</label>
<textarea id="contact-message" name="message" required rows="7" maxlength="${LIMITS.message}"></textarea>
<div class="hp" aria-hidden="true"><label for="contact-website">Leave this empty</label><input id="contact-website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
<p role="status"></p>
<div class="row"><button class="go" type="submit">Send message</button></div>
</form>`;
}
