'use strict';

const cheerio = require('cheerio');
const { extractDeadlineFromText, parseDeadlineDate } = require('../../services/dateParser');
const { validateOfficialUrl } = require('../../services/domainPolicy');
const {
  cleanText,
  slugify,
  inferEducationLevel,
  inferDiscipline,
  inferNoticeType,
} = require('./helpers');

const SOURCE_URL = 'https://online-inspire.gov.in/';

async function fetchPage(httpClient) {
  return httpClient.fetchText(SOURCE_URL);
}

function parse(html) {
  const $ = cheerio.load(html || '');
  const records = [];

  // 1. Top marquee announcements (often carry active extension/deadline dates)
  const marqueeText = cleanText($('marquee').first().text());
  if (marqueeText && marqueeText.length > 20) {
    const firstLink = $('marquee a[href]').first().attr('href');
    let url = `${SOURCE_URL}#marquee-${slugify(marqueeText).slice(0, 40)}`;
    if (firstLink && firstLink !== '#') {
      try {
        url = new URL(firstLink, SOURCE_URL).toString();
      } catch {
        // fallback to marquee fragment
      }
    }
    records.push({
      url,
      title: marqueeText.slice(0, 140),
      bodyText: marqueeText,
      category: 'Scholarship',
    });
  }

  // 2. Accordion sections: Scholarship, Fellowship, Faculty Fellowship, Internship
  $('#accordion h3').each((_i, h3El) => {
    const category = cleanText($(h3El).attr('title') || $(h3El).text()) || 'INSPIRE';
    const panel = $(h3El).next('div');

    panel.find('a[href]').each((_j, aEl) => {
      const href = $(aEl).attr('href');
      const title = cleanText($(aEl).text());
      if (!title || title.length < 10) return;
      if (!href || href === '#') return;
      // Skip blank template forms / old legacy 2013-2018 notices
      if (/blank format|helpline|visiting time|legacy batches/i.test(title)) return;

      let absUrl;
      try {
        absUrl = new URL(href, SOURCE_URL).toString();
      } catch {
        return;
      }

      records.push({
        url: absUrl,
        title,
        bodyText: `${category}: ${title}`,
        category,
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

    const extracted = extractDeadlineFromText(rec.bodyText);
    const directDate = !extracted.dueAtUtc ? parseDeadlineDate(rec.bodyText) : null;
    const dueAt = extracted.dueAtUtc || (directDate ? directDate.dueAtUtc : null);
    const timezone = extracted.dueAtUtc
      ? extracted.timezone
      : directDate
        ? directDate.timezone
        : 'Asia/Kolkata';

    out.push({
      url: urlCheck.normalizedUrl,
      title: rec.title,
      provider: 'Department of Science & Technology (DST INSPIRE)',
      notice_type: inferNoticeType(`${rec.category} ${rec.title}`),
      deadline_text: extracted.deadlineText || (directDate ? directDate.matchedText : null),
      due_at: dueAt,
      timezone,
      eligibility_excerpt: `Official DST INSPIRE (${rec.category}) notice: ${rec.title}. See official document for full eligibility criteria.`,
      source_snippet: extracted.sourceSnippet || rec.bodyText.slice(0, 300),
      benefit_text: 'DST INSPIRE Scholarship/Fellowship support as per Government of India DST guidelines.',
      education_level: inferEducationLevel(`${rec.category} ${rec.title}`),
      discipline: inferDiscipline(`science inspire ${rec.title}`),
      region: 'All India',
      withdrawn: /withdrawn|cancelled/i.test(rec.title),
    });
  }

  return out;
}

module.exports = {
  key: 'dst_inspire',
  sourceUrl: SOURCE_URL,
  fetch: fetchPage,
  parse,
  normalize,
};
