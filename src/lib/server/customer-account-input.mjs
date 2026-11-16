import { validPassword } from './auth-primitives.mjs';

const unsupportedEmailControls = /[\u0000-\u001f\u007f-\u009f]/;

export function validSignInEmail(value) {
  return typeof value === 'string' && value.length <= 320 &&
    !unsupportedEmailControls.test(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function accountEmail(value) {
  if (typeof value !== 'string' || unsupportedEmailControls.test(value)) return null;
  const email = value.trim().toLowerCase();
  return email.length >= 3 && email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function provisionInput(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const email = accountEmail(value.email);
  return email && validPassword(value.password) ? { email, password: value.password } : null;
}

export function rotationInput(value) {
  return value && typeof value === 'object' && !Array.isArray(value) && validPassword(value.password)
    ? { password: value.password } : null;
}

export function accountPage(params) {
  const entries = [...params.keys()];
  if (entries.some((key) => key !== 'page') || params.getAll('page').length > 1) return null;
  const value = params.get('page') ?? '1';
  return /^[1-9]\d{0,3}$/.test(value) ? Number(value) : null;
}

export function accountId(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
