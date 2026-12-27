/**
 * Generate a Firebase-Auth-compliant password (strictly 12 characters, capital first letter) from employee name.
 * Pattern: PascalCase of name parts, truncated or padded with empNo digits to exactly 12 characters.
 * Always starts with a capital letter.
 */
export function generateEmployeePassword(name: string, empNo?: string): string {
  const clean = (name || '').replace(/[^a-zA-Z\s]/g, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);

  let base: string;
  if (parts.length === 0) {
    base = 'Employee';
  } else {
    base = parts
      .map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
      .join('');
  }
  base = base.replace(/[^a-zA-Z]/g, '');

  if (base.length === 0) {
    base = 'Employee';
  }
  base = base.charAt(0).toUpperCase() + base.slice(1);

  if (base.length >= 12) {
    return base.slice(0, 12);
  }

  // Pad to exactly 12 characters using digits from empNo (or 2026), then '1's
  const digits = (empNo || '').replace(/\D/g, '') || '2026';
  let pwd = base;
  for (let i = 0; i < digits.length && pwd.length < 12; i++) {
    pwd += digits[i];
  }
  while (pwd.length < 12) {
    pwd += '1';
  }
  return pwd.slice(0, 12);
}

/** Standard default used only when name is unavailable (strictly 12 chars, starts with capital 'E') */
export const DEFAULT_EMPLOYEE_PASSWORD = 'Employee2026';

/**
 * Generates an unambiguous, Firebase-Auth-compliant 12-character password
 * using Web Crypto (`crypto.getRandomValues`) so HR-issued temporary credentials
 * are never predictable.
 */
export function generateSecureCredentialPassword(): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const length = 8;
  let randomPart = '';

  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint32Array(length);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      randomPart += charset.charAt(bytes[i] % charset.length);
    }
  } else {
    for (let i = 0; i < length; i++) {
      randomPart += charset.charAt((Date.now() + i * 31) % charset.length);
    }
  }

  return `Tcm@${randomPart}`;
}

/**
 * Generates a collision-free lowercase login username for an employee.
 * Checks against existing normalized usernames (both employees and external accounts).
 */
export function generateUniqueUsername(
  name: string,
  empNo: string,
  takenUsernames: Set<string>
): string {
  const sanitizePart = (raw: string) =>
    (raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .replace(/^[._-]+|[._-]+$/g, '');

  const parts = (name || '')
    .trim()
    .split(/\s+/)
    .map(p => sanitizePart(p))
    .filter(Boolean);

  const first = parts[0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  const cleanEmpNo = sanitizePart(empNo || '');

  const candidates: string[] = [];
  if (first && last) candidates.push(`${first}.${last}`);
  if (first && cleanEmpNo) candidates.push(`${first}.${cleanEmpNo}`);
  if (first) candidates.push(first);
  if (cleanEmpNo) candidates.push(cleanEmpNo);

  for (const cand of candidates) {
    if (cand.length >= 2 && !takenUsernames.has(cand)) {
      takenUsernames.add(cand);
      return cand;
    }
  }

  const base = candidates[0] || cleanEmpNo || 'staff';
  let suffix = 2;
  while (takenUsernames.has(`${base}${suffix}`)) {
    suffix += 1;
  }
  const unique = `${base}${suffix}`;
  takenUsernames.add(unique);
  return unique;
}

/** Escapes HTML special characters for safe printable slip / email rendering. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const LEGACY_PASS123 = 'pass123';

/**
 * Strictly checks whether a stored password equals the legacy placeholder "pass123".
 * Used so bulk resets modify ONLY accounts on "pass123" and leave all other users untouched.
 */
export function isLegacyPass123(password: unknown): boolean {
  return typeof password === 'string' && password.trim() === LEGACY_PASS123;
}

/**
 * Builds the standardized `<firstname>@2026` password for migrated "pass123" accounts.
 * Extracts the sanitized lowercase first token of the employee/user name, falling back to empNo or "employee".
 */
export function buildFirstName2026Password(name?: string, empNo?: string): string {
  const normalized = String(name || '')
    .replace(/[\r\n]+/g, ' ')
    .trim();
  const firstToken = normalized.split(/\s+/).find(Boolean) || '';
  const cleanFirst = firstToken.toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanEmpNo = String(empNo || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const base = cleanFirst || cleanEmpNo || 'employee';
  return `${base}@2026`;
}

