import { PettyCashMonthlyStatement } from '../types';

/**
 * Generic Heads of Account (HOA) presets and helpers for petty cash vouchers.
 * No legacy company statements or transactions are bundled.
 */
export const HOA_PRESETS: string[] = [
  'Fuel & Transport',
  'Site Consumables',
  'Office Supplies',
  'Staff Welfare',
  'Employee Advance',
  'Salary Advance',
  'Visa & Immigration',
  'QID / Medical',
  'Vehicle Maintenance',
  'Equipment Rental',
  'Communications',
  'Utilities',
  'Accommodation',
  'Food Allowance',
  'Air Ticket',
  'Miscellaneous'
];

export const EMPLOYEE_EXPENSE_HOAS: string[] = [
  'Employee Advance',
  'Salary Advance',
  'Visa & Immigration',
  'QID / Medical',
  'Food Allowance',
  'Air Ticket',
  'Staff Welfare'
];

export function isEmployeeRelatedHoa(hoa?: string | null): boolean {
  const normalized = String(hoa || '').trim().toLowerCase();
  if (!normalized) return false;
  return (
    EMPLOYEE_EXPENSE_HOAS.some(item => item.toLowerCase() === normalized) ||
    normalized.includes('employee') ||
    normalized.includes('salary') ||
    normalized.includes('advance') ||
    normalized.includes('loan') ||
    normalized.includes('qid') ||
    normalized.includes('visa') ||
    normalized.includes('medical') ||
    normalized.includes('ticket')
  );
}

export function extractQidFromText(text?: string | null): string | null {
  const raw = String(text || '');
  const match = raw.match(/\b([23]\d{10})\b/);
  return match ? match[1] : null;
}

/**
 * Initial petty cash seed statements intentionally emptied for clean Anupom Trading & Contracting Company setup.
 */
export const INITIAL_PETTY_CASH_STATEMENTS: PettyCashMonthlyStatement[] = [];
