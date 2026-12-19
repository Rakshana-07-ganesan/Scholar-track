'use strict';

const cheerio = require('cheerio');
const { chromium } = require('playwright');
const { extractDeadlineFromText } = require('../../services/dateParser');
const { validateOfficialUrl } = require('../../services/domainPolicy');
const { cleanText, slugify, inferEducationLevel, inferDiscipline, inferNoticeType } = require('./helpers');

const SOURCE_URL = 'https://www.dst.gov.in/offerings/call-for-proposals';

/**
 * Fetches the Next.js JS-rendered DST Call for Proposals & Fellowships page
 * using Playwright Chromium with the honest ScholarTrackBot User-Agent.
 */
async function fetchPage(_httpClient, options = {}) {
  const userAgent = options.userAgent || 'ScholarTrackBot/1.0 (student project; public-page monitoring)';
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  try {
    const context = await browser.newContext({ userAgent });
    const page = await context.newPage();
    await page.goto(SOURCE_URL, { waitUntil: 'networkidle', timeout: 25000 });
    await page.waitForSelector('.scheme-card', { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(1000);
    return await page.content();
  } finally {
    await browser.close();
  }
}

function parse(html) {
  const $ = cheerio.load(html || '');
  const records = [];
  const seenTitles = new Set();

  $('.scheme-card').each((_i, cardEl) => {
    const title = cleanText($(cardEl).find('.scheme-title').first().text());
    const intro = cleanText($(cardEl).find('.scheme-intro').first().text());
    const hrefAttr = $(cardEl).find('.scheme-card-footer a[href], a[href]').first().attr('href');
    if (!title || title.length < 6) return;
    if (seenTitles.has(title.toLowerCase())) return;
    seenTitles.add(title.toLowerCase());

    let url = `${SOURCE_URL}#${slugify(title).slice(0, 50)}`;
    if (hrefAttr && hrefAttr !== '#' && !hrefAttr.startsWith('javascript:')) {
      try {
        url = new URL(hrefAttr, SOURCE_URL).toString();
      } catch {
        // keep fragment
      }
    }

    records.push({
      url,
      title,
      bodyText: intro || title,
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

    out.push({
      url: urlCheck.normalizedUrl,
      title: rec.title,
      provider: 'Department of Science & Technology (DST)',
      notice_type: inferNoticeType(`${rec.title} ${rec.bodyText}`),
      deadline_text: extracted.deadlineText,
      due_at: extracted.dueAtUtc,
      timezone: extracted.timezone,
      eligibility_excerpt: rec.bodyText || 'See official notice for eligibility.',
      source_snippet: extracted.sourceSnippet || rec.bodyText.slice(0, 300),
      benefit_text: 'DST Fellowship / Call for Proposals financial support. See official DST details page.',
      education_level: inferEducationLevel(`${rec.title} ${rec.bodyText}`),
      discipline: inferDiscipline(`science ${rec.title} ${rec.bodyText}`),
      region: 'All India',
      withdrawn: /withdrawn|cancelled/i.test(rec.title),
    });
  }

  return out;
}

module.exports = {
  key: 'dst_fellowships',
  sourceUrl: SOURCE_URL,
  fetch: fetchPage,
  parse,
  normalize,
};
