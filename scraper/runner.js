'use strict';

const { checkRobots } = require('../services/robotsChecker');
const { createHttpClient } = require('../services/httpClient');
const { validateOfficialUrl } = require('../services/domainPolicy');
const { createChangeDetector } = require('../services/changeDetector');

const nspSchemes = require('./adapters/nspSchemes');
const nspAnnouncements = require('./adapters/nspAnnouncements');
const dstInspire = require('./adapters/dstInspire');
const icmrFellowships = require('./adapters/icmrFellowships');
const dstFellowships = require('./adapters/dstFellowships');

const ADAPTER_REGISTRY = {
  nsp_schemes: nspSchemes,
  nsp_announcements: nspAnnouncements,
  dst_inspire: dstInspire,
  icmr_fellowships: icmrFellowships,
  dst_fellowships: dstFellowships,
};

function createScraperRunner(db, config, mailer, deps = {}) {
  const adapters = deps.adapters || ADAPTER_REGISTRY;
  const robotsChecker = deps.checkRobots || checkRobots;
  const httpClient =
    deps.httpClient ||
    createHttpClient({
      userAgent: config.userAgent,
      delayMs: config.scrapeDelayMs,
      timeoutMs: 18000,
      maxRetries: 3,
      fetchImpl: deps.fetchImpl || fetch,
    });
  const changeDetector = deps.changeDetector || createChangeDetector(db, mailer);

  const insertLogStmt = db.prepare(`
    INSERT INTO scrape_logs (source_id, started_at, finished_at, status, message, notices_found)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const updateSourceRunStmt = db.prepare(`
    UPDATE sources
    SET robots_status = ?, last_run_at = ?, last_run_status = ?
    WHERE source_id = ?
  `);

  async function runSource(sourceRow) {
    const startedAt = new Date().toISOString();
    const adapter = adapters[sourceRow.adapter_key];

    if (!adapter) {
      const msg = `No adapter registered for key "${sourceRow.adapter_key}"`;
      const finishedAt = new Date().toISOString();
      insertLogStmt.run(sourceRow.source_id, startedAt, finishedAt, 'failed', msg, 0);
      updateSourceRunStmt.run(sourceRow.robots_status || 'unknown', finishedAt, 'failed', sourceRow.source_id);
      console.error(`[SCRAPE FAIL] ${sourceRow.name}: ${msg}`);
      return { sourceId: sourceRow.source_id, name: sourceRow.name, status: 'failed', noticesFound: 0, message: msg };
    }

    const domainCheck = validateOfficialUrl(sourceRow.base_url);
    if (!domainCheck.allowed) {
      const msg = `Rejected by domain allowlist: ${domainCheck.reason}`;
      const finishedAt = new Date().toISOString();
      insertLogStmt.run(sourceRow.source_id, startedAt, finishedAt, 'failed', msg, 0);
      updateSourceRunStmt.run('rejected_domain', finishedAt, 'failed', sourceRow.source_id);
      console.error(`[SCRAPE FAIL] ${sourceRow.name}: ${msg}`);
      return { sourceId: sourceRow.source_id, name: sourceRow.name, status: 'failed', noticesFound: 0, message: msg };
    }

    // Check robots.txt before every source run
    const robots = await robotsChecker(sourceRow.base_url, config.userAgent, deps.fetchImpl || fetch);
    if (!robots.allowed) {
      const msg = `Skipped due to robots.txt check (${robots.status})`;
      const finishedAt = new Date().toISOString();
      insertLogStmt.run(sourceRow.source_id, startedAt, finishedAt, 'failed', msg, 0);
      updateSourceRunStmt.run(robots.status, finishedAt, 'failed', sourceRow.source_id);
      console.warn(`[SCRAPE SKIP] ${sourceRow.name}: ${msg}`);
      return { sourceId: sourceRow.source_id, name: sourceRow.name, status: 'failed', noticesFound: 0, message: msg };
    }

    try {
      const rawHtml = await adapter.fetch(httpClient, { userAgent: config.userAgent });
      const parsed = adapter.parse(rawHtml);
      const normalized = adapter.normalize(parsed);

      if (!normalized || normalized.length === 0) {
        const msg = 'No recognizable notices found; layout may have changed';
        const finishedAt = new Date().toISOString();
        insertLogStmt.run(sourceRow.source_id, startedAt, finishedAt, 'failed', msg, 0);
        updateSourceRunStmt.run(robots.status, finishedAt, 'failed', sourceRow.source_id);
        console.warn(`[SCRAPE EMPTY] ${sourceRow.name}: ${msg}`);
        return { sourceId: sourceRow.source_id, name: sourceRow.name, status: 'failed', noticesFound: 0, message: msg };
      }

      const stats = await changeDetector.processSourceNotices(sourceRow.source_id, normalized, {
        markMissingWithdrawn: true,
      });

      const finishedAt = new Date().toISOString();
      const msg = `Saved ${normalized.length} notices (${stats.inserted} new, ${stats.updated} updated, ${stats.changesRecorded} deadline changes, ${stats.alertsCreated} alerts).`;
      insertLogStmt.run(sourceRow.source_id, startedAt, finishedAt, 'success', msg, normalized.length);
      updateSourceRunStmt.run(robots.status, finishedAt, 'success', sourceRow.source_id);
      console.log(`[SCRAPE OK] ${sourceRow.name}: ${msg}`);

      return {
        sourceId: sourceRow.source_id,
        name: sourceRow.name,
        adapterKey: sourceRow.adapter_key,
        status: 'success',
        noticesFound: normalized.length,
        ...stats,
        message: msg,
      };
    } catch (err) {
      const msg = err.message || 'Unknown scrape error';
      const finishedAt = new Date().toISOString();
      insertLogStmt.run(sourceRow.source_id, startedAt, finishedAt, 'failed', msg, 0);
      updateSourceRunStmt.run(robots.status, finishedAt, 'failed', sourceRow.source_id);
      console.error(`[SCRAPE ERROR] ${sourceRow.name}: ${msg}`);
      return { sourceId: sourceRow.source_id, name: sourceRow.name, status: 'failed', noticesFound: 0, message: msg };
    }
  }

  async function runAll({ sourceId = null } = {}) {
    let sources;
    if (sourceId !== null && sourceId !== undefined) {
      const row = db
        .prepare("SELECT * FROM sources WHERE source_id = ? AND adapter_key != 'manual_official'")
        .get(Number(sourceId));
      if (!row) {
        throw new Error('Source not found or cannot be auto-scraped.');
      }
      if (row.approval_status !== 'approved') {
        throw new Error('Source is not approved.');
      }
      sources = [row];
    } else {
      sources = db
        .prepare(
          "SELECT * FROM sources WHERE approval_status = 'approved' AND enabled = 1 AND adapter_key != 'manual_official' ORDER BY source_id ASC"
        )
        .all();
    }

    const results = [];
    for (const src of sources) {
      const res = await runSource(src);
      results.push(res);
    }
    return results;
  }

  return { runAll, runSource, ADAPTER_REGISTRY: adapters };
}

module.exports = { createScraperRunner, ADAPTER_REGISTRY };
