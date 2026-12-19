'use strict';

// Suffixes of official Indian government and academic domains
const ALLOWED_SUFFIXES = ['.gov.in', '.nic.in', '.ac.in', '.edu.in', '.res.in'];

// Explicitly approved official statutory/research domains outside the suffixes above
const EXPLICIT_APPROVED_DOMAINS = new Set([
  'aicte-india.org',
  'www.aicte-india.org',
  'anrfonline.in',
  'www.anrfonline.in',
]);

/**
 * Checks whether a URL belongs to an approved official domain.
 * Rejects aggregators (e.g., Buddy4Study, Careers360) and non-HTTP(S) schemes.
 */
function validateOfficialUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { allowed: false, reason: 'URL is empty or not a string.' };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { allowed: false, reason: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { allowed: false, reason: `Unsupported protocol: ${parsed.protocol}` };
  }

  const host = parsed.hostname.toLowerCase();
  const suffixAllowed = ALLOWED_SUFFIXES.some(
    (suffix) => host === suffix.slice(1) || host.endsWith(suffix)
  );
  const explicitAllowed = EXPLICIT_APPROVED_DOMAINS.has(host);

  if (!suffixAllowed && !explicitAllowed) {
    return {
      allowed: false,
      reason: `Domain "${host}" is not on the official government/institution allowlist.`,
    };
  }

  return { allowed: true, normalizedUrl: parsed.toString(), host };
}

module.exports = { validateOfficialUrl, ALLOWED_SUFFIXES, EXPLICIT_APPROVED_DOMAINS };
