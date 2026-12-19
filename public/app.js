import { apiFetch, escapeHtml, showToast } from './js/utils.js';
import { renderLanding } from './js/landing.js';
import { renderLogin, renderSignup } from './js/authViews.js';
import { renderDashboard, renderNoticeDetail } from './js/dashboard.js';
import { renderAlerts } from './js/alertsView.js';
import { renderOperator } from './js/operatorView.js';

let currentUser = null;
let unreadAlerts = 0;

function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('st_theme', next);
  const icon = document.getElementById('theme-icon');
  if (icon) icon.textContent = next === 'dark' ? '☀️' : '🌙';
}

function renderNav() {
  const nav = document.getElementById('main-nav');
  if (!nav) return;
  const path = window.location.pathname;
  const active = (p) => (path === p ? 'active' : '');

  if (!currentUser) {
    nav.innerHTML = `
      <a href="/" class="nav-link ${active('/')}" data-link>Home</a>
      <a href="/login" class="nav-link ${active('/login')}" data-link>Log In</a>
      <a href="/signup" class="btn btn-primary btn-sm" data-link>Sign Up</a>
    `;
    return;
  }

  nav.innerHTML = `
    <a href="/dashboard" class="nav-link ${active('/dashboard')}" data-link>Dashboard</a>
    <a href="/saved" class="nav-link ${active('/saved')}" data-link>My Saved</a>
    <a href="/alerts" class="nav-link ${active('/alerts')}" data-link>
      Alerts ${unreadAlerts > 0 ? `<span class="badge-count">${unreadAlerts}</span>` : ''}
    </a>
    ${
      currentUser.role === 'admin'
        ? `<a href="/operator" class="nav-link ${active('/operator')}" data-link>Operator</a>`
        : ''
    }
    <button type="button" id="logout-btn" class="btn btn-outline btn-sm">Log Out</button>
  `;

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    currentUser = null;
    unreadAlerts = 0;
    showToast('Logged out.');
    navigate('/');
  });
}

async function refreshUserAndUnread() {
  try {
    const me = await apiFetch('/api/auth/me');
    currentUser = me.user;
    if (currentUser.theme_preference) {
      applyTheme(currentUser.theme_preference);
    }
    const alertsData = await apiFetch('/api/alerts');
    unreadAlerts = alertsData.unreadCount || 0;
  } catch {
    currentUser = null;
    unreadAlerts = 0;
  }
}

async function renderRoute() {
  const root = document.getElementById('app-root');
  const path = window.location.pathname;
  renderNav();

  if (path === '/') {
    await renderLanding(root, currentUser);
    return;
  }
  if (path === '/login') {
    if (currentUser) return navigate('/dashboard');
    renderLogin(root, {
      onAuthSuccess: async (user) => {
        currentUser = user;
        applyTheme(user.theme_preference || localStorage.getItem('st_theme') || 'light');
        await refreshUserAndUnread();
      },
      navigate,
    });
    return;
  }
  if (path === '/signup') {
    if (currentUser) return navigate('/dashboard');
    renderSignup(root, {
      onAuthSuccess: async (user) => {
        currentUser = user;
        await refreshUserAndUnread();
      },
      navigate,
    });
    return;
  }

  // Protected routes
  if (!currentUser) {
    return navigate('/login');
  }

  if (path === '/dashboard') {
    await renderDashboard(root, { user: currentUser, savedOnly: false });
  } else if (path === '/saved') {
    await renderDashboard(root, { user: currentUser, savedOnly: true });
  } else if (path === '/alerts') {
    await renderAlerts(root, {
      onUnreadChange: (count) => {
        unreadAlerts = count;
        renderNav();
      },
    });
  } else if (path === '/operator') {
    if (currentUser.role !== 'admin') {
      root.innerHTML = `<div class="container" style="padding:2rem 1rem;"><div class="alert-banner alert-error">Operator access required (admin role).</div></div>`;
      return;
    }
    await renderOperator(root);
  } else if (/^\/notice\/\d+$/.test(path)) {
    const id = path.split('/').pop();
    await renderNoticeDetail(root, id);
  } else {
    root.innerHTML = `<div class="container" style="padding:2rem 1rem;"><div class="card"><h1>404 — Not Found</h1><p class="muted">${escapeHtml(
      path
    )} was not found.</p></div></div>`;
  }
}

export function navigate(path) {
  if (window.location.pathname !== path) {
    window.history.pushState({}, '', path);
  }
  document.getElementById('main-nav')?.classList.remove('open');
  renderRoute();
}

async function boot() {
  applyTheme(localStorage.getItem('st_theme') || 'light');

  document.getElementById('theme-toggle')?.addEventListener('click', async () => {
    const curr = document.documentElement.getAttribute('data-theme') || 'light';
    const next = curr === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    if (currentUser) {
      apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ theme_preference: next }),
      }).catch(() => {});
    }
  });

  document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
    const nav = document.getElementById('main-nav');
    const expanded = nav.classList.toggle('open');
    document.getElementById('mobile-menu-btn').setAttribute('aria-expanded', String(expanded));
  });

  document.body.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-link]');
    if (!link) return;
    const href = link.getAttribute('href');
    if (href && href.startsWith('/')) {
      e.preventDefault();
      navigate(href);
    }
  });

  window.addEventListener('popstate', renderRoute);

  await refreshUserAndUnread();
  await renderRoute();
}

boot();
