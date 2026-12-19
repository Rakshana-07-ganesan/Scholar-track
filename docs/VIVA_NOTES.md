# Viva Notes — Plain-English Code Walkthrough

## 1. Parser & Normalization Functions

- **`parseDeadlineDate(input)` (`services/dateParser.js`)**:
  Checks a raw text string against five date patterns in order: ISO-8601 with timezone offset, `YYYY-MM-DD`, `DD-MM-YYYY` / `DD/MM/YYYY` / `DD.MM.YYYY`, `31 December 2026` (including `31st Dec 2026`), and `December 31, 2026`. Validates that the calendar date actually exists (rejecting `2026-02-30`). Date-only values are assumed to close at `23:59:59` in `Asia/Kolkata` (`+05:30`) and converted to a UTC ISO string via `kolkataToUtcIso()`, while keeping `'Asia/Kolkata'` in the `timezone` column. Anything unreadable returns `null`, which becomes `date_not_announced`.
- **`extractDeadlineFromText(text)` (`services/dateParser.js`)**:
  Splits prose into sentences (carefully ignoring dots inside `15.11.2026`), finds the first sentence containing a deadline keyword (`last date`, `closing date`, `open till`, `extended till`, etc.), parses the date from it, and returns both the UTC timestamp and the exact sentence (`sourceSnippet`) for auditability.
- **`validateOfficialUrl(rawUrl)` (`services/domainPolicy.js`)**:
  Parses the URL and checks that the protocol is `http:`/`https:` and the hostname ends with `.gov.in`, `.nic.in`, `.ac.in`, `.edu.in`, `.res.in`, or matches our explicit official allowlist (`aicte-india.org`, `anrfonline.in`). Everything else (like `buddy4study.com` or `careers360.com`) is rejected.
- **`nspSchemes.parse(html)` & `normalize(records)` (`scraper/adapters/nspSchemes.js`)**:
  Uses Cheerio to iterate over each ministry `.accordion-item` on `scholarships.gov.in/All-Scholarships`, reads each scheme's `<h6>` title, `<span>` date badges (`Student Application Open till : DD-MM-YYYY`), and official Specifications PDF link, then normalizes them into the shared adapter contract.
- **`processSourceNotices(...)` (`services/changeDetector.js`)**:
  Computes a SHA-256 `content_hash` for each normalized notice. Runs inside a single SQLite transaction: inserts new notices, skips untouched ones (updating `verified_at`), and when `due_at` changes on an existing notice, writes a row to `notice_changes`, sets status to `date_changed`, and uses `INSERT OR IGNORE` on `alerts` with `revision_key = "${noticeId}:${prev}->${next}"` (no timestamp!) so duplicate runs never create duplicate alerts. Finally calls `reconcileConflicts()` to flag matching scheme titles across different official sources if their closing dates disagree.

## 2. Important SQL Queries

- **Filtered Notices + Bookmark Join (`routes/notices.js`)**:
  ```sql
  SELECT n.*, s.name AS source_name, s.base_url AS source_base_url,
         CASE WHEN sn.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_saved
  FROM notices n
  JOIN sources s ON s.source_id = n.source_id
  LEFT JOIN saved_notices sn ON sn.notice_id = n.notice_id AND sn.user_id = ?
  ```
  Joins each notice with its source metadata and checks `saved_notices` for the logged-in `user_id` using a parameterized `?` placeholder.
- **Public Landing & Summary Strip Counts (`routes/notices.js`)**:
  Uses parameterized ISO-8601 UTC bounds (`due_at >= ? AND due_at <= ?`) to count `closingThisWeek` (next 7 days), `closingThisMonth` (next 30 days), and `dateChanges` from `notice_changes` over the last 7 days.
- **Unread Alert Count (`routes/alerts.js`)**:
  `LEFT JOIN user_alert_reads uar ON uar.alert_id = a.alert_id AND uar.user_id = ?` tracks per-student read state without modifying global alert records.
- **Idempotent Alert Deduplication (`services/changeDetector.js`)**:
  `INSERT OR IGNORE INTO alerts (..., revision_key, ...) VALUES (...)` leverages the `UNIQUE` index on `revision_key` so re-scraping the same revision never fires a second alert.
