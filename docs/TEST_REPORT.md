# ScholarTrack Test Report

**Test Runner**: Vitest v2.1.9 (`npm test`)
**Result**: 3 test files passed, 14 tests passed (0 skipped, 0 failed).

| # | Test Suite & Case | Sample Input / Fixture | Expected Behavior | Actual Observed Result |
|---|---|---|---|---|
| 1 | `dateParser`: ISO date `YYYY-MM-DD` | `'2026-12-31'` | End of day `23:59:59` Asia/Kolkata stored as UTC `2026-12-31T18:29:59.000Z` | Passed (`2026-12-31T18:29:59.000Z`, `Asia/Kolkata`) |
| 2 | `dateParser`: Slash & dash dates | `'31-12-2026'`, `'31/12/2026'` | Both normalize to `2026-12-31T18:29:59.000Z` | Passed |
| 3 | `dateParser`: Long & ordinal dates | `'31 December 2026'`, `'31st Dec 2026'`, `'December 31, 2026'` | All parse to `2026-12-31T18:29:59.000Z` | Passed |
| 4 | `dateParser`: ISO with offsets | `'2026-12-31T17:30:00+05:30'`, `'2026-12-31T18:30:00Z'` | Preserves exact offset conversion to UTC | Passed (`12:00:00Z` and `18:30:00Z`) |
| 5 | `dateParser`: Invalid & unknown dates | `'2026-02-30'`, `'31-04-2026'`, `'Opening soon'` | Returns `null`; never invents a date | Passed (`null`) |
| 6 | `dateParser`: Sentence extraction | `'Applications are open. Last date to submit applications is 31-12-2026.'` | Extracts UTC date and exact source sentence | Passed |
| 7 | `scraper`: Malformed HTML & domain filter | `tests/fixtures/malformed.html` (broken tags, duplicate row, `buddy4study.com`) | Skips broken/non-official rows, deduplicates to 1 official notice | Passed (`1` notice) |
| 8 | `scraper`: Unknown deadline | `tests/fixtures/nsp_schemes_initial.html` (Schedule Pending) | `due_at: null`, `notice_status: 'date_not_announced'`, preserves official PDF URL | Passed |
| 9 | `scraper`: Revision & alert deduplication | `nsp_schemes_initial.html` -> `nsp_schemes_revised.html` (x2) | Updates existing notice, logs 1 row in `notice_changes`, creates 1 `deadline_revision` alert | Passed |
| 10 | `scraper`: Conflicting official dates | Two sources report `2026-12-31` vs `2027-01-15` for same title | Marks both `notice_status: 'conflicting'` | Passed |
| 11 | `scraper`: Unavailable & zero-notice source | Simulated HTTP 500 and empty HTML | Flags failure in `scrape_logs`, preserves existing notices, logs layout message on 0 notices | Passed |
| 12 | `api`: Honest empty stats | Empty DB `/api/notices/stats` | Returns `totalTracked: 0`, `closingThisWeek: 0` | Passed |
| 13 | `api`: Auth validation & RBAC | Invalid signup, `ADMIN_EMAIL` signup, duplicate email, wrong password | 400, 201 (`role: 'admin'`), 409, 401 | Passed |
| 14 | `api`: Timezone date filter & domain reject | `?due_from=2026-12-20&due_to=2027-01-05` + `careers360.com` POST | Returns only Dec notice; rejects `careers360.com` with 400 | Passed |

## Live-Challenge Revision Demo (`npm run demo:revision`)

Executed `node scripts/demoRevision.js` against an in-memory test database:
- Step 1 (Initial fixture): `inserted: 2, updated: 0, changesRecorded: 0, alertsCreated: 1`
- Step 2 (Revised fixture `2026-12-31 -> 2027-01-15`): `inserted: 0, updated: 1, changesRecorded: 1, alertsCreated: 1`
- Step 3 (Repeat same revision): `inserted: 0, updated: 0, changesRecorded: 0, alertsCreated: 0`
- Confirmed 1 `notice_changes` row and 1 `deadline_revision` alert with `revision_key: '1:2026-12-31->2027-01-15'`.
