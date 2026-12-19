import { apiFetch, escapeHtml, formatDeadlineIST, showToast } from './utils.js';

export async function renderAlerts(root, { onUnreadChange }) {
  document.title = 'Alerts — ScholarTrack';
  root.innerHTML = `
    <div class="container" style="padding-top:1.75rem;">
      <div class="dash-header">
        <div>
          <h1 style="font-size:1.75rem;">Alert Center</h1>
          <p class="muted" style="margin:0;">Deadline revisions and newly tracked official notices.</p>
        </div>
        <button type="button" id="mark-all-read-btn" class="btn btn-outline">Mark all read</button>
      </div>
      <div id="alerts-list"><div class="skeleton-card"></div></div>
    </div>
  `;

  async function load() {
    const listEl = document.getElementById('alerts-list');
    try {
      const data = await apiFetch('/api/alerts');
      onUnreadChange(data.unreadCount);

      if (data.alerts.length === 0) {
        listEl.innerHTML = `
          <div class="card" style="text-align:center;padding:2.5rem;">
            <h3>No alerts yet</h3>
            <p class="muted">When official deadlines change or new notices arrive, alerts will appear here.</p>
          </div>
        `;
        return;
      }

      listEl.innerHTML = `
        <div class="notice-list">
          ${data.alerts
            .map(
              (a) => `
                <article class="card" style="border-left:5px solid ${a.is_read ? 'var(--border)' : 'var(--teal)'};">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:1rem;flex-wrap:wrap;">
                    <div>
                      <span class="pill ${a.alert_type === 'deadline_revision' ? 'pill-date_changed' : 'pill-confirmed'}">
                        ${escapeHtml(a.alert_type.replace('_', ' '))}
                      </span>
                      <span class="pill" style="background:var(--bg);border:1px solid var(--border);">Delivery: ${escapeHtml(
                        a.delivery_status
                      )}</span>
                      <p style="margin:.6rem 0 .25rem;font-weight:600;">${escapeHtml(a.message)}</p>
                      <div class="muted" style="font-size:0.84rem;">
                        ${escapeHtml(formatDeadlineIST(a.created_at))} ·
                        <a href="/notice/${a.notice_id}" data-link>View notice</a> ·
                        <a href="${escapeHtml(a.notice_url)}" target="_blank" rel="noopener noreferrer">Official site ↗</a>
                      </div>
                    </div>
                    ${
                      a.is_read
                        ? '<span class="muted" style="font-size:0.84rem;">Read</span>'
                        : `<button type="button" class="btn btn-outline btn-sm mark-read-btn" data-id="${a.alert_id}">Mark read</button>`
                    }
                  </div>
                </article>
              `
            )
            .join('')}
        </div>
      `;

      listEl.querySelectorAll('.mark-read-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await apiFetch(`/api/alerts/${btn.dataset.id}/read`, { method: 'POST' });
          load();
        });
      });
    } catch (err) {
      listEl.innerHTML = `<div class="alert-banner alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  document.getElementById('mark-all-read-btn').addEventListener('click', async () => {
    await apiFetch('/api/alerts/read-all', { method: 'POST' });
    showToast('All alerts marked as read.');
    load();
  });

  await load();
}
