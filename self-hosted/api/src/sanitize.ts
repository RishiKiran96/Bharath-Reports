// Deterministic redaction before anything reaches the PUBLIC GitHub repo:
// emails, phone numbers, links (may carry tokens/PHI in query strings),
// UUIDs and long digit runs are removed; text is truncated. This is
// allowlist-style filtering, not AI redaction. Original feedback stays
// only in the private DB. Shared by the manual admin button and triage.
export function sanitizeForPublicIssue(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, '[link removed]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
    .replace(/\+91[\s-]?[6-9]\d{4}[\s-]?\d{5}/g, '[redacted-phone]')
    .replace(/\b[6-9]\d{9}\b/g, '[redacted-phone]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[redacted-id]')
    .replace(/\d{6,}/g, '[redacted-number]')
    .slice(0, 1500);
}

export function safeIssueLabel(text: string): string {
  return text.replace(/[^A-Za-z0-9/_-]/g, '').slice(0, 40) || 'unknown';
}
