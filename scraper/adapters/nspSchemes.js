'use strict';

const cheerio = require('cheerio');
const { parseDeadlineDate } = require('../../services/dateParser');
const { validateOfficialUrl } = require('../../services/domainPolicy');
const {
  cleanText,
  slugify,
  inferEducationLevel,
  inferDiscipline,
  inferRegion,
  inferNoticeType,
} = require('./helpers');

const SOURCE_URL = 'https://scholarships.gov.in/All-Scholarships';

async function fetchPage(httpClient) {
  return httpClient.fetchText(SOURCE_URL);
}

function parse(html) {
  const $ = cheerio.load(html || '');
  const records = [];

  $('.accordion-item').each((_i, accEl) => {
    const provider = cleanText($(accEl).find('.accordion-button').first().text()) || 'National Scholarship Portal';

    $(accEl)
      .find('.accordion-body .row')
      .each((_j, rowEl) => {
        const title = cleanText($(rowEl).find('h6').first().text());
        if (!title || title.length < 4) return;

        const badges = [];
        $(rowEl)
          .find('span')
          .each((_k, spanEl) => {
            const txt = cleanText($(spanEl).text());
            if (txt) badges.push(txt);
          });

        const links = [];
        $(rowEl)
          .find('a[href]')
          .each((_k, aEl) => {
            const href = $(aEl).attr('href');
            const label = cleanText($(aEl).text());
            if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
              try {
                const abs = new URL(href, SOURCE_URL).toString();
                links.push({ label, href: abs });
              } catch {
                // Ignore malformed relative links
              }
            }
          });

        const specLink = links.find((l) => /spec/i.test(l.label)) || links[0];
        const url = specLink ? specLink.href : `${SOURCE_URL}#${slugify(title)}`;

        const closingBadge =
          badges.find((b) => /student application\s*open till/i.test(b)) ||
          badges.find((b) => /open till|last date|closing/i.test(b)) ||
          '';

        records.push({
          url,
          title,
          provider,
          badges,
          closingBadge,
          faqUrl: (links.find((l) => /faq/i.test(l.label)) || {}).href || null,
        });
      });
  });

  return records;
}

function normalize(records) {
  const out = [];
  const seen = new Set();

  for (const rec of records) {
    const urlCheck = validateOfficialUrl(rec.url);
    if (!urlCheck.allowed) continue;
    if (seen.has(urlCheck.normalizedUrl)) continue;
    seen.add(urlCheck.normalizedUrl);

    const parsedDate = rec.closingBadge ? parseDeadlineDate(rec.closingBadge) : null;
    const combined = `${rec.title} ${rec.provider}`;

    const schemeKindMatch = rec.title.match(/\(([^)]+Scheme)\)/i);
    const benefitText = schemeKindMatch
      ? `${schemeKindMatch[1]} listed on NSP (AY 2026-27). See official scheme specifications PDF for exact stipend/amount.`
      : 'Listed on National Scholarship Portal (AY 2026-27). See official scheme specifications for financial benefits.';

    const badgeSummary = rec.badges.length > 0 ? rec.badges.join(' | ') : '';
    const eligibilityExcerpt = badgeSummary
      ? `Official NSP scheme administered by ${rec.provider}. Schedule: ${badgeSummary}. See official specifications PDF for full eligibility criteria.`
      : 'See official notice for eligibility.';

    out.push({
      url: urlCheck.normalizedUrl,
      title: rec.title,
      provider: rec.provider,
      notice_type: inferNoticeType(combined),
      deadline_text: rec.closingBadge || null,
      due_at: parsedDate ? parsedDate.dueAtUtc : null,
      timezone: parsedDate ? parsedDate.timezone : 'Asia/Kolkata',
      eligibility_excerpt: eligibilityExcerpt,
      source_snippet: rec.closingBadge || badgeSummary.slice(0, 300),
      benefit_text: benefitText,
      education_level: inferEducationLevel(combined),
      discipline: inferDiscipline(combined),
      region: inferRegion(combined),
      withdrawn: /withdrawn|cancelled|closed indefinitely/i.test(rec.title),
    });
  }

  return out;
}

module.exports = {
  key: 'nsp_schemes',
  sourceUrl: SOURCE_URL,
  fetch: fetchPage,
  parse,
  normalize,
};
