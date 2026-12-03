// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson

// Web Crypto only: encrypting tokens at rest, signing cookies, and the keyed hash that lets usage
// be counted without keeping a username.

const encoder = new TextEncoder();

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export function randomId(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(18)));
}

const aesKey = (secret: string): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', fromBase64(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);

/** `secret` is 32 random bytes, base64. The member is bound in, so a row cannot be moved. */
export async function encrypt(
  secret: string,
  member: string,
  text: string,
): Promise<{ ciphertext: string; nonce: string }> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, additionalData: encoder.encode(member) },
    await aesKey(secret),
    encoder.encode(text),
  );
  return { ciphertext: toBase64Url(new Uint8Array(sealed)), nonce: toBase64Url(nonce) };
}

export async function decrypt(
  secret: string,
  member: string,
  sealed: { ciphertext: string; nonce: string },
): Promise<string> {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(sealed.nonce), additionalData: encoder.encode(member) },
    await aesKey(secret),
    fromBase64(sealed.ciphertext),
  );
  return new TextDecoder().decode(plain);
}

const hmacKey = (secret: string): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);

export async function hmac(secret: string, text: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(secret), encoder.encode(text));
  return toBase64Url(new Uint8Array(mac));
}

/** A value the holder can read but not alter. `use` keeps one kind from passing as another. */
export async function seal(secret: string, use: string, value: unknown): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(value)));
  return `${body}.${await hmac(secret, `${use}.${body}`)}`;
}

export async function unseal(secret: string, use: string, sealed: string): Promise<unknown> {
  const [body, mac, extra] = sealed.split('.');
  if (!body || !mac || extra !== undefined) return null;
  try {
    const good = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      fromBase64(mac),
      encoder.encode(`${use}.${body}`),
    );
    return good ? (JSON.parse(new TextDecoder().decode(fromBase64(body))) as unknown) : null;
  } catch {
    return null;
  }
}
