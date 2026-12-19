-- Seed approved official Indian government & institution sources
INSERT OR IGNORE INTO sources (
  name,
  base_url,
  adapter_key,
  approval_status,
  enabled,
  robots_status,
  terms_reviewed_at
) VALUES
  (
    'National Scholarship Portal (NSP) — All Schemes',
    'https://scholarships.gov.in/All-Scholarships',
    'nsp_schemes',
    'approved',
    1,
    'pending_check',
    '2026-12-19T03:35:00.000Z'
  ),
  (
    'National Scholarship Portal (NSP) — Announcements',
    'https://scholarships.gov.in/public/grievance/ViewMoreAnnouncement',
    'nsp_announcements',
    'approved',
    1,
    'pending_check',
    '2026-12-19T03:35:00.000Z'
  ),
  (
    'DST INSPIRE Portal — Announcements',
    'https://online-inspire.gov.in/',
    'dst_inspire',
    'approved',
    1,
    'pending_check',
    '2026-12-19T03:35:00.000Z'
  ),
  (
    'ICMR Fellowships & Announcements',
    'https://www.icmr.gov.in/fellowships',
    'icmr_fellowships',
    'approved',
    1,
    'pending_check',
    '2026-12-19T03:35:00.000Z'
  ),
  (
    'DST Call for Proposals & Fellowships (Playwright)',
    'https://www.dst.gov.in/offerings/call-for-proposals',
    'dst_fellowships',
    'approved',
    1,
    'pending_check',
    '2026-12-19T03:35:00.000Z'
  );
