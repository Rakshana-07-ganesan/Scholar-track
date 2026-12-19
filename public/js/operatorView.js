import { apiFetch, escapeHtml, formatDeadlineIST, showToast } from './utils.js';

export async function renderOperator(root) {
  document.title = 'Operator Console — ScholarTrack';

  root.innerHTML = `
    <div class="container" style="padding-top:1.75rem;">
      <div class="dash-header">
        <div>
          <h1 style="font-size:1.75rem;">Operator Console</h1>
          <p class="muted" style="margin:0;">Monitor official sources, inspect failed runs, trigger refreshes, and verify official URLs.</p>
        </div>
        <button type="button" id="refresh-all-btn" class="btn btn-primary">Refresh All Sources</button>
      </div>

      <div id="scrape-live-result" class="alert-banner alert-info" hidden></div>

      <section class="card" style="margin-bottom:1.5rem;">
        <h2>Official Sources</h2>
        <div class="table-wrap" id="sources-table-wrap">Loading sources...</div>
      </section>

      <div class="dash-main-grid" style="margin-bottom:1.5rem;">
        <section class="card">
          <h2>Add Official Notice from URL</h2>
          <p class="muted" style="font-size:0.88rem;">Only allowlisted official domains (<code>.gov.in</code>, <code>.nic.in</code>, <code>.ac.in</code>, <code>.edu.in</code>, <code>.res.in</code>) are accepted.</p>
          <div id="manual-err" class="alert-banner alert-error" hidden></div>
          <form id="extract-form" style="display:flex;gap:.5rem;margin-bottom:1rem;flex-wrap:wrap;">
            <input id="manual-url" type="url" required placeholder="https://scholarships.gov.in/..." style="flex:1;min-width:220px;" />
            <button type="submit" class="btn btn-outline" id="extract-btn">Fetch &amp; Preview</button>
          </form>

          <form id="confirm-notice-form" hidden>
            <div class="form-group">
              <label for="m-title">Title</label>
              <input id="m-title" name="title" required />
            </div>
            <div class="form-row-2">
              <div class="form-group">
                <label for="m-provider">Provider</label>
                <input id="m-provider" name="provider" required />
              </div>
              <div class="form-group">
                <label for="m-deadline">Deadline text (or blank if unknown)</label>
                <input id="m-deadline" name="deadline_text" placeholder="31-12-2026" />
              </div>
            </div>
            <div class="form-row-2">
              <div class="form-group">
                <label for="m-level">Study level</label>
                <input id="m-level" name="education_level" value="All" />
              </div>
              <div class="form-group">
                <label for="m-type">Type</label>
                <select id="m-type" name="notice_type">
                  <option value="scholarship">scholarship</option>
                  <option value="fellowship">fellowship</option>
                  <option value="grant">grant</option>
                </select>
              </div>
            </div>
            <div class="form-group">
              <label for="m-elig">Eligibility excerpt (from source)</label>
              <textarea id="m-elig" name="eligibility_excerpt" rows="3"></textarea>
            </div>
            <div class="form-group">
              <label for="m-ben">Benefit text</label>
              <input id="m-ben" name="benefit_text" />
            </div>
            <button type="submit" class="btn btn-teal">Confirm &amp; Save Official Notice</button>
          </form>
        </section>

        <section class="card">
          <h2>Failed Scrapes &amp; Alerts</h2>
          <div id="failed-scrapes-wrap" style="margin-bottom:1.25rem;">Loading...</div>
          <h3 style="font-size:1rem;">Alert Delivery Log</h3>
          <div id="alerts-log-wrap">Loading...</div>
        </section>
      </div>
    </div>
  `;

  async function loadAll() {
    try {
      const [{ sources }, { failed }, { logs: alertLogs }] = await Promise.all([
        apiFetch('/api/operator/sources'),
        apiFetch('/api/operator/logs'),
        apiFetch('/api/operator/alerts-log'),
      ]);

      document.getElementById('sources-table-wrap').innerHTML = `
        <table>
          <thead>
            <tr>
              <th>Source</th>
              <th>Approval</th>
              <th>Enabled</th>
              <th>Robots.txt</th>
              <th>Last Run</th>
              <th>Notices</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${sources
              .map(
                (s) => `
                  <tr>
                    <td>
                      <strong>${escapeHtml(s.name)}</strong><br/>
                      <span class="muted" style="font-size:0.8rem;">${escapeHtml(s.base_url)}</span>
                    </td>
                    <td>
                      <select class="approval-select" data-id="${s.source_id}" aria-label="Approval status for ${escapeHtml(s.name)}" style="min-height:36px;padding:0.25rem 0.5rem;">
                        <option value="approved" ${s.approval_status === 'approved' ? 'selected' : ''}>approved</option>
                        <option value="pending" ${s.approval_status === 'pending' ? 'selected' : ''}>pending</option>
                        <option value="rejected" ${s.approval_status === 'rejected' ? 'selected' : ''}>rejected</option>
                      </select>
                    </td>
                    <td>
                      <button type="button" class="btn btn-outline btn-sm toggle-enable-btn" data-id="${s.source_id}" data-enabled="${s.enabled}">
                        ${s.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </td>
                    <td><code>${escapeHtml(s.robots_status || 'pending')}</code></td>
                    <td>
                      ${escapeHtml(s.last_run_status || 'never')}<br/>
                      <span class="muted" style="font-size:0.78rem;">${
                        s.last_run_at ? escapeHtml(formatDeadlineIST(s.last_run_at)) : ''
                      }</span>
                    </td>
                    <td>${s.total_notices} stored (${s.last_notices_found ?? 0} last)</td>
                    <td>
                      ${
                        s.adapter_key !== 'manual_official'
                          ? `<button type="button" class="btn btn-outline btn-sm run-one-btn" data-id="${s.source_id}">Run now</button>`
                          : '<span class="muted">Manual</span>'
                      }
                    </td>
                  </tr>
                `
              )
              .join('')}
          </tbody>
        </table>
      `;

      document.querySelectorAll('.toggle-enable-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const next = btn.dataset.enabled === '1' ? 0 : 1;
          await apiFetch(`/api/operator/sources/${btn.dataset.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ enabled: Boolean(next) }),
          });
          showToast('Source updated');
          loadAll();
        });
      });

      document.querySelectorAll('.approval-select').forEach((sel) => {
        sel.addEventListener('change', async () => {
          await apiFetch(`/api/operator/sources/${sel.dataset.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ approval_status: sel.value }),
          });
          showToast('Approval status updated');
          loadAll();
        });
      });

      document.querySelectorAll('.run-one-btn').forEach((btn) => {
        btn.addEventListener('click', () => triggerScrape(Number(btn.dataset.id)));
      });

      const failedEl = document.getElementById('failed-scrapes-wrap');
      if (failed.length === 0) {
        failedEl.innerHTML = '<p class="muted" style="font-size:0.88rem;">No failed scrapes logged.</p>';
      } else {
        failedEl.innerHTML = failed
          .slice(0, 6)
          .map(
            (f) => `
              <div class="alert-banner alert-error" style="padding:0.65rem 0.85rem;font-size:0.84rem;">
                <strong>${escapeHtml(f.source_name)}</strong> (${escapeHtml(
              formatDeadlineIST(f.started_at)
            )}): ${escapeHtml(f.message)}
              </div>
            `
          )
          .join('');
      }

      const alertsEl = document.getElementById('alerts-log-wrap');
      if (alertLogs.length === 0) {
        alertsEl.innerHTML = '<p class="muted" style="font-size:0.88rem;">No alert deliveries yet.</p>';
      } else {
        alertsEl.innerHTML = alertLogs
          .slice(0, 8)
          .map(
            (a) => `
              <div style="padding:0.45rem 0;border-bottom:1px solid var(--border);font-size:0.83rem;">
                <strong>${escapeHtml(a.delivery_status)}</strong> · ${escapeHtml(a.message)}
              </div>
            `
          )
          .join('');
      }
    } catch (err) {
      document.getElementById('sources-table-wrap').innerHTML = `<div class="alert-banner alert-error">${escapeHtml(
        err.message
      )}</div>`;
    }
  }

  async function triggerScrape(sourceId = null) {
    const banner = document.getElementById('scrape-live-result');
    banner.hidden = false;
    banner.textContent = 'Running polite scraper against official sources...';
    try {
      const data = await apiFetch('/api/operator/scrape', {
        method: 'POST',
        body: JSON.stringify(sourceId ? { source_id: sourceId } : {}),
      });
      banner.innerHTML = data.results
        .map((r) => `<div><strong>${escapeHtml(r.name)}:</strong> ${escapeHtml(r.message)}</div>`)
        .join('');
      loadAll();
    } catch (err) {
      banner.textContent = `Scrape failed: ${err.message}`;
    }
  }

  document.getElementById('refresh-all-btn').addEventListener('click', () => triggerScrape(null));

  let extractedUrl = '';
  document.getElementById('extract-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('manual-err');
    errEl.hidden = true;
    const urlInput = document.getElementById('manual-url').value.trim();
    const btn = document.getElementById('extract-btn');
    btn.disabled = true;
    try {
      const { preview } = await apiFetch('/api/operator/notices/extract', {
        method: 'POST',
        body: JSON.stringify({ url: urlInput }),
      });
      extractedUrl = preview.url;
      document.getElementById('m-title').value = preview.title;
      document.getElementById('m-provider').value = preview.provider;
      document.getElementById('m-deadline').value = preview.deadline_text;
      document.getElementById('m-level').value = preview.education_level;
      document.getElementById('m-type').value = preview.notice_type;
      document.getElementById('m-elig').value = preview.eligibility_excerpt;
      document.getElementById('m-ben').value = preview.benefit_text;
      document.getElementById('confirm-notice-form').hidden = false;
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('confirm-notice-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const errEl = document.getElementById('manual-err');
    errEl.hidden = true;
    try {
      await apiFetch('/api/operator/notices', {
        method: 'POST',
        body: JSON.stringify({
          url: extractedUrl || document.getElementById('manual-url').value.trim(),
          title: form.title.value,
          provider: form.provider.value,
          deadline_text: form.deadline_text.value,
          education_level: form.education_level.value,
          notice_type: form.notice_type.value,
          eligibility_excerpt: form.eligibility_excerpt.value,
          benefit_text: form.benefit_text.value,
        }),
      });
      showToast('Official notice verified and saved!');
      form.hidden = true;
      document.getElementById('manual-url').value = '';
      loadAll();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
    }
  });

  await loadAll();
}
