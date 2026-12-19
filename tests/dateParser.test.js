import { describe, it, expect } from 'vitest';
import { parseDeadlineDate, extractDeadlineFromText } from '../services/dateParser';

describe('dateParser', () => {
  it('parses YYYY-MM-DD as end of day Asia/Kolkata in UTC', () => {
    const res = parseDeadlineDate('2026-12-31');
    expect(res).not.toBeNull();
    expect(res.timezone).toBe('Asia/Kolkata');
    // 2026-12-31 23:59:59 IST == 2026-12-31 18:29:59 UTC
    expect(res.dueAtUtc).toBe('2026-12-31T18:29:59.000Z');
  });

  it('parses DD-MM-YYYY and DD/MM/YYYY formats', () => {
    const dash = parseDeadlineDate('31-12-2026');
    const slash = parseDeadlineDate('31/12/2026');
    expect(dash.dueAtUtc).toBe('2026-12-31T18:29:59.000Z');
    expect(slash.dueAtUtc).toBe('2026-12-31T18:29:59.000Z');
  });

  it('parses long and ordinal month formats', () => {
    expect(parseDeadlineDate('31 December 2026').dueAtUtc).toBe('2026-12-31T18:29:59.000Z');
    expect(parseDeadlineDate('31st Dec 2026').dueAtUtc).toBe('2026-12-31T18:29:59.000Z');
    expect(parseDeadlineDate('December 31, 2026').dueAtUtc).toBe('2026-12-31T18:29:59.000Z');
  });

  it('parses ISO-8601 timestamps with explicit offsets', () => {
    const ist = parseDeadlineDate('2026-12-31T17:30:00+05:30');
    expect(ist.dueAtUtc).toBe('2026-12-31T12:00:00.000Z');
    expect(ist.timezone).toBe('Asia/Kolkata');

    const utc = parseDeadlineDate('2026-12-31T18:30:00Z');
    expect(utc.dueAtUtc).toBe('2026-12-31T18:30:00.000Z');
    expect(utc.timezone).toBe('UTC');
  });

  it('returns null for invalid or unparseable dates (never invents a date)', () => {
    expect(parseDeadlineDate('2026-02-30')).toBeNull();
    expect(parseDeadlineDate('31-04-2026')).toBeNull();
    expect(parseDeadlineDate('99-99-2026')).toBeNull();
    expect(parseDeadlineDate('Opening soon')).toBeNull();
    expect(parseDeadlineDate('')).toBeNull();
  });

  it('extracts deadline and exact source sentence from prose', () => {
    const res = extractDeadlineFromText(
      'Applications are open. Last date to submit applications is 31-12-2026. Keep documents ready.'
    );
    expect(res.dueAtUtc).toBe('2026-12-31T18:29:59.000Z');
    expect(res.sourceSnippet).toContain('Last date to submit applications is 31-12-2026');
  });
});
