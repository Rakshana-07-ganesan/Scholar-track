import {
  apiFetch,
  escapeHtml,
  formatDeadlineIST,
  formatRelativeTime,
  formatTimeHHMM,
  getUrgencyInfo,
  showToast,
  statusLabel,
} from './utils.js';

function renderNoticeCard(notice, idx) {
  const urgency = getUrgencyInfo(notice);
  const deadlineFormatted = formatDeadlineIST(notice.due_at, notice.timezone);
  const conflictsHtml =
    notice.notice_status === 'conflicting' && notice.conflicting_sources?.length
      ? `<div class="alert-banner alert-error" style="margin-top:0.75rem;margin-bottom:0;">
           <strong>Conflicting official dates detected:</strong>
           <ul style="margin:0.35rem 0 0;padding-left:1.2rem;">
             ${notice.conflicting_sources
               .map(
                 (c) =>
                   `<li>${escapeHtml(c.source_name)}: <strong>${escapeHtml(
                     formatDeadlineIST(c.due_at, c.timezone)
                   )}</strong> — <a href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">Official source</a></li>`
               )
               .join('')}
           </ul>
         </div>`
      : '';

  return `
    <article class="notice-card ${urgency.cls}" style="animation-delay:${Math.min(idx * 30, 240)}ms">
      <div class="notice-top">
        <div>
          <div style="display:flex;gap:.45rem;flex-wrap:wrap;margin-bottom:.45rem;">
            <span class="pill pill-${escapeHtml(notice.notice_status)}">${escapeHtml(
              statusLabel(notice.notice_status)
            )}</span>
            <span class="pill" style="background:var(--bg);border:1px solid var(--border);">${escapeHtml(
              notice.source_name
            )}</span>
            <span class="pill" style="background:var(--bg);border:1px solid var(--border);text-transform:capitalize;">${escapeHtml(
              notice.notice_type
            )}</span>
          </div>
          <h3 style="font-size:1.1rem;margin-bottom:.2rem;">
            <a href="/notice/${notice.notice_id}" data-link style="color:inherit;">${escapeHtml(notice.title)}</a>
          </h3>
          <p class="muted" style="margin:0;font-size:0.88rem;">
            ${escapeHtml(notice.provider)} · ${escapeHtml(notice.education_level)} · ${escapeHtml(
              notice.discipline
            )} · ${escapeHtml(notice.region)}
          </p>
        </div>
        <button
          type="button"
          class="btn btn-outline btn-sm save-toggle-btn"
          data-notice-id="${notice.notice_id}"
          aria-pressed="${notice.is_saved ? 'true' : 'false'}"
          aria-label="${notice.is_saved ? 'Remove from saved' : 'Save notice'}"
        >
          ${notice.is_saved ? '★ Saved' : '☆ Save'}
        </button>
      </div>

      <div class="countdown-box">
        <div>
          <div style="font-size:0.78rem;text-transform:uppercase;letter-spacing:.04em;" class="muted">Registration closes</div>
          <div style="font-weight:700;font-size:0.98rem;">${escapeHtml(deadlineFormatted)}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-weight:700;color:${urgency.color};font-size:0.95rem;">${escapeHtml(urgency.text)}</div>
          <div class="countdown-meter" aria-hidden="true">
            <div class="countdown-fill" style="width:${urgency.pct}%;background:${urgency.color};"></div>
          </div>
        </div>
      </div>

      <div style="display:grid;gap:0.45rem;font-size:0.91rem;">
        <div><strong>Who can apply:</strong> ${escapeHtml(notice.eligibility_excerpt)}</div>
        <div><strong>Benefits:</strong> ${escapeHtml(notice.benefit_text)}</div>
      </div>

      ${
        notice.profile_match?.matched
          ? `<div class="match-hint">✓ ${escapeHtml(notice.profile_match.hint)}</div>`
          : ''
      }
      ${conflictsHtml}

      <div class="notice-actions">
        <span class="muted" style="font-size:0.82rem;">Last checked ${escapeHtml(
          formatRelativeTime(notice.verified_at)
        )}</span>
        <div style="display:flex;gap:0.55rem;flex-wrap:wrap;">
          <a href="/notice/${notice.notice_id}" class="btn btn-outline btn-sm" data-link>Details &amp; History</a>
          <a href="${escapeHtml(
            notice.url
          )}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
            Apply on Official Website ↗
          </a>
        </div>
      </div>
    </article>
  `;
}

function renderEmptyState(lastCheckedAt, savedOnly) {
  const checkedLabel = lastCheckedAt
    ? `The latest check ran at ${formatTimeHHMM(lastCheckedAt)}`
    : 'No automated check has completed yet';

  return `
    <div class="card" style="text-align:center;padding:2.5rem 1.5rem;">
      <svg width="84" height="84" viewBox="0 0 84 84" fill="none" aria-hidden="true">
        <circle cx="42" cy="42" r="38" fill="#E6FBF7"/>
        <rect x="24" y="24" width="36" height="36" rx="8" stroke="#0B1B3A" stroke-width="2.5"/>
        <path d="M32 38h20M32 46h13" stroke="#14B8A6" stroke-width="2.5" stroke-linecap="round"/>
      </svg>
      <h3 style="margin-top:1rem;">${
        savedOnly ? 'No saved notices yet' : 'No official notices match right now'
      }</h3>
      <p class="muted" style="max-width:440px;margin:0.4rem auto 0;">
        ${
          savedOnly
            ? 'Bookmark any scholarship or fellowship from the main dashboard to keep it here.'
            : `No official notices yet for these filters. ${escapeHtml(checkedLabel)}.`
        }
      </p>
    </div>
  `;
}

export async function renderDashboard(root, { user, savedOnly = false }) {
  document.title = savedOnly ? 'My Saved — ScholarTrack' : 'Dashboard — ScholarTrack';

  root.innerHTML = `
    <div class="container">
      <div class="dash-header">
        <div>
          <h1 style="font-size:1.75rem;">${savedOnly ? 'My Saved Notices' : `Hello, ${escapeHtml(user.full_name)}`}</h1>
          <p class="muted" style="margin:0;">Track verified official scholarship &amp; fellowship deadlines in IST.</p>
        </div>
        <span class="profile-chip">${escapeHtml(user.study_level)} · ${escapeHtml(
          user.discipline
        )} · ${escapeHtml(user.region)}</span>
      </div>

      <section class="summary-strip" id="summary-strip" aria-label="Deadline summary">
        <div class="stat-tile"><div class="stat-value" id="sum-week">—</div><div class="stat-label">Closing this week</div></div>
        <div class="stat-tile"><div class="stat-value" id="sum-month">—</div><div class="stat-label">Closing this month</div></div>
        <div class="stat-tile"><div class="stat-value" id="sum-new">—</div><div class="stat-label">New this week</div></div>
        <div class="stat-tile"><div class="stat-value" id="sum-changes">—</div><div class="stat-label">Date changes</div></div>
      </section>

      <section class="filter-bar" aria-label="Search and filter notices">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.65rem;">
          <strong style="font-size:0.9rem;">Search &amp; Filters</strong>
          <button type="button" id="toggle-filters-btn" class="btn btn-outline btn-sm mobile-only">Toggle Filters</button>
        </div>
        <form id="filter-form" class="filter-body">
          <div class="filter-grid">
            <div>
              <label for="f-q">Keyword</label>
              <input id="f-q" name="q" type="search" placeholder="Search scheme, ministry, INSPIRE, AICTE..." />
            </div>
            <div>
              <label for="f-level">Study level</label>
              <select id="f-level" name="study_level">
                <option value="All">All levels</option>
                <option value="School">School</option>
                <option value="Diploma">Diploma</option>
                <option value="UG">UG</option>
                <option value="PG">PG</option>
                <option value="PhD">PhD</option>
              </select>
            </div>
            <div>
              <label for="f-type">Funding type</label>
              <select id="f-type" name="notice_type">
                <option value="All">All types</option>
                <option value="scholarship">Scholarship</option>
                <option value="fellowship">Fellowship</option>
                <option value="grant">Grant</option>
              </select>
            </div>
            <div>
              <label for="f-status">Verification status</label>
              <select id="f-status" name="status">
                <option value="All">All statuses</option>
                <option value="confirmed">Confirmed</option>
                <option value="date_not_announced">Date not announced</option>
                <option value="date_changed">Date changed</option>
                <option value="conflicting">Conflicting dates</option>
                <option value="closed">Closed</option>
                <option value="withdrawn">Withdrawn</option>
              </select>
            </div>
            <div>
              <label for="f-sort">Sort by</label>
              <select id="f-sort" name="sort">
                <option value="soonest">Closing soonest</option>
                <option value="updated">Recently updated</option>
              </select>
            </div>
            <div style="display:flex;gap:.4rem;">
              <button type="submit" class="btn btn-primary" style="width:100%;">Apply</button>
            </div>
          </div>
          <div class="filter-extra">
            <div>
              <label for="f-disc">Programme / Discipline</label>
              <input id="f-disc" name="discipline" placeholder="Engineering, Medical, Science..." />
            </div>
            <div>
              <label for="f-region">Region</label>
              <input id="f-region" name="region" placeholder="All India, NER, J&K..." />
            </div>
            <div>
              <label for="f-from">Deadline from (IST)</label>
              <input id="f-from" name="due_from" type="date" />
            </div>
            <div>
              <label for="f-to">Deadline to (IST)</label>
              <input id="f-to" name="due_to" type="date" />
            </div>
          </div>
        </form>
      </section>

      <div class="dash-main-grid">
        <section aria-label="Scholarship and fellowship notices">
          <div id="notices-count" class="muted" style="font-size:0.9rem;margin-bottom:0.75rem;">Loading official notices...</div>
          <div id="notices-container" class="notice-list">
            <div class="skeleton-card"></div>
            <div class="skeleton-card"></div>
          </div>
        </section>

        <aside class="sidebar-stack" aria-label="Deadlines and recent updates">
          <section class="card">
            <h2 style="font-size:1.1rem;">Deadline Timeline</h2>
            <p class="muted" style="font-size:0.83rem;margin-bottom:1rem;">Upcoming confirmed closing dates in order. Notices without announced dates are excluded.</p>
            <div id="timeline-container">Loading...</div>
          </section>

          <section class="card">
            <h2 style="font-size:1.1rem;">Recent Updates</h2>
            <p class="muted" style="font-size:0.83rem;margin-bottom:1rem;">Deadline revisions &amp; newly captured official notices.</p>
            <div id="updates-container">Loading...</div>
          </section>
        </aside>
      </div>
    </div>
  `;

  const toggleBtn = document.getElementById('toggle-filters-btn');
  const filterForm = document.getElementById('filter-form');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      filterForm.classList.toggle('collapsed');
    });
  }

  let statsLastChecked = null;

  async function loadStats() {
    try {
      const stats = await apiFetch('/api/notices/stats');
      statsLastChecked = stats.lastCheckedAt;
      document.getElementById('sum-week').textContent = stats.closingThisWeek;
      document.getElementById('sum-month').textContent = stats.closingThisMonth;
      document.getElementById('sum-new').textContent = stats.newThisWeek;
      document.getElementById('sum-changes').textContent = stats.dateChanges;
    } catch {
      // ignore
    }
  }

  async function loadNotices() {
    const params = new URLSearchParams();
    if (savedOnly) params.set('saved_only', 'true');
    const fd = new FormData(filterForm);
    for (const [k, v] of fd.entries()) {
      if (String(v).trim() && v !== 'All') params.set(k, String(v).trim());
    }

    const container = document.getElementById('notices-container');
    const countEl = document.getElementById('notices-count');
    try {
      const data = await apiFetch(`/api/notices?${params.toString()}`);
      countEl.textContent = `Showing ${data.total} official notice${data.total === 1 ? '' : 's'}`;
      if (data.notices.length === 0) {
        container.innerHTML = renderEmptyState(statsLastChecked, savedOnly);
      } else {
        container.innerHTML = data.notices.map((n, i) => renderNoticeCard(n, i)).join('');
      }

      const timelineEl = document.getElementById('timeline-container');
      if (data.timeline.length === 0) {
        timelineEl.innerHTML = '<p class="muted" style="font-size:0.88rem;">No upcoming confirmed deadlines yet.</p>';
      } else {
        timelineEl.innerHTML = data.timeline
          .map(
            (t) => `
              <div class="timeline-item">
                <span class="timeline-dot" aria-hidden="true"></span>
                <div style="font-size:0.8rem;font-weight:600;color:var(--teal-dark);">${escapeHtml(
                  formatDeadlineIST(t.due_at, t.timezone)
                )}</div>
                <div style="font-size:0.9rem;font-weight:600;">
                  <a href="/notice/${t.notice_id}" data-link style="color:inherit;">${escapeHtml(t.title)}</a>
                </div>
                <div class="muted" style="font-size:0.78rem;">${escapeHtml(t.provider)}</div>
              </div>
            `
          )
          .join('');
      }

      const updatesEl = document.getElementById('updates-container');
      const revs = data.recent_updates?.revisions || [];
      const recents = data.recent_updates?.new_notices || [];
      if (revs.length === 0 && recents.length === 0) {
        updatesEl.innerHTML = '<p class="muted" style="font-size:0.88rem;">No recent updates recorded yet.</p>';
      } else {
        const revHtml = revs
          .map(
            (r) => `
              <div style="padding:0.55rem 0;border-bottom:1px solid var(--border);font-size:0.86rem;">
                <span class="pill pill-date_changed">Revised</span>
                <div style="margin-top:0.25rem;font-weight:600;">${escapeHtml(r.title)}</div>
                <div class="muted">${escapeHtml(r.previous_deadline?.slice(0, 10) || 'None')} → ${escapeHtml(
              r.updated_deadline?.slice(0, 10) || 'None'
            )} · <a href="${escapeHtml(r.url)}" target="_blank" rel="noopener noreferrer">Source ↗</a></div>
              </div>
            `
          )
          .join('');
        const newHtml = recents
          .slice(0, 5)
          .map(
            (n) => `
              <div style="padding:0.55rem 0;border-bottom:1px solid var(--border);font-size:0.86rem;">
                <span class="pill pill-confirmed">Captured</span>
                <div style="margin-top:0.25rem;font-weight:600;">${escapeHtml(n.title)}</div>
                <div class="muted">${escapeHtml(n.source_name)} · <a href="${escapeHtml(
              n.url
            )}" target="_blank" rel="noopener noreferrer">Source ↗</a></div>
              </div>
            `
          )
          .join('');
        updatesEl.innerHTML = revHtml + newHtml;
      }

      container.querySelectorAll('.save-toggle-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.dataset.noticeId;
          const isSaved = btn.getAttribute('aria-pressed') === 'true';
          try {
            await apiFetch(`/api/notices/${id}/save`, { method: isSaved ? 'DELETE' : 'POST' });
            showToast(isSaved ? 'Removed from My Saved' : 'Saved to My Saved');
            loadNotices();
          } catch (err) {
            showToast(err.message);
          }
        });
      });
    } catch (err) {
      container.innerHTML = `<div class="alert-banner alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  filterForm.addEventListener('submit', (e) => {
    e.preventDefault();
    loadNotices();
  });

  await loadStats();
  await loadNotices();
}

