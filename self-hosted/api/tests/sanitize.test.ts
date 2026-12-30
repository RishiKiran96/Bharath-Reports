import { describe, expect, it } from 'vitest';
import { feedbackIssueTitle, issueTitleText, usablePublicSummary } from '../src/sanitize.js';

describe('feedbackIssueTitle', () => {
  it('uses the feedback text, collapsed to one line and sanitized', () => {
    expect(feedbackIssueTitle(['Login button\nhangs  on mobile'], 'problem', 'all'))
      .toBe('[Feedback] Login button hangs on mobile');
    expect(feedbackIssueTitle(['Mail me at person@example.test about the crash'], 'problem', 'all'))
      .toBe('[Feedback] Mail me at [redacted-email] about the crash');
  });

  it('truncates long feedback to a single-line title', () => {
    const title = feedbackIssueTitle(
      ['The reports page crashes every single time I open it after the latest update to the app'],
      'problem',
      'all',
    );
    expect(title.startsWith('[Feedback] The reports page crashes')).toBe(true);
    expect(title.endsWith('…')).toBe(true);
    expect(title.length).toBeLessThanOrEqual('[Feedback] '.length + 81);
    expect(title).not.toContain('\n');
  });

  it('treats empty, generic-placeholder and redaction-only summaries as unusable', () => {
    expect(usablePublicSummary('')).toBe('');
    expect(usablePublicSummary(null)).toBe('');
    expect(usablePublicSummary('Feedback (see sanitized body)')).toBe('');
    expect(usablePublicSummary('[redacted-email]')).toBe('');
    expect(usablePublicSummary('Login hangs, mail person@example.test')).toBe('Login hangs, mail [redacted-email]');
  });

  it('falls back to category and page when no usable text remains', () => {
    expect(feedbackIssueTitle(['Feedback (see sanitized body)', 'person@example.test'], 'problem', 'all'))
      .toBe('[Feedback] problem on all');
    expect(issueTitleText('   ')).toBe('');
  });
});
