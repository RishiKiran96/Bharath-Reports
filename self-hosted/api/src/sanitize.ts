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

const GENERIC_TITLE_TEXT = 'Feedback (see sanitized body)';
const TITLE_MAX_LENGTH = 80;

// The classifier's privacy-safe public representation of feedback, or ''
// when it is empty, the generic placeholder, or only redaction tokens.
// Callers must treat '' as "no usable summary": automated posting must
// not fall back to the raw feedback text, which regex sanitization
// cannot make privacy-safe (names, addresses and medical details pass).
export function usablePublicSummary(text: string | null | undefined): string {
  if (!text) return '';
  const plain = sanitizeForPublicIssue(text).trim();
  if (!plain || plain.toLowerCase() === GENERIC_TITLE_TEXT.toLowerCase()) return '';
  if (!plain.replace(/\[(?:redacted[^\]]*|link removed)\]/g, '').trim()) return '';
  return plain;
}

// Single-line, public-safe title text from feedback, or '' when nothing
// usable remains (empty, the classifier's generic placeholder, or only
// redaction placeholders such as "[redacted-email]").
export function issueTitleText(text: string): string {
  const plain = sanitizeForPublicIssue(text)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:#+\s*|[-*•]\s+)/, '')
    .trim();
  if (!plain || plain === GENERIC_TITLE_TEXT) return '';
  if (!plain.replace(/\[(?:redacted[^\]]*|link removed)\]/g, '').trim()) return '';
  if (plain.length <= TITLE_MAX_LENGTH) return plain;
  const cut = plain.slice(0, TITLE_MAX_LENGTH).trimEnd();
  const lastSpace = cut.lastIndexOf(' ');
  const head = lastSpace > 40 ? cut.slice(0, lastSpace) : cut;
  return `${head}…`;
}

// Title for a public feedback issue: the first candidate with usable text
// (classifier summary, then the sanitized feedback itself), falling back
// to the generic category/page label. Input is re-sanitized so raw or
// partially sanitized text is never posted as-is.
export function feedbackIssueTitle(candidates: readonly string[], category: string, page: string): string {
  for (const candidate of candidates) {
    const text = issueTitleText(candidate);
    if (text) return `[Feedback] ${text}`;
  }
  return `[Feedback] ${safeIssueLabel(category)} on ${safeIssueLabel(page)}`;
}