export async function renderNoticeDetail(root, noticeId) {
  document.title = 'Notice Details — ScholarTrack';
  root.innerHTML = `<div class="container" style="padding:2rem 1rem;"><div class="skeleton-card"></div></div>`;

  try {
    const { notice } = await apiFetch(`/api/notices/${noticeId}`);
    document.title = `${notice.title} — ScholarTrack`;
    const urgency = getUrgencyInfo(notice);

    root.innerHTML = `
      <div class="container" style="padding-top:1.75rem;">
        <a href="/dashboard" data-link class="btn btn-outline btn-sm" style="margin-bottom:1rem;">← Back to Dashboard</a>

        <article class="card">
          <div class="notice-top">
            <div>
              <div style="display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:.6rem;">
                <span class="pill pill-${escapeHtml(notice.notice_status)}">${escapeHtml(
                  statusLabel(notice.notice_status)
                )}</span>
                <span class="pill" style="background:var(--bg);border:1px solid var(--border);">${escapeHtml(
                  notice.source_name
                )}</span>
                <span class="pill" style="background:var(--bg);border:1px solid var(--border);">${escapeHtml(
                  notice.notice_type
                )}</span>
              </div>
              <h1 style="font-size:1.65rem;">${escapeHtml(notice.title)}</h1>
              <p class="muted">${escapeHtml(notice.provider)} · ${escapeHtml(
                notice.education_level
              )} · ${escapeHtml(notice.discipline)} · ${escapeHtml(notice.region)}</p>
            </div>
            <a href="${escapeHtml(
              notice.url
            )}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
              Apply on Official Website ↗
            </a>
          </div>

          <div class="countdown-box" style="margin-top:1.25rem;">
            <div>
              <div class="muted" style="font-size:0.8rem;">REGISTRATION CLOSES</div>
              <strong style="font-size:1.08rem;">${escapeHtml(
                formatDeadlineIST(notice.due_at, notice.timezone)
              )}</strong>
            </div>
            <div style="font-weight:700;color:${urgency.color};">${escapeHtml(urgency.text)}</div>
          </div>

          <div style="display:grid;gap:1rem;margin-top:1.25rem;">
            <div>
              <h2 style="font-size:1.05rem;">Eligibility (from official source)</h2>
              <p>${escapeHtml(notice.eligibility_excerpt)}</p>
            </div>
            <div>
              <h2 style="font-size:1.05rem;">Benefits</h2>
              <p>${escapeHtml(notice.benefit_text)}</p>
            </div>
            ${
              notice.source_snippet
                ? `<div>
                     <h2 style="font-size:1.05rem;">Extracted Source Snippet</h2>
                     <blockquote style="margin:0;padding:0.75rem 1rem;background:var(--bg);border-left:4px solid var(--teal);border-radius:8px;">
                       ${escapeHtml(notice.source_snippet)}
                     </blockquote>
                   </div>`
                : ''
            }
            ${
              notice.profile_match?.matched
                ? `<div class="match-hint">✓ ${escapeHtml(notice.profile_match.hint)}</div>`
                : ''
            }
            <div style="font-size:0.88rem;" class="muted">
              <strong>Original Official URL:</strong>
              <a href="${escapeHtml(notice.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(notice.url)}</a><br/>
              <strong>Captured:</strong> ${escapeHtml(formatDeadlineIST(notice.captured_at))} ·
              <strong>Last Checked:</strong> ${escapeHtml(formatRelativeTime(notice.verified_at))}
            </div>
          </div>

          ${
            notice.conflicting_sources?.length
              ? `<div class="alert-banner alert-error" style="margin-top:1.25rem;">
                   <strong>Conflicting Official Sources:</strong>
                   <ul style="margin:0.4rem 0 0;">
                     ${notice.conflicting_sources
                       .map(
                         (c) =>
                           `<li>${escapeHtml(c.source_name)}: ${escapeHtml(
                             formatDeadlineIST(c.due_at, c.timezone)
                           )} — <a href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">Open source ↗</a></li>`
                       )
                       .join('')}
                   </ul>
                 </div>`
              : ''
          }

          <div style="margin-top:1.5rem;padding-top:1.25rem;border-top:1px solid var(--border);">
            <h2 style="font-size:1.1rem;">Deadline Change History</h2>
            ${
              notice.changes.length === 0
                ? '<p class="muted">No deadline revisions recorded for this notice.</p>'
                : `<div class="table-wrap">
                     <table>
                       <thead><tr><th>Changed At</th><th>Previous Deadline</th><th>Updated Deadline</th></tr></thead>
                       <tbody>
                         ${notice.changes
                           .map(
                             (c) => `
                               <tr>
                                 <td>${escapeHtml(formatDeadlineIST(c.changed_at))}</td>
                                 <td>${escapeHtml(formatDeadlineIST(c.previous_deadline))}</td>
                                 <td>${escapeHtml(formatDeadlineIST(c.updated_deadline))}</td>
                               </tr>
                             `
                           )
                           .join('')}
                       </tbody>
                     </table>
                   </div>`
            }
          </div>
        </article>
      </div>
    `;
  } catch (err) {
    root.innerHTML = `<div class="container" style="padding:2rem 1rem;"><div class="alert-banner alert-error">${escapeHtml(
      err.message
    )}</div></div>`;
  }
}
