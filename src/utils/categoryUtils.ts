import { Employee } from '../types';

export type CanonicalEmployeeCategory = 'HO Staff' | 'Site Staff' | 'Site Workers';

export const DEFAULT_EMPLOYEE_CATEGORIES: string[] = [
  'HO Staff',
  'Site Staff',
  'Site Workers'
];

export function getEmployeeCategory(emp: Partial<Employee>): string {
  if (emp.category) {
    const c = emp.category.trim();
    if (c === 'HO Staff' || c === 'Site Staff' || c === 'Site Workers') return c;
    if (c === 'Management' || c === 'HO' || c === 'Head Office' || c.toLowerCase().includes('management') || c.toLowerCase().includes('head office')) {
      return 'HO Staff';
    }
    if (c === 'Staff' || c.toLowerCase().includes('staff')) {
      const dept = (emp.department || '').toLowerCase();
      const proj = (emp.project || '').toLowerCase();
      const role = (emp.role || '').toLowerCase();
      if (role === 'super admin' || role === 'hr admin' || dept.includes('hq') || dept.includes('head office') || proj.includes('hq')) {
        return 'HO Staff';
      }
      return 'Site Staff';
    }
    if (
      c === 'Workers' || 
      c === 'Worker' || 
      c === 'Temporary' || 
      c === 'Temporary Workers' || 
      c === 'Supply Worker' || 
      c.toLowerCase().includes('worker')
    ) {
      return 'Site Workers';
    }
  }
  
  const role = (emp.role || '').toLowerCase();
  const desig = (emp.designation || '').toLowerCase();
  const dept = (emp.department || '').toLowerCase();
  const proj = (emp.project || '').toLowerCase();
  const loc = (emp.workLocation || '').toLowerCase();
  
  // 1. HO Staff (Head Office / Management / HR / Finance / Admin / Procurement)
  if (
    role === 'super admin' || 
    role === 'hr admin' || 
    dept.includes('hq') || 
    dept.includes('head office') || 
    dept.includes('admin') || 
    dept.includes('finance') ||
    dept.includes('procurement') ||
    proj.includes('hq') || 
    loc.includes('head office') ||
    loc.includes('west bay') ||
    desig.includes('manager') || 
    desig.includes('executive') || 
    desig.includes('director') || 
    desig.includes('head') ||
    desig.includes('general manager')
  ) {
    return 'HO Staff';
  }

  // 2. Site Workers (Site Operatives, Labour, Craftsmen, Masons, Helpers, Drivers, Welders)
  if (
    desig.includes('helper') || 
    desig.includes('mason') || 
    desig.includes('steel fixer') || 
    desig.includes('welder') || 
    desig.includes('sprayer') || 
    desig.includes('machine operator') || 
    desig.includes('operator') || 
    desig.includes('driver') || 
    desig.includes('labor') || 
    desig.includes('labour') || 
    desig.includes('carpenter') || 
    desig.includes('painter') || 
    desig.includes('plumber') || 
    desig.includes('electrician') || 
    desig.includes('pin welder') ||
    desig.includes('scaffolder') ||
    desig.includes('temporary') ||
    desig.includes('supply') ||
    desig.includes('worker')
  ) {
    return 'Site Workers';
  }

  // 3. Site Staff (Site Engineers, Officers, Foremen, Supervisors, Technicians, QC, Surveyors)
  return 'Site Staff';
}

