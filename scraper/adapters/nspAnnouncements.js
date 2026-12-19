'use strict';

const cheerio = require('cheerio');
const { extractDeadlineFromText } = require('../../services/dateParser');
const { validateOfficialUrl } = require('../../services/domainPolicy');
const {
  cleanText,
  slugify,
  inferEducationLevel,
  inferDiscipline,
  inferRegion,
  inferNoticeType,
} = require('./helpers');

const SOURCE_URL = 'https://scholarships.gov.in/public/grievance/ViewMoreAnnouncement';

async function fetchPage(httpClient) {
  return httpClient.fetchText(SOURCE_URL);
}

function deriveAnnouncementTitle(text) {
  const quoted = text.match(/"([^"]{10,140})"/);
  if (quoted) return cleanText(quoted[1]);

  const schemeMatch = text.match(
    /(?:The\s+)?(PM[-\s]?[A-Z0-9–\- ]+(?:Scheme|Students|CSSS)[^.]{0,90}?)(?:\s+scheme\s+is|\s+is\s+now)/i
  );
  if (schemeMatch) return cleanText(schemeMatch[1]);

  const firstSentence = text.split(/\.\s+/)[0] || text;
  return cleanText(firstSentence).slice(0, 120);
}

function parse(html) {
  const $ = cheerio.load(html || '');
  const records = [];

  $('section.pages-section ul li').each((idx, liEl) => {
    const text = cleanText($(liEl).text());
    if (!text || text.length < 20) return;

    // Keep official scholarship scheme / portal cycle announcements; skip generic app/CSC/Aadhaar FAQs
    const isRelevant =
      /scholarship|scheme|application|renewal|portal is open|deadline|closing date|last date|udid/i.test(
        text
      ) && !/CSC|Play Store|error 904|Biometric Lock|NPCI/i.test(text);

    if (!isRelevant) return;

    let officialHref = null;
    $(liEl)
      .find('a[href]')
      .each((_j, aEl) => {
        const href = $(aEl).attr('href');
        if (!href) return;
        try {
          const abs = new URL(href, SOURCE_URL).toString();
          if (validateOfficialUrl(abs).allowed) {
            officialHref = abs;
          }
        } catch {
          // ignore
        }
      });

    const title = deriveAnnouncementTitle(text);
    const url = officialHref || `${SOURCE_URL}#announcement-${idx + 1}-${slugify(title).slice(0, 40)}`;

    records.push({
      url,
      title,
      bodyText: text,
      provider: 'National Scholarship Portal (NSP)',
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
    const withdrawn = /withdrawn|cancelled|discontinued/i.test(rec.bodyText);

    out.push({
      url: urlCheck.normalizedUrl,
      title: rec.title,
      provider: rec.provider,
      notice_type: inferNoticeType(rec.bodyText),
      deadline_text: extracted.deadlineText,
      due_at: extracted.dueAtUtc,
      timezone: extracted.timezone,
      eligibility_excerpt: rec.bodyText.slice(0, 500),
      source_snippet: extracted.sourceSnippet || rec.bodyText.slice(0, 300),
      benefit_text: 'Official NSP public announcement. See NSP scheme specifications for financial benefits.',
      education_level: inferEducationLevel(rec.bodyText),
      discipline: inferDiscipline(rec.bodyText),
      region: inferRegion(rec.bodyText),
      withdrawn,
    });
  }

  return out;
}

module.exports = {
  key: 'nsp_announcements',
  sourceUrl: SOURCE_URL,
  fetch: fetchPage,
  parse,
  normalize,
};
