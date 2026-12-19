import { apiFetch, escapeHtml, showToast } from './utils.js';

function passwordStrength(pw) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const labels = ['Too weak', 'Fair', 'Good', 'Strong', 'Very strong'];
  const colors = ['#EF4444', '#F59E0B', '#14B8A6', '#10B981', '#059669'];
  return { score, pct: (score / 4) * 100, label: labels[score], color: colors[score] };
}

function attachPasswordToggle(btnId, inputId) {
  const btn = document.getElementById(btnId);
  const input = document.getElementById(inputId);
  if (!btn || !input) return;
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? 'Hide' : 'Show';
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });
}

export function renderLogin(root, { onAuthSuccess, navigate }) {
  document.title = 'Log In — ScholarTrack';
  root.innerHTML = `
    <section class="auth-split">
      <div class="auth-brand-panel">
        <div>
          <span class="eyebrow" style="background:rgba(255,255,255,0.16);color:#fff;">ScholarTrack</span>
          <h1 style="font-size:2.3rem;margin-top:.75rem;">Never miss a scholarship again.</h1>
          <p style="opacity:0.88;max-width:420px;margin-top:.85rem;">
            Track official Indian central &amp; research scholarships in one calm workspace — with verified IST countdowns and direct official links.
          </p>
        </div>
        <div style="opacity:0.85;font-size:0.9rem;">
          Approved domains only: <code>.gov.in</code> · <code>.nic.in</code> · <code>.res.in</code> · <code>.ac.in</code>
        </div>
      </div>

      <div class="auth-form-panel">
        <div class="auth-card card">
          <h1>Welcome back</h1>
          <p class="muted" style="margin-bottom:1.25rem;">Log in to your ScholarTrack student or operator account.</p>
          <div id="login-error" class="alert-banner alert-error" hidden></div>

          <form id="login-form" novalidate>
            <div class="form-group">
              <label for="login-email">Email address</label>
              <input id="login-email" name="email" type="email" autocomplete="email" required placeholder="student@college.ac.in" />
              <div class="field-error" id="err-login-email"></div>
            </div>

            <div class="form-group">
              <label for="login-password">Password</label>
              <div class="password-wrap">
                <input id="login-password" name="password" type="password" autocomplete="current-password" required />
                <button type="button" class="password-toggle" id="toggle-login-pw" aria-label="Show password">Show</button>
              </div>
              <div class="field-error" id="err-login-password"></div>
            </div>

            <div class="form-group" style="display:flex;align-items:center;gap:0.5rem;">
              <input id="login-remember" name="remember_me" type="checkbox" style="width:auto;min-height:auto;" />
              <label for="login-remember" style="margin:0;font-weight:500;">Remember me for 30 days</label>
            </div>

            <button type="submit" class="btn btn-primary" style="width:100%;" id="login-submit">Log In</button>
          </form>

          <p class="muted" style="margin-top:1.15rem;text-align:center;font-size:0.92rem;">
            New to ScholarTrack? <a href="/signup" data-link>Create an account</a>
          </p>
        </div>
      </div>
    </section>
  `;

  attachPasswordToggle('toggle-login-pw', 'login-password');

  const form = document.getElementById('login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBanner = document.getElementById('login-error');
    errBanner.hidden = true;
    document.getElementById('err-login-email').textContent = '';
    document.getElementById('err-login-password').textContent = '';

    const submitBtn = document.getElementById('login-submit');
    submitBtn.disabled = true;
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: form.email.value.trim(),
          password: form.password.value,
          remember_me: form.remember_me.checked,
        }),
      });
      showToast(`Welcome back, ${data.user.full_name}`);
      await onAuthSuccess(data.user);
      navigate('/dashboard');
    } catch (err) {
      errBanner.textContent = err.message;
      errBanner.hidden = false;
      if (err.fields?.email) document.getElementById('err-login-email').textContent = err.fields.email;
      if (err.fields?.password) document.getElementById('err-login-password').textContent = err.fields.password;
    } finally {
      submitBtn.disabled = false;
    }
  });
}

