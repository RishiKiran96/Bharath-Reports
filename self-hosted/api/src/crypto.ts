// SPDX-License-Identifier: Apache-2.0
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

export function newOtp6(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

// Crockford base32 alphabet (no I, L, O, U): 10 digits + 22 letters = 32 symbols.
export const MEMBER_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const MEMBER_CODE_LENGTH = 8;

// CSPRNG 8-char share code. Each char is drawn with unbiased randomInt. Callers
// retry on the (extremely rare) unique-column collision.
export function newMemberCode(): string {
  let out = '';
  for (let i = 0; i < MEMBER_CODE_LENGTH; i++) out += MEMBER_CODE_ALPHABET[randomInt(0, MEMBER_CODE_ALPHABET.length)];
  return out;
}

export function hmacHex(pepper: string, purpose: string, value: string): string {
  return createHmac('sha256', pepper).update(`${purpose}:${value}`, 'utf8').digest('hex');
}

export function hashToken(pepper: string, token: string): string {
  return hmacHex(pepper, 'session', token);
}

export function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}
