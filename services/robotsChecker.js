'use strict';

/**
 * Parses robots.txt content for User-agent: * and ScholarTrackBot.
 * Evaluates whether a target pathname is allowed.
 */
function evaluateRobotsTxt(robotsText, pathname, botToken = 'scholartrackbot') {
  const lines = robotsText.split(/\r?\n/);
  const rules = { '*': [], [botToken]: [] };
  let activeAgents = [];

  for (const rawLine of lines) {
    const clean = rawLine.split('#')[0].trim();
    if (!clean) continue;
    const colonIdx = clean.indexOf(':');
    if (colonIdx === -1) continue;

    const directive = clean.slice(0, colonIdx).trim().toLowerCase();
    const value = clean.slice(colonIdx + 1).trim();

    if (directive === 'user-agent') {
      const agent = value.toLowerCase();
      if (activeAgents.length > 0 && (rules[activeAgents[0]]?.length || 0) > 0) {
        activeAgents = [agent];
      } else {
        activeAgents.push(agent);
      }
    } else if ((directive === 'disallow' || directive === 'allow') && activeAgents.length > 0) {
      for (const agent of activeAgents) {
        if (agent === '*' || agent.includes(botToken)) {
          const key = agent.includes(botToken) ? botToken : '*';
          rules[key].push({ type: directive, path: value });
        }
      }
    }
  }

  const applicable = rules[botToken].length > 0 ? rules[botToken] : rules['*'];
  let bestMatch = null;

  for (const rule of applicable) {
    if (!rule.path) continue; // Empty Disallow means allow all
    if (pathname.startsWith(rule.path)) {
      if (!bestMatch || rule.path.length > bestMatch.path.length) {
        bestMatch = rule;
      }
    }
  }

  if (bestMatch && bestMatch.type === 'disallow') {
    return { allowed: false, matchedRule: bestMatch.path };
  }
  return { allowed: true, matchedRule: null };
}

/**
 * Fetches and checks robots.txt before scraping a source URL.
 * Per project policy, HTTP 404 on robots.txt means "no restrictions" (allowed).
 */
async function checkRobots(targetUrl, userAgent, fetchImpl = fetch) {
  const parsed = new URL(targetUrl);
  const robotsUrl = `${parsed.origin}/robots.txt`;

  try {
    const res = await fetchImpl(robotsUrl, {
      headers: { 'User-Agent': userAgent },
      signal: AbortSignal.timeout(10000),
    });

    if (res.status === 404) {
      return { allowed: true, status: '404_no_restrictions', robotsUrl };
    }
    if (res.status === 403 || res.status === 401) {
      return { allowed: false, status: `blocked_${res.status}`, robotsUrl };
    }
    if (!res.ok) {
      return { allowed: false, status: `http_${res.status}`, robotsUrl };
    }

    const body = await res.text();
    const verdict = evaluateRobotsTxt(body, parsed.pathname);
    if (!verdict.allowed) {
      return {
        allowed: false,
        status: `disallowed:${verdict.matchedRule}`,
        robotsUrl,
      };
    }

    return { allowed: true, status: 'allowed', robotsUrl };
  } catch (err) {
    return { allowed: false, status: `error:${err.message}`, robotsUrl };
  }
}

module.exports = { checkRobots, evaluateRobotsTxt };
