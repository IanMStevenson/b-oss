// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const esc = (text: string): string => text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

/** An action button: `act` names what it does (main.ts), `arg` says to what. */
export function button(
  label: string,
  act: string,
  options: { arg?: string; style?: 'go' | 'bad'; disabled?: boolean } = {},
): string {
  const arg = options.arg === undefined ? '' : ` data-arg="${esc(options.arg)}"`;
  return `<button class="${options.style ?? ''}" data-act="${act}"${arg}${options.disabled ? ' disabled' : ''}>${esc(label)}</button>`;
}

export const when = (ms: number): string =>
  new Date(ms).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });

export const date = (ms: number): string =>
  new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
