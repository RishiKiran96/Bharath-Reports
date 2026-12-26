// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return false;
  // Real calendar date; reject future dates (e.g. DOB / report date cannot be ahead of today).
  return s <= new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
}

export const phoneSchema = z.string().regex(/^\+91[6-9]\d{9}$/, 'invalid phone');
export const uuidSchema = z.string().uuid();

export const otpRequestSchema = z.strictObject({
  phone: phoneSchema,
  inviteToken: z.string().min(8).max(256),
});

export const otpVerifySchema = z.strictObject({
  challengeId: uuidSchema,
  code: z.string().regex(/^\d{6}$/),
});

// Owner-managed profile relationship. Distinct from linked user accounts:
// these are local (non-account) profiles the owner manages directly.
export const personRelationshipSchema = z.enum([
  'self', 'mother', 'father', 'spouse', 'son', 'daughter',
  'brother', 'sister', 'grandparent', 'other',
]);

export const personCreateSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(120),
  dateOfBirth: z.string().refine(validDate, 'invalid date').optional(),
  relationship: personRelationshipSchema,
  // Optional contact-only phone: never creates an account and never sends OTP.
  phone: phoneSchema.optional(),
  consent: z.strictObject({ accepted: z.literal(true), version: z.literal('pilot-v1') }),
});

// Crockford base32 member share code: uppercase alnum, 8 chars, no I/L/O/U.
export const memberCodeSchema = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{8}$/, 'invalid member code');

export const familyLinkByCodeSchema = z.strictObject({ code: memberCodeSchema });

export const familyLinkPhoneSchema = z.strictObject({ phone: phoneSchema });

export const familyLinkVerifySchema = z.strictObject({
  challengeId: uuidSchema,
  code: z.string().regex(/^\d{6}$/),
  displayName: z.string().trim().min(1).max(120),
});

export const resultInputSchema = z.strictObject({
  testName: z.string().trim().min(1).max(120),
  value: z.string().trim().min(1).max(120),
  unit: z.string().trim().max(40).optional(),
  referenceRange: z.string().trim().max(120).optional(),
});

// Optional timed log marker (HH:mm). Empty string means "no measurement time"
// and is normalized to NULL server-side (clears a previously set time).
const measurementTimeSchema = z.union([
  z.literal(''),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'invalid time'),
]);

export const reportCreateSchema = z.strictObject({
  title: z.string().trim().min(1).max(120),
  reportDate: z.string().refine(validDate, 'invalid date'),
  labName: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(2000).optional(),
  measurementTime: measurementTimeSchema.optional(),
  results: z.array(resultInputSchema).min(1).max(30),
});

// Transfer a report to another owner-managed profile (same signed-in owner).
export const transferReportSchema = z.strictObject({ targetPersonId: uuidSchema });

// OCR extract: ONE lab-report page photo as base64 JSON. Content validity
// (size bounds, magic-byte sniff, decodability) is enforced in src/ocr.ts.
export const ocrExtractSchema = z.strictObject({
  // base64 of a decoded document up to 10MiB (PDF) or 4MiB (photo) plus JSON
  imageBase64: z.string().min(1).max(14_500_000),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
});
