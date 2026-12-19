import { apiFetch, animateCounter, formatRelativeTime } from './utils.js';

export async function renderLanding(root, user) {
  document.title = 'ScholarTrack — Never miss a scholarship deadline';

  let stats = {
    totalTracked: 0,
    closingThisWeek: 0,
    sourcesMonitored: 0,
    lastCheckedAt: null,
  };
  try {
    stats = await apiFetch('/api/notices/stats');
  } catch {
    // Keep honest zeros if unreachable
  }

  root.innerHTML = `
    <section class="hero-mesh">
      <div class="container hero-grid">
        <div>
          <span class="eyebrow">Verified Indian Government &amp; Institution Sources</span>
          <h1 class="hero-title">Never miss a scholarship deadline.</h1>
          <p class="hero-sub">
            ScholarTrack collects public scholarship and fellowship notices directly from official
            <code>.gov.in</code> portals, normalizes deadlines into IST, detects date extensions, and links
            straight to the original source page.
          </p>
          <div style="display:flex;gap:.85rem;flex-wrap:wrap;">
            ${
              user
                ? `<a href="/dashboard" class="btn btn-primary" data-link>Open My Dashboard</a>`
                : `<a href="/signup" class="btn btn-primary" data-link>Create Student Account</a>
                   <a href="/login" class="btn btn-outline" data-link>Log In</a>`
            }
          </div>
          <div class="stats-row" aria-label="Live portal statistics">
            <div class="stat-tile">
              <div class="stat-value" id="stat-tracked">0</div>
              <div class="stat-label">Official notices tracked</div>
            </div>
            <div class="stat-tile">
              <div class="stat-value" id="stat-week">0</div>
              <div class="stat-label">Closing within 7 days</div>
            </div>
            <div class="stat-tile">
              <div class="stat-value" id="stat-sources">0</div>
              <div class="stat-label">Official portals monitored</div>
            </div>
          </div>
          <p class="muted" style="font-size:0.84rem;margin-top:0.85rem;">
            Last source check: <strong>${formatRelativeTime(stats.lastCheckedAt)}</strong>
          </p>
        </div>
        <div class="card" style="padding:1.75rem;">
          <h2 style="font-size:1.2rem;">Why students trust ScholarTrack</h2>
          <p class="muted" style="font-size:0.94rem;">
            <strong>Only official sources.</strong> Every notice links to its original page.
          </p>
          <ul style="padding-left:1.15rem;margin:1rem 0 0;display:grid;gap:.65rem;">
            <li>Zero aggregator blogs or unverified third-party mirrors.</li>
            <li>Unknown deadlines stay honestly labelled <em>Date not announced</em>.</li>
            <li>If two official pages disagree, both dates &amp; links are shown side by side.</li>
            <li>Automatic change detection alerts you when a portal extends or revises a closing date.</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="section-pad">
      <div class="container">
        <h2 style="margin-bottom:1.25rem;">How it works</h2>
        <div class="grid-3">
          <article class="card">
            <span class="pill pill-confirmed">Step 1</span>
            <h3 style="margin-top:.75rem;">Polite Official Monitoring</h3>
            <p class="muted">We check <code>robots.txt</code> before every run and collect public notices from approved government portals like NSP, DST INSPIRE, and ICMR.</p>
          </article>
          <article class="card">
            <span class="pill pill-date_changed">Step 2</span>
            <h3 style="margin-top:.75rem;">IST Normalization &amp; Change Detection</h3>
            <p class="muted">Deadlines are parsed into <code>Asia/Kolkata</code> timestamps, tracked via content hashes, and logged with full revision history.</p>
          </article>
          <article class="card">
            <span class="pill pill-date_not_announced">Step 3</span>
            <h3 style="margin-top:.75rem;">Verify &amp; Apply Directly</h3>
            <p class="muted">Filter by study level, programme, or deadline window, bookmark favourites, and click through to the exact official application page.</p>
          </article>
        </div>
      </div>
    </section>
  `;

  animateCounter(document.getElementById('stat-tracked'), stats.totalTracked);
  animateCounter(document.getElementById('stat-week'), stats.closingThisWeek);
  animateCounter(document.getElementById('stat-sources'), stats.sourcesMonitored);
}
