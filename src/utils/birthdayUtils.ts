import { Employee } from '../types';
import { getQatarTodayISO, isEmployeeRecordActive, parseISODateParts } from './qatarDateMoney';

/**
 * Checks whether an employee's Date of Birth matches today's month and day in Asia/Qatar (or targetDate).
 */
export function isBirthdayToday(dob?: string, targetDate?: Date): boolean {
  if (!dob || typeof dob !== 'string') return false;

  const trimmed = dob.trim();
  if (!trimmed) return false;

  const qatarTodayParts = targetDate
    ? { year: targetDate.getFullYear(), month: targetDate.getMonth() + 1, day: targetDate.getDate() }
    : parseISODateParts(getQatarTodayISO())!;
  const currentMonth = qatarTodayParts.month;
  const currentDay = qatarTodayParts.day;

  // Handle standard YYYY-MM-DD format (e.g., "1995-11-07" or "1988-01-26")
  if (trimmed.includes('-')) {
    const parts = trimmed.split('-');
    if (parts.length >= 3) {
      const month = parseInt(parts[1], 10);
      const day = parseInt(parts[2], 10);
      if (!isNaN(month) && !isNaN(day)) {
        return month === currentMonth && day === currentDay;
      }
    }
  }

  // Handle DD/MM/YYYY or MM/DD/YYYY format
  if (trimmed.includes('/')) {
    const parts = trimmed.split('/');
    if (parts.length >= 3) {
      const p0 = parseInt(parts[0], 10);
      const p1 = parseInt(parts[1], 10);
      if ((p1 === currentMonth && p0 === currentDay) || (p0 === currentMonth && p1 === currentDay)) {
        return true;
      }
    }
  }

  // Fallback to JS Date parsing
  try {
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return parsed.getMonth() + 1 === currentMonth && parsed.getDate() === currentDay;
    }
  } catch (_) {
    // Ignore invalid date strings
  }

  return false;
}

/**
 * Returns all active employees celebrating their birthday today.
 */
export function getBirthdayEmployeesToday(employees: Employee[], targetDate?: Date): Employee[] {
  if (!Array.isArray(employees)) return [];
  return employees.filter(emp => {
    if (!emp || !emp.dob) return false;
    if (!isEmployeeRecordActive(emp)) return false;
    return isBirthdayToday(emp.dob, targetDate);
  });
}

/**
 * Web Audio API synthesized festive birthday chime.
 * Gracefully silent if user has audio disabled or autoplay restricted.
 */
export function playBirthdayCelebrationChime(): void {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    // Festive arpeggio notes in Hz: C5, E5, G5, B5, C6 (Bright cheerful fanfare)
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.50, 1318.51];
    const startTime = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, startTime + idx * 0.12);

      // Smooth attack and pleasant chime decay
      gain.gain.setValueAtTime(0.001, startTime + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.18, startTime + idx * 0.12 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, startTime + idx * 0.12 + 0.45);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(startTime + idx * 0.12);
      osc.stop(startTime + idx * 0.12 + 0.5);
    });
  } catch (_) {
    // Audio optional; never throw on restricted permissions
  }
}
