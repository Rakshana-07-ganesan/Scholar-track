export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.fields = data.fields || {};
    throw err;
  }
  return data;
}

export function showToast(message) {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  region.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

export function formatDeadlineIST(isoString, timezone = 'Asia/Kolkata') {
  if (!isoString) return 'Date not announced';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Date not announced';
  const formatted = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone === 'UTC' ? 'UTC' : 'Asia/Kolkata',
  }).format(d);
  return `${formatted} (${timezone})`;
}

export function formatTimeHHMM(isoString) {
  if (!isoString) return 'never';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  }).format(d) + ' IST';
}

export function formatRelativeTime(isoString) {
  if (!isoString) return 'Not checked yet';
  const ms = Date.now() - new Date(isoString).getTime();
  if (Number.isNaN(ms) || ms < 0) return 'Just now';
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function getUrgencyInfo(notice) {
  if (notice.notice_status === 'withdrawn') {
    return { cls: 'urgency-grey', color: '#94A3B8', text: 'Withdrawn', pct: 0 };
  }
  if (!notice.due_at) {
    return { cls: 'urgency-unknown', color: '#14B8A6', text: 'Date not announced', pct: 35 };
  }
  const diffMs = new Date(notice.due_at).getTime() - Date.now();
  if (diffMs <= 0 || notice.notice_status === 'closed') {
    return { cls: 'urgency-grey', color: '#94A3B8', text: 'Closed', pct: 0 };
  }
  const days = Math.ceil(diffMs / 86400000);
  const hours = Math.ceil(diffMs / 3600000);
  const text = days <= 1 ? `${hours} hour${hours === 1 ? '' : 's'} left` : `${days} days left`;

  if (days < 7) {
    return { cls: 'urgency-red', color: '#EF4444', text, pct: Math.max(12, Math.min(95, (7 - days) * 14)) };
  }
  if (days <= 30) {
    return { cls: 'urgency-amber', color: '#F59E0B', text, pct: Math.max(20, Math.min(80, 100 - days * 2)) };
  }
  return { cls: 'urgency-green', color: '#10B981', text, pct: 25 };
}

export function statusLabel(status) {
  const map = {
    confirmed: 'Confirmed',
    date_not_announced: 'Date not announced',
    date_changed: 'Date changed',
    conflicting: 'Conflicting dates',
    withdrawn: 'Withdrawn',
    closed: 'Closed',
  };
  return map[status] || status;
}

export function animateCounter(el, target) {
  if (!el) return;
  const end = Number(target) || 0;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || end === 0) {
    el.textContent = String(end);
    return;
  }
  const duration = 550;
  const start = performance.now();
  function step(now) {
    const progress = Math.min(1, (now - start) / duration);
    el.textContent = String(Math.round(end * progress));
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}
