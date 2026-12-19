'use strict';

const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const MONTHS = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function isValidCalendarDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Converts a calendar date (and optional HH:MM) in Asia/Kolkata (+05:30)
 * to a UTC ISO-8601 timestamp string. Date-only values default to 23:59:59 IST.
 */
function kolkataToUtcIso(year, month, day, hour = 23, minute = 59, second = 59) {
  if (!isValidCalendarDate(year, month, day)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null;
  const isoLocal = `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}+05:30`;
  const dateObj = new Date(isoLocal);
  if (Number.isNaN(dateObj.getTime())) return null;
  return dateObj.toISOString();
}

/**
 * Parses explicit time strings like "(23:59 hrs. IST)" or "5:30 PM" if present alongside a date.
 */
function extractTimeFromText(text) {
  if (!text) return null;
  const hr24 = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\s*(?:hrs\.?|hours|ist)?/i);
  if (hr24) {
    const h = Number(hr24[1]);
    const m = Number(hr24[2]);
    const ampm = text.slice(hr24.index, hr24.index + 24).match(/\b(am|pm)\b/i);
    if (ampm) {
      let adj = h;
      if (ampm[1].toLowerCase() === 'pm' && h < 12) adj += 12;
      if (ampm[1].toLowerCase() === 'am' && h === 12) adj = 0;
      return { hour: adj, minute: m, second: 0 };
    }
    return { hour: h, minute: m, second: 59 };
  }
  return null;
}

/**
 * Parses all required date formats into { dueAtUtc, timezone, matchedText } or null.
 * Supported formats:
 * - ISO with offsets: 2026-12-31T23:59:59+05:30, 2026-12-31T18:30:00Z
 * - YYYY-MM-DD: 2026-12-31
 * - DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY: 31-12-2026, 31/12/2026, 15.11.2026
 * - D Month YYYY (with optional ordinal): 31 December 2026, 31st Dec 2026
 * - Month D, YYYY: December 31, 2026
 */
function parseDeadlineDate(input) {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (!text) return null;

  // 1. ISO-8601 datetime with explicit offset or Z
  const isoMatch = text.match(
    /\b(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})\b/i
  );
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return null;
    const d = new Date(isoMatch[0]);
    if (Number.isNaN(d.getTime())) return null;
    const tzRaw = isoMatch[7].toUpperCase();
    const timezone = tzRaw === 'Z' ? 'UTC' : tzRaw === '+05:30' || tzRaw === '+0530' ? 'Asia/Kolkata' : tzRaw;
    return { dueAtUtc: d.toISOString(), timezone, matchedText: isoMatch[0] };
  }

  const timeHint = extractTimeFromText(text);

  // 2. YYYY-MM-DD
  const ymdMatch = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (ymdMatch) {
    const dueAtUtc = kolkataToUtcIso(
      Number(ymdMatch[1]),
      Number(ymdMatch[2]),
      Number(ymdMatch[3]),
      timeHint ? timeHint.hour : 23,
      timeHint ? timeHint.minute : 59,
      timeHint ? timeHint.second : 59
    );
    if (dueAtUtc) return { dueAtUtc, timezone: DEFAULT_TIMEZONE, matchedText: ymdMatch[0] };
    return null;
  }

  // 3. DD-MM-YYYY, DD/MM/YYYY, or DD.MM.YYYY
  const dmyMatch = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/);
  if (dmyMatch) {
    const dueAtUtc = kolkataToUtcIso(
      Number(dmyMatch[3]),
      Number(dmyMatch[2]),
      Number(dmyMatch[1]),
      timeHint ? timeHint.hour : 23,
      timeHint ? timeHint.minute : 59,
      timeHint ? timeHint.second : 59
    );
    if (dueAtUtc) return { dueAtUtc, timezone: DEFAULT_TIMEZONE, matchedText: dmyMatch[0] };
    return null;
  }

  // 4. 31 December 2026 / 31st Dec 2026 / 1'st June 2026
  const dMonYMatch = text.match(
    /\b(\d{1,2})(?:'?(?:st|nd|rd|th))?\s+([A-Za-z]+)[,.]?\s+(\d{4})\b/i
  );
  if (dMonYMatch) {
    const month = MONTHS[dMonYMatch[2].toLowerCase()];
    if (month) {
      const dueAtUtc = kolkataToUtcIso(
        Number(dMonYMatch[3]),
        month,
        Number(dMonYMatch[1]),
        timeHint ? timeHint.hour : 23,
        timeHint ? timeHint.minute : 59,
        timeHint ? timeHint.second : 59
      );
      if (dueAtUtc) return { dueAtUtc, timezone: DEFAULT_TIMEZONE, matchedText: dMonYMatch[0] };
      return null;
    }
  }

  // 5. December 31, 2026 / Dec 30 2026
  const monDYMatch = text.match(
    /\b([A-Za-z]+)\s+(\d{1,2})(?:'?(?:st|nd|rd|th))?[,.]?\s+(\d{4})\b/i
  );
  if (monDYMatch) {
    const month = MONTHS[monDYMatch[1].toLowerCase()];
    if (month) {
      const dueAtUtc = kolkataToUtcIso(
        Number(monDYMatch[3]),
        month,
        Number(monDYMatch[2]),
        timeHint ? timeHint.hour : 23,
        timeHint ? timeHint.minute : 59,
        timeHint ? timeHint.second : 59
      );
      if (dueAtUtc) return { dueAtUtc, timezone: DEFAULT_TIMEZONE, matchedText: monDYMatch[0] };
      return null;
    }
  }

  return null;
}

const DEADLINE_CUE_REGEX =
  /(?:last\s+date|closing\s+date|open\s+till|extended\s+(?:till|up\s*to)|deadline|apply\s+(?:by|before|till)|submit(?:ted)?\s+by|closes\s+on|due\s+date)/i;

/**
 * Extracts a deadline date and the exact source sentence from prose text.
 * Returns { dueAtUtc, timezone, deadlineText, sourceSnippet } or null fields if none found.
 */
function extractDeadlineFromText(text) {
  if (typeof text !== 'string' || !text.trim()) {
    return { dueAtUtc: null, timezone: DEFAULT_TIMEZONE, deadlineText: null, sourceSnippet: '' };
  }

  // Split into sentences without breaking DD.MM.YYYY dates
  const sentences = text
    .replace(/\s+/g, ' ')
    .split(/(?<!\d)\.(?!\d)\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sentence of sentences) {
    if (DEADLINE_CUE_REGEX.test(sentence)) {
      // Look for date after the cue if possible
      const cueMatch = sentence.match(DEADLINE_CUE_REGEX);
      const tail = cueMatch ? sentence.slice(cueMatch.index) : sentence;
      const parsed = parseDeadlineDate(tail) || parseDeadlineDate(sentence);
      if (parsed) {
        return {
          dueAtUtc: parsed.dueAtUtc,
          timezone: parsed.timezone,
          deadlineText: parsed.matchedText,
          sourceSnippet: sentence.slice(0, 400),
        };
      }
    }
  }

  return { dueAtUtc: null, timezone: DEFAULT_TIMEZONE, deadlineText: null, sourceSnippet: '' };
}

module.exports = {
  DEFAULT_TIMEZONE,
  parseDeadlineDate,
  extractDeadlineFromText,
  kolkataToUtcIso,
};