export function renderSignup(root, { onAuthSuccess, navigate }) {
  document.title = 'Sign Up — ScholarTrack';
  root.innerHTML = `
    <section class="auth-split">
      <div class="auth-brand-panel">
        <div>
          <span class="eyebrow" style="background:rgba(255,255,255,0.16);color:#fff;">Student Onboarding</span>
          <h1 style="font-size:2.3rem;margin-top:.75rem;">Never miss a scholarship again.</h1>
          <p style="opacity:0.88;max-width:420px;margin-top:.85rem;">
            Tell us your study level, discipline, and state so ScholarTrack can highlight relevant official notices for your verification.
          </p>
        </div>
        <div style="opacity:0.85;font-size:0.9rem;">
          Profile keywords only suggest relevance — always confirm final eligibility on the official website.
        </div>
      </div>

      <div class="auth-form-panel">
        <div class="auth-card card">
          <h1>Create your account</h1>
          <p class="muted" style="margin-bottom:1.1rem;">Free official scholarship &amp; fellowship tracking.</p>
          <div id="signup-error" class="alert-banner alert-error" hidden></div>

          <form id="signup-form" novalidate>
            <div class="form-group">
              <label for="su-name">Full name</label>
              <input id="su-name" name="full_name" required placeholder="Aarav Sharma" />
              <div class="field-error" id="err-full_name"></div>
            </div>

            <div class="form-group">
              <label for="su-email">Email address</label>
              <input id="su-email" name="email" type="email" required placeholder="aarav@example.ac.in" />
              <div class="field-error" id="err-email"></div>
            </div>

            <div class="form-row-2">
              <div class="form-group">
                <label for="su-level">Study level</label>
                <select id="su-level" name="study_level" required>
                  <option value="UG">UG (Undergraduate)</option>
                  <option value="PG">PG (Postgraduate)</option>
                  <option value="PhD">PhD / Doctoral</option>
                  <option value="Diploma">Diploma</option>
                  <option value="School">School (Pre/Post Matric)</option>
                  <option value="Postdoc">Postdoc</option>
                </select>
                <div class="field-error" id="err-study_level"></div>
              </div>
              <div class="form-group">
                <label for="su-region">State / Region</label>
                <input id="su-region" name="region" required placeholder="Maharashtra / All India" value="All India" />
                <div class="field-error" id="err-region"></div>
              </div>
            </div>

            <div class="form-group">
              <label for="su-disc">Programme / Discipline</label>
              <input id="su-disc" name="discipline" required placeholder="CSE, Science, Medical, Engineering..." />
              <div class="field-error" id="err-discipline"></div>
            </div>

            <div class="form-group">
              <label for="su-pw">Password (8+ chars, letter + number)</label>
              <div class="password-wrap">
                <input id="su-pw" name="password" type="password" required />
                <button type="button" class="password-toggle" id="toggle-su-pw" aria-label="Show password">Show</button>
              </div>
              <div class="strength-bar" aria-hidden="true"><div class="strength-fill" id="pw-strength-fill" style="width:0%"></div></div>
              <div class="muted" id="pw-strength-label" style="font-size:0.78rem;margin-top:0.2rem;"></div>
              <div class="field-error" id="err-password"></div>
            </div>

            <div class="form-group">
              <label for="su-pw2">Confirm password</label>
              <input id="su-pw2" name="confirm_password" type="password" required />
              <div class="field-error" id="err-confirm_password"></div>
            </div>

            <button type="submit" class="btn btn-primary" style="width:100%;" id="signup-submit">Create Account</button>
          </form>

          <p class="muted" style="margin-top:1rem;text-align:center;font-size:0.92rem;">
            Already have an account? <a href="/login" data-link>Log in</a>
          </p>
        </div>
      </div>
    </section>
  `;

  attachPasswordToggle('toggle-su-pw', 'su-pw');

  const pwInput = document.getElementById('su-pw');
  pwInput.addEventListener('input', () => {
    const info = passwordStrength(pwInput.value);
    const fill = document.getElementById('pw-strength-fill');
    const lbl = document.getElementById('pw-strength-label');
    fill.style.width = `${info.pct}%`;
    fill.style.background = info.color;
    lbl.textContent = pwInput.value ? `Strength: ${info.label}` : '';
  });

  const form = document.getElementById('signup-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBanner = document.getElementById('signup-error');
    errBanner.hidden = true;
    for (const key of ['full_name', 'email', 'study_level', 'region', 'discipline', 'password', 'confirm_password']) {
      document.getElementById(`err-${key}`).textContent = '';
    }

    if (form.password.value !== form.confirm_password.value) {
      document.getElementById('err-confirm_password').textContent = 'Passwords do not match.';
      return;
    }

    const submitBtn = document.getElementById('signup-submit');
    submitBtn.disabled = true;
    try {
      const data = await apiFetch('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          full_name: form.full_name.value.trim(),
          email: form.email.value.trim(),
          study_level: form.study_level.value,
          region: form.region.value.trim(),
          discipline: form.discipline.value.trim(),
          password: form.password.value,
          confirm_password: form.confirm_password.value,
        }),
      });
      showToast('Account created! Welcome to ScholarTrack.');
      await onAuthSuccess(data.user);
      navigate('/dashboard');
    } catch (err) {
      errBanner.textContent = escapeHtml(err.message);
      errBanner.hidden = false;
      if (err.fields) {
        for (const [field, msg] of Object.entries(err.fields)) {
          const el = document.getElementById(`err-${field}`);
          if (el) el.textContent = msg;
        }
      }
    } finally {
      submitBtn.disabled = false;
    }
  });
}
