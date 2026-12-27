/**
 * Shared Qatar Timezone (Asia/Qatar, UTC+03:00), Calendar Math, Currency (QAR),
 * Identity/IBAN Validation, and Sanitization Utilities.
 */

export const QATAR_TIMEZONE = 'Asia/Qatar';

export interface ISODateParts {
  year: number;
  month: number; // 1..12
  day: number;   // 1..31
}

/**
 * Returns today's calendar date in Asia/Qatar (UTC+3) formatted as YYYY-MM-DD.
 */
export function getQatarTodayISO(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: QATAR_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const d = parts.find(p => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below if Intl timeZone is unavailable in a restricted runtime
  }
  const qatarMs = now.getTime() + 3 * 60 * 60 * 1000;
  const q = new Date(qatarMs);
  return `${q.getUTCFullYear()}-${String(q.getUTCMonth() + 1).padStart(2, '0')}-${String(q.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Returns Asia/Qatar date & clock parts formatted for filenames and audit logs.
 */
export function getQatarDateTimeParts(now: Date = new Date()): {
  yyyy: string;
  mm: string;
  dd: string;
  hh: string;
  mi: string;
  isoDate: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: QATAR_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const yyyy = parts.find(p => p.type === 'year')?.value || '2026';
    const mm = parts.find(p => p.type === 'month')?.value || '01';
    const dd = parts.find(p => p.type === 'day')?.value || '01';
    const rawHour = parts.find(p => p.type === 'hour')?.value || '00';
    const hh = rawHour === '24' ? '00' : rawHour;
    const mi = parts.find(p => p.type === 'minute')?.value || '00';
    return { yyyy, mm, dd, hh, mi, isoDate: `${yyyy}-${mm}-${dd}` };
  } catch {
    const q = new Date(now.getTime() + 3 * 60 * 60 * 1000);
    const yyyy = String(q.getUTCFullYear());
    const mm = String(q.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(q.getUTCDate()).padStart(2, '0');
    const hh = String(q.getUTCHours()).padStart(2, '0');
    const mi = String(q.getUTCMinutes()).padStart(2, '0');
    return { yyyy, mm, dd, hh, mi, isoDate: `${yyyy}-${mm}-${dd}` };
  }
}

export function getQatarYearMonth(now: Date = new Date()): string {
  return getQatarTodayISO(now).slice(0, 7);
}

export function daysInCalendarMonth(year: number, month1Based: number): number {
  if (!Number.isFinite(year) || !Number.isFinite(month1Based) || month1Based < 1 || month1Based > 12) {
    return 30;
  }
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function parseISODateParts(value?: string | null): ISODateParts | null {
  if (!value) return null;
  const trimmed = String(value).trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return null;
  const maxDay = daysInCalendarMonth(year, month);
  if (day > maxDay) return null;
  return { year, month, day };
}

export function formatISODateParts(year: number, month1Based: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month1Based).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function toUTCSerialDay(dateStr: string): number | null {
  const p = parseISODateParts(dateStr);
  if (!p) return null;
  return Math.floor(Date.UTC(p.year, p.month - 1, p.day) / 86400000);
}

/**
 * Signed integer calendar days from `fromDateStr` to `toDateStr` (positive when `toDateStr` > `fromDateStr`).
 */
export function diffDaysISO(fromDateStr?: string | null, toDateStr?: string | null): number | null {
  const fromSerial = fromDateStr ? toUTCSerialDay(fromDateStr) : null;
  const toSerial = toDateStr ? toUTCSerialDay(toDateStr) : null;
  if (fromSerial === null || toSerial === null) return null;
  return toSerial - fromSerial;
}

export function addDaysISO(dateStr: string, days: number): string {
  const serial = toUTCSerialDay(dateStr);
  if (serial === null) return dateStr;
  const dt = new Date((serial + Math.trunc(days)) * 86400000);
  return formatISODateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addMonthsISO(dateStr: string, months: number): string {
  const p = parseISODateParts(dateStr);
  if (!p) return dateStr;
  const totalMonths = (p.year * 12 + (p.month - 1)) + Math.trunc(months);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  const targetDay = Math.min(p.day, daysInCalendarMonth(targetYear, targetMonth));
  return formatISODateParts(targetYear, targetMonth, targetDay);
}

/**
 * Pure calendar YYYY-MM-DD enumeration without local-timezone drift.
 */
export function enumerateISODates(startStr: string, endStr: string): string[] {
  const startSerial = toUTCSerialDay(startStr);
  const endSerial = toUTCSerialDay(endStr);
  if (startSerial === null || endSerial === null || startSerial > endSerial) return [];
  const result: string[] = [];
  for (let s = startSerial; s <= endSerial; s++) {
    const dt = new Date(s * 86400000);
    result.push(formatISODateParts(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()));
  }
  return result;
}

export function getMonthBoundsISO(year: number, month1Based: number): {
  monthStartStr: string;
  monthEndStr: string;
  totalCalendarDays: number;
} {
  const totalCalendarDays = daysInCalendarMonth(year, month1Based);
  return {
    monthStartStr: formatISODateParts(year, month1Based, 1),
    monthEndStr: formatISODateParts(year, month1Based, totalCalendarDays),
    totalCalendarDays,
  };
}

/**
 * Exact 2-decimal rounding in QAR (avoids floating-point `.005` under-rounding drift).
 */
export function roundQAR(amount: number): number {
  const n = Number(amount);
  if (!Number.isFinite(n)) return 0;
  const scaled = Math.round((Math.abs(n) + 1e-9) * 100) / 100;
  return n < 0 ? -scaled : scaled;
}

export function formatQAR(amount: number, decimals: number = 2): string {
  const n = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  const rounded = decimals === 2 ? roundQAR(n) : Number(n.toFixed(decimals));
  return `QAR ${rounded.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function isValidQatarQID(qid?: string | null): boolean {
  if (!qid) return false;
  return /^\d{11}$/.test(String(qid).trim());
}

/**
 * Qatar QID layout: C YY NNN SSSSS C -> digits 4..6 (0-based indices 3..5) encode ISO 3166-1 numeric nationality.
 * Code '634' = State of Qatar (first digit 2/3 encodes birth century 1900s/2000s, NOT nationality).
 */
export function isQatariNationalityQID(qid?: string | null): boolean {
  if (!isValidQatarQID(qid)) return false;
  return String(qid).trim().slice(3, 6) === '634';
}

/**
 * Validates Qatar IBAN structure (29 chars: QA + 2 check digits + 4-letter bank + 21 alphanumeric BBAN)
 * AND enforces ISO 7064 Mod-97-10 checksum == 1.
 */
export function isValidQatarIBAN(iban?: string | null): boolean {
  if (!iban) return false;
  const cleaned = String(iban).replace(/\s+/g, '').toUpperCase();
  if (!/^QA\d{2}[A-Z]{4}[A-Z0-9]{21}$/.test(cleaned)) return false;

  const rearranged = cleaned.slice(4) + cleaned.slice(0, 4);
  let remainder = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const code = rearranged.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10 + (code - 48)) % 97;
    } else if (code >= 65 && code <= 90) {
      const val = code - 55; // A=10 .. Z=35
      remainder = (remainder * 100 + val) % 97;
    } else {
      return false;
    }
  }
  return remainder === 1;
}

/**
 * Neutralizes CSV spreadsheet formula injection (=, +, -, @, tab, CR) and quotes safely if requested.
 */
export function sanitizeCsvCell(value: unknown, alwaysQuote: boolean = false): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (alwaysQuote || /[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function escapeHtml(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isEmployeeRecordActive(emp?: { status?: string | null; is_active?: boolean | null } | null): boolean {
  if (!emp) return false;
  if (emp.is_active === false) return false;
  const s = (emp.status || 'Active').toLowerCase().trim();
  return !['inactive', 'terminated', 'resigned', 'separated', 'left'].includes(s);
}
