import { expect, it } from 'vitest';
import { originAllowed } from '../src/config.js';

it('allows the exact configured origin', () => {
  expect(originAllowed('https://example.test', 'https://example.test')).toBe(true);
  expect(originAllowed('http://127.0.0.1:4101', 'http://127.0.0.1:4101')).toBe(true);
});

it('allows loopback host aliases at the same scheme and port', () => {
  expect(originAllowed('http://localhost:4101', 'http://127.0.0.1:4101')).toBe(true);
  expect(originAllowed('http://127.0.0.1:4101', 'http://localhost:4101')).toBe(true);
  expect(originAllowed('http://[::1]:4101', 'http://127.0.0.1:4101')).toBe(true);
});

it('rejects mismatched, cross-scheme, and malformed origins', () => {
  expect(originAllowed('https://evil.test', 'https://example.test')).toBe(false);
  expect(originAllowed('http://localhost:9999', 'http://127.0.0.1:4101')).toBe(false);
  expect(originAllowed('https://localhost:4101', 'http://127.0.0.1:4101')).toBe(false);
  expect(originAllowed('http://127.0.0.1:4101', 'https://example.test')).toBe(false);
  expect(originAllowed(undefined, 'http://127.0.0.1:4101')).toBe(false);
  expect(originAllowed('null', 'http://127.0.0.1:4101')).toBe(false);
  expect(originAllowed('http://localhost:4101/path', 'http://127.0.0.1:4101')).toBe(false);
});
