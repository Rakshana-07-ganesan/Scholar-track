'use strict';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Polite HTTP client enforcing:
 * - Honest ScholarTrackBot User-Agent
 * - Minimum delay between requests per host (2-3s configurable)
 * - Request timeout
 * - Up to 3 retries with exponential backoff and retry ceiling
 */
function createHttpClient({ userAgent, delayMs = 2200, timeoutMs = 15000, maxRetries = 3, fetchImpl = fetch }) {
  const lastRequestByHost = new Map();

  async function waitForPoliteness(host) {
    if (delayMs <= 0) return;
    const prev = lastRequestByHost.get(host) || 0;
    const elapsed = Date.now() - prev;
    if (elapsed < delayMs) {
      await sleep(delayMs - elapsed);
    }
    lastRequestByHost.set(host, Date.now());
  }

  async function fetchText(url) {
    const parsed = new URL(url);
    let lastErr;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      await waitForPoliteness(parsed.host);
      try {
        const res = await fetchImpl(url, {
          headers: {
            'User-Agent': userAgent,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (res.status === 403 || res.status === 404 || res.status === 401) {
          const err = new Error(`HTTP ${res.status} from ${parsed.host}`);
          err.statusCode = res.status;
          err.noRetry = true;
          throw err;
        }

        if (!res.ok) {
          const err = new Error(`HTTP ${res.status} from ${parsed.host}`);
          err.statusCode = res.status;
          throw err;
        }

        return await res.text();
      } catch (err) {
        lastErr = err;
        if (err.noRetry || attempt === maxRetries) {
          break;
        }
        const backoff = Math.min(8000, 1000 * Math.pow(2, attempt));
        await sleep(backoff);
      }
    }

    throw lastErr;
  }

  return { fetchText };
}

module.exports = { createHttpClient };