export const CATEGORY_STYLES: Record<string, { bg: string; text: string; border: string; pill: string; label: string }> = {
  'HO Staff': {
    bg: 'bg-purple-950/40 border-purple-800/40',
    text: 'text-purple-300',
    border: 'border-purple-500/30',
    pill: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    label: 'HO Staff'
  },
  'Site Staff': {
    bg: 'bg-sky-950/40 border-sky-800/40',
    text: 'text-sky-300',
    border: 'border-sky-500/30',
    pill: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    label: 'Site Staff'
  },
  'Site Workers': {
    bg: 'bg-amber-950/40 border-amber-800/40',
    text: 'text-amber-300',
    border: 'border-amber-500/30',
    pill: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    label: 'Site Workers'
  },
  // Aliases for backwards compatibility
  Management: {
    bg: 'bg-purple-950/40 border-purple-800/40',
    text: 'text-purple-300',
    border: 'border-purple-500/30',
    pill: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    label: 'HO Staff'
  },
  HO: {
    bg: 'bg-purple-950/40 border-purple-800/40',
    text: 'text-purple-300',
    border: 'border-purple-500/30',
    pill: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    label: 'HO Staff'
  },
  Staff: {
    bg: 'bg-sky-950/40 border-sky-800/40',
    text: 'text-sky-300',
    border: 'border-sky-500/30',
    pill: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    label: 'Site Staff'
  },
  Workers: {
    bg: 'bg-amber-950/40 border-amber-800/40',
    text: 'text-amber-300',
    border: 'border-amber-500/30',
    pill: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    label: 'Site Workers'
  },
  Worker: {
    bg: 'bg-amber-950/40 border-amber-800/40',
    text: 'text-amber-300',
    border: 'border-amber-500/30',
    pill: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    label: 'Site Workers'
  },
  'Temporary Workers': {
    bg: 'bg-amber-950/40 border-amber-800/40',
    text: 'text-amber-300',
    border: 'border-amber-500/30',
    pill: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    label: 'Site Workers'
  },
  Temporary: {
    bg: 'bg-amber-950/40 border-amber-800/40',
    text: 'text-amber-300',
    border: 'border-amber-500/30',
    pill: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    label: 'Site Workers'
  },
  'Supply Worker': {
    bg: 'bg-amber-950/40 border-amber-800/40',
    text: 'text-amber-300',
    border: 'border-amber-500/30',
    pill: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    label: 'Site Workers'
  }
};

export function getCategoryStyle(cat: string) {
  if (CATEGORY_STYLES[cat]) {
    return CATEGORY_STYLES[cat];
  }
  return {
    bg: 'bg-sky-950/40 border-sky-800/40',
    text: 'text-sky-300',
    border: 'border-sky-500/30',
    pill: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
    label: cat
  };
}

export type PayrollHead = 'HO Staff' | 'Site Staff' | 'Site Workers' | 'HO' | 'Staff' | 'Worker';

export const PAYROLL_HEAD_DETAILS: Record<string, { label: string; fullTitle: string; badgeBg: string; textColor: string; borderColor: string }> = {
  'HO Staff': {
    label: 'HO Staff',
    fullTitle: 'HO Staff (Head Office & Management)',
    badgeBg: 'bg-purple-500/20',
    textColor: 'text-purple-300',
    borderColor: 'border-purple-500/40'
  },
  'Site Staff': {
    label: 'Site Staff',
    fullTitle: 'Site Staff (Engineers, Foremen & Technical)',
    badgeBg: 'bg-sky-500/20',
    textColor: 'text-sky-300',
    borderColor: 'border-sky-500/40'
  },
  'Site Workers': {
    label: 'Site Workers',
    fullTitle: 'Site Workers (Site Operatives & Manpower)',
    badgeBg: 'bg-amber-500/20',
    textColor: 'text-amber-300',
    borderColor: 'border-amber-500/40'
  },
  // Aliases
  HO: {
    label: 'HO Staff',
    fullTitle: 'HO Staff (Head Office & Management)',
    badgeBg: 'bg-purple-500/20',
    textColor: 'text-purple-300',
    borderColor: 'border-purple-500/40'
  },
  Staff: {
    label: 'Site Staff',
    fullTitle: 'Site Staff (Engineers, Foremen & Technical)',
    badgeBg: 'bg-sky-500/20',
    textColor: 'text-sky-300',
    borderColor: 'border-sky-500/40'
  },
  Worker: {
    label: 'Site Workers',
    fullTitle: 'Site Workers (Site Operatives & Manpower)',
    badgeBg: 'bg-amber-500/20',
    textColor: 'text-amber-300',
    borderColor: 'border-amber-500/40'
  }
};

/**
 * Classifies an employee into one of the 3 primary Payroll Heads:
 * - 'HO Staff' (Head Office / Management / HQ Executives / Finance & HR)
 * - 'Site Staff' (Site Engineers, Foremen, Officers, Supervisors, QC, Surveyors)
 * - 'Site Workers' (Masons, Helpers, Steel Fixers, Pin Welders, Sprayers, Machine Operators, Drivers, etc.)
 */
export function getEmployeePayrollHead(emp: Partial<Employee>): 'HO Staff' | 'Site Staff' | 'Site Workers' {
  const cat = getEmployeeCategory(emp);
  if (cat === 'HO Staff') return 'HO Staff';
  if (cat === 'Site Staff') return 'Site Staff';
  return 'Site Workers';
}


