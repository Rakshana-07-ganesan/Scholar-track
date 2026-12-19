'use strict';

const ALLOWED_STUDY_LEVELS = new Set(['School', 'Diploma', 'UG', 'PG', 'PhD', 'Postdoc']);

function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function validateSignupInput(body) {
  const errors = {};
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const confirmPassword = typeof body.confirm_password === 'string' ? body.confirm_password : '';
  const studyLevel = typeof body.study_level === 'string' ? body.study_level.trim() : '';
  const discipline = typeof body.discipline === 'string' ? body.discipline.trim() : '';
  const region = typeof body.region === 'string' ? body.region.trim() : '';

  if (fullName.length < 2 || fullName.length > 120) {
    errors.full_name = 'Full name must be between 2 and 120 characters.';
  }
  if (!isValidEmail(email)) {
    errors.email = 'Please enter a valid email address.';
  }
  if (password.length < 8 || password.length > 128) {
    errors.password = 'Password must be at least 8 characters long.';
  } else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    errors.password = 'Password must include at least one letter and one number.';
  }
  if (confirmPassword !== undefined && body.confirm_password !== undefined && password !== confirmPassword) {
    errors.confirm_password = 'Passwords do not match.';
  }
  if (!ALLOWED_STUDY_LEVELS.has(studyLevel)) {
    errors.study_level = 'Please select a valid study level.';
  }
  if (discipline.length < 2 || discipline.length > 100) {
    errors.discipline = 'Please enter your programme or discipline (2–100 characters).';
  }
  if (region.length < 2 || region.length > 100) {
    errors.region = 'Please select or enter your state/region.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data: {
      full_name: fullName,
      email,
      password,
      study_level: studyLevel,
      discipline,
      region,
    },
  };
}

function validateLoginInput(body) {
  const errors = {};
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!isValidEmail(email)) {
    errors.email = 'Please enter a valid email address.';
  }
  if (!password) {
    errors.password = 'Password is required.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data: { email, password, remember_me: Boolean(body.remember_me) },
  };
}

module.exports = {
  ALLOWED_STUDY_LEVELS,
  isValidEmail,
  validateSignupInput,
  validateLoginInput,
};
