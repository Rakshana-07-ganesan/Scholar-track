'use strict';

const cheerio = require('cheerio');
const { extractDeadlineFromText, parseDeadlineDate } = require('../../services/dateParser');
const { validateOfficialUrl } = require('../../services/domainPolicy');
const { cleanText, slugify, inferEducationLevel, inferNoticeType } = require('./helpers');

const SOURCE_URL = 'https://www.icmr.gov.in/fellowships';

async function fetchPage(httpClient) {
  return httpClient.fetchText(SOURCE_URL);
}

function parse(html) {
  const $ = cheerio.load(html || '');
  const records = [];

  // 1. Announcements ticker items related to fellowships/studentships/PhD
  $('a, li, div').each((_i, el) => {
    // Only inspect leaf-like ticker items or links containing "Last Date" or "Fellowship" / "STS" / "PhD"
    if ($(el).children().length > 3) return;
    const text = cleanText($(el).text());
    if (text.length < 20 || text.length > 350) return;
    if (!/(?:STS|Fellowship|PhD|Post Doctoral|Clinical Scientists)/i.test(text)) return;
    if (!/(?:Last Date|Opening of online portal|Shortlisted|Scheme|Programme)/i.test(text)) return;

    const hrefAttr = $(el).is('a') ? $(el).attr('href') : $(el).find('a[href]').first().attr('href');
    let url = `${SOURCE_URL}#${slugify(text).slice(0, 50)}`;
    if (hrefAttr && hrefAttr !== '#' && !hrefAttr.startsWith('javascript:')) {
      try {
        url = new URL(hrefAttr, SOURCE_URL).toString();
      } catch {
        // keep fragment
      }
    }

    records.push({
      url,
      title: text.replace(/View More$/i, '').trim().slice(0, 140),
      bodyText: text,
    });
  });

  // 2. Main fellowship scheme cards inside <main>
  $('main .card, main article, main section div').each((_i, cardEl) => {
    const heading = cleanText($(cardEl).find('h2, h3, h4, h5').first().text());
    const linkEl = $(cardEl).find('a[href]').first();
    const href = linkEl.attr('href');
    if (!heading || heading.length < 8 || !href || href === '#') return;
    if (!/fellowship|scientist|jrf|sts|research/i.test(heading)) return;

    const bodyText = cleanText($(cardEl).text());
    if (bodyText.length > 600) return;

    let absUrl;
    try {
      absUrl = new URL(href, SOURCE_URL).toString();
    } catch {
      return;
    }

    records.push({
      url: absUrl,
      title: heading,
      bodyText,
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

    const extracted = extractDeadlineFromText(rec.bodyText);
    const directDate = !extracted.dueAtUtc ? parseDeadlineDate(rec.bodyText) : null;
    const dueAt = extracted.dueAtUtc || (directDate ? directDate.dueAtUtc : null);

    out.push({
      url: urlCheck.normalizedUrl,
      title: rec.title,
      provider: 'Indian Council of Medical Research (ICMR)',
      notice_type: inferNoticeType(rec.bodyText),
      deadline_text: extracted.deadlineText || (directDate ? directDate.matchedText : null),
      due_at: dueAt,
      timezone: extracted.dueAtUtc ? extracted.timezone : 'Asia/Kolkata',
      eligibility_excerpt: rec.bodyText.slice(0, 450) || 'See official notice for eligibility.',
      source_snippet: extracted.sourceSnippet || rec.bodyText.slice(0, 300),
      benefit_text: 'ICMR biomedical/health research fellowship or studentship. See official ICMR page for stipend details.',
      education_level: inferEducationLevel(rec.bodyText),
      discipline: 'Medical & Health Sciences',
      region: 'All India',
      withdrawn: /withdrawn|cancelled/i.test(rec.title),
    });
  }

  return out;
}

module.exports = {
  key: 'icmr_fellowships',
  sourceUrl: SOURCE_URL,
  fetch: fetchPage,
  parse,
  normalize,
};
