import React, { lazy } from 'react';

type ModuleImporter<T extends React.ComponentType<any>> = () => Promise<{ default: T }>;

const prefetchedKeys = new Set<string>();

const CHUNK_RELOAD_GUARD_KEY = 'anupom_chunk_reload_at';
const CHUNK_RELOAD_COUNT_KEY = 'anupom_chunk_reload_count';

export function isDynamicImportError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  return (
    msg.includes('dynamically imported module') ||
    msg.includes('failed to fetch') ||
    msg.includes('loading chunk') ||
    msg.includes('importing a module script failed')
  );
}

export function attemptGuardedChunkReload(): boolean {
  if (typeof window === 'undefined' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return false;
  }
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) || '0');
    const now = Date.now();
    let count = Number(sessionStorage.getItem(CHUNK_RELOAD_COUNT_KEY) || '0');
    if (now - last > 10 * 60 * 1000) {
      count = 0;
    }
    // Never trigger more than 2 automatic reloads per 10-minute window to avoid refresh storms
    if (count < 2 && now - last > 15000) {
      sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, String(now));
      sessionStorage.setItem(CHUNK_RELOAD_COUNT_KEY, String(count + 1));
      window.location.reload();
      return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

/**
 * Wraps dynamic imports with retry and guarded reload recovery so transient
 * Vite dev transforms or newly deployed chunk hashes never crash the UI.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  key: string,
  importer: ModuleImporter<T>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstErr) {
      await new Promise((r) => setTimeout(r, 350));
      try {
        return await importer();
      } catch (secondErr) {
        console.warn(`[ModuleLoader] Failed loading "${key}":`, secondErr);
        if (isDynamicImportError(secondErr) || isDynamicImportError(firstErr)) {
          attemptGuardedChunkReload();
        }
        throw firstErr;
      }
    }
  });
}

const loaders = {
  employees: () => import('../components/EmployeeDirectoryView').then(m => ({ default: m.EmployeeDirectoryView })),
  documents: () => import('../components/DocumentVaultView').then(m => ({ default: m.DocumentVaultView })),
  leaves: () => import('../components/LeaveManagementView').then(m => ({ default: m.LeaveManagementView })),
  payroll: () => import('../components/PayrollView').then(m => ({ default: m.PayrollView })),
  'payroll-dashboard': () => import('../components/PayrollDashboardView').then(m => ({ default: m.PayrollDashboardView })),
  'full-final-settlement': () => import('../components/FullAndFinalSettlementView').then(m => ({ default: m.FullAndFinalSettlementView })),
  eosb: () => import('../components/EOSBLiabilityView').then(m => ({ default: m.EOSBLiabilityView })),
  compliance: () => import('../components/ExecutiveComplianceView').then(m => ({ default: m.ExecutiveComplianceView })),
  settings: () => import('../components/CompanySettingsView').then(m => ({ default: m.CompanySettingsView })),
  procurement: () => import('../components/ProcurementView').then(m => ({ default: m.ProcurementView })),
  inventory: () => import('../components/AssetManagementView').then(m => ({ default: m.AssetManagementView })),
  vehicles: () => import('../components/VehiclesAndAssetsView').then(m => ({ default: m.VehiclesAndAssetsView })),
  reports: () => import('../components/ReportsView').then(m => ({ default: m.ReportsView })),
  'ctc-report': () => import('../components/CTCReportView').then(m => ({ default: m.CTCReportView })),
  attendance: () => import('../components/AttendanceView').then(m => ({ default: m.AttendanceView })),
  letters: () => import('../components/AdminLettersView').then(m => ({ default: m.AdminLettersView })),
  datacenter: () => import('../components/BackendDataCenterView').then(m => ({ default: m.BackendDataCenterView })),
  recruitment: () => import('../components/RecruitmentIndeedView').then(m => ({ default: m.RecruitmentIndeedView })),
  kpi: () => import('../components/KpiKraPerformanceView').then(m => ({ default: m.KpiKraPerformanceView })),
  finance: () => import('../components/FinanceView').then(m => ({ default: m.FinanceView })),
  accounting: () => import('../components/accounting/AccountingShellView').then(m => ({ default: m.AccountingShellView })),
  separation: () => import('../components/SeparationView').then(m => ({ default: m.SeparationView })),
  'role-settings': () => import('../components/RoleSettingsView').then(m => ({ default: m.RoleSettingsView })),
  'employee-portal': () => import('../components/EmployeePortalView').then(m => ({ default: m.EmployeePortalView })),
  'print-summary': () => import('../components/PrintSummaryReportModal').then(m => ({ default: m.PrintSummaryReportModal })),
  'birthday-modal': () => import('../components/BirthdayCelebrationModal').then(m => ({ default: m.BirthdayCelebrationModal })),
  'manpower-planning': () => import('../components/ManpowerPlanningView').then(m => ({ default: m.ManpowerPlanningView })),
  clients: () => import('../components/clients/ClientRegisterView').then(m => ({ default: m.ClientRegisterView })),
  timesheets: () => import('../components/timesheets/TimesheetsView').then(m => ({ default: m.TimesheetsView })),
  'monthly-invoices': () => import('../components/invoices/MonthlyInvoiceView').then(m => ({ default: m.MonthlyInvoiceView })),
  'project-costs': () => import('../components/projects/ProjectCostRegisterView').then(m => ({ default: m.ProjectCostRegisterView })),
  'project-pnl': () => import('../components/projects/ProjectPnlView').then(m => ({ default: m.ProjectPnlView })),
  'project-reports': () => import('../components/projects/ProjectReportsView').then(m => ({ default: m.ProjectReportsView })),
  'legal-recovery': () => import('../components/legal/LegalRecoveryView').then(m => ({ default: m.LegalRecoveryView })),
  'management-dashboard': () => import('../components/management/ManagementDashboardView').then(m => ({ default: m.ManagementDashboardView })),
};

export const LazyModules = {
  EmployeeDirectoryView: lazyWithRetry('employees', loaders.employees),
  DocumentVaultView: lazyWithRetry('documents', loaders.documents),
  LeaveManagementView: lazyWithRetry('leaves', loaders.leaves),
  PayrollView: lazyWithRetry('payroll', loaders.payroll),
  PayrollDashboardView: lazyWithRetry('payroll-dashboard', loaders['payroll-dashboard']),
  FullAndFinalSettlementView: lazyWithRetry('full-final-settlement', loaders['full-final-settlement']),
  EOSBLiabilityView: lazyWithRetry('eosb', loaders.eosb),
  ExecutiveComplianceView: lazyWithRetry('compliance', loaders.compliance),
  CompanySettingsView: lazyWithRetry('settings', loaders.settings),
  ProcurementView: lazyWithRetry('procurement', loaders.procurement),
  AssetManagementView: lazyWithRetry('inventory', loaders.inventory),
  VehiclesAndAssetsView: lazyWithRetry('vehicles', loaders.vehicles),
  ReportsView: lazyWithRetry('reports', loaders.reports),
  CTCReportView: lazyWithRetry('ctc-report', loaders['ctc-report']),
  AttendanceView: lazyWithRetry('attendance', loaders.attendance),
  AdminLettersView: lazyWithRetry('letters', loaders.letters),
  BackendDataCenterView: lazyWithRetry('datacenter', loaders.datacenter),
  RecruitmentIndeedView: lazyWithRetry('recruitment', loaders.recruitment),
  KpiKraPerformanceView: lazyWithRetry('kpi', loaders.kpi),
  FinanceView: lazyWithRetry('finance', loaders.finance),
  AccountingShellView: lazyWithRetry('accounting', loaders.accounting),
  SeparationView: lazyWithRetry('separation', loaders.separation),
  RoleSettingsView: lazyWithRetry('role-settings', loaders['role-settings']),
  EmployeePortalView: lazyWithRetry('employee-portal', loaders['employee-portal']),
  PrintSummaryReportModal: lazyWithRetry('print-summary', loaders['print-summary']),
  BirthdayCelebrationModal: lazyWithRetry('birthday-modal', loaders['birthday-modal']),
  ManpowerPlanningView: lazyWithRetry('manpower-planning', loaders['manpower-planning']),
  ClientRegisterView: lazyWithRetry('clients', loaders.clients),
  TimesheetsView: lazyWithRetry('timesheets', loaders.timesheets),
  MonthlyInvoiceView: lazyWithRetry('monthly-invoices', loaders['monthly-invoices']),
  ProjectCostRegisterView: lazyWithRetry('project-costs', loaders['project-costs']),
  ProjectPnlView: lazyWithRetry('project-pnl', loaders['project-pnl']),
  ProjectReportsView: lazyWithRetry('project-reports', loaders['project-reports']),
  LegalRecoveryView: lazyWithRetry('legal-recovery', loaders['legal-recovery']),
  ManagementDashboardView: lazyWithRetry('management-dashboard', loaders['management-dashboard']),
};

function resolveLoaderKey(tabId: string): keyof typeof loaders | null {
  if (tabId === 'dashboard') return null;
  if (tabId.startsWith('self-')) return 'employee-portal';
  if (tabId === 'finance-petty-cash' || tabId === 'petty-cash' || tabId === 'finance-visa' || tabId === 'visa-renewal' || tabId === 'visa-requests' || tabId === 'finance-closures' || tabId === 'finance-analytics') {
    return 'finance';
  }
  if (tabId === 'accounting' || tabId.startsWith('acc-')) {
    return 'accounting';
  }
  if (tabId === 'reports' || tabId === 'mis-report' || tabId === 'custom-reports' || tabId === 'module-reports' || tabId === 'hrmis-executive') {
    return 'reports';
  }
  if (tabId === 'assets' || tabId === 'assets-dashboard' || tabId === 'inventory-vehicles' || tabId === 'asset-protocol' || tabId === 'asset-reports') return 'inventory';
  if (tabId === 'procurement-pr' || tabId === 'procurement-vendors') return 'procurement';
  if (tabId === 'dcf' || tabId === 'resignation' || tabId === 'termination') return 'separation';
  if (tabId === 'appraisal-requests') return 'kpi';
  if (tabId === 'smtp-settings' || tabId === 'external-users') return 'settings';
  if (tabId in loaders) return tabId as keyof typeof loaders;
  return null;
}

export function prefetchModuleForTab(tabId: string): void {
  const key = resolveLoaderKey(tabId);
  if (!key || prefetchedKeys.has(key)) return;
  prefetchedKeys.add(key);
  loaders[key]().catch(() => {
    prefetchedKeys.delete(key);
  });
}

let backgroundPrefetchStarted = false;

export function prefetchCoreModules(isEmployeePortal = false): () => void {
  if (backgroundPrefetchStarted) return () => {};
  backgroundPrefetchStarted = true;

  const queue: (keyof typeof loaders)[] = isEmployeePortal
    ? ['employee-portal']
    : [
        'employees',
        'clients',
        'manpower-planning',
        'recruitment',
        'leaves',
        'attendance',
        'timesheets',
        'monthly-invoices',
        'management-dashboard',
        'project-costs',
        'project-pnl',
        'project-reports',
        'legal-recovery',
        'payroll-dashboard',
        'payroll',
        'finance',
        'accounting',
        'separation',
        'kpi',
        'documents',
        'vehicles',
        'inventory',
        'procurement',
        'reports',
        'ctc-report',
        'full-final-settlement',
        'eosb',
        'settings',
        'role-settings',
        'compliance',
        'letters',
        'datacenter',
      ];

  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let idx = 0;

  const step = () => {
    if (cancelled || idx >= queue.length) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      timer = setTimeout(step, 2000);
      return;
    }
    // Prefetch 2 modules per idle slice so the main thread and module loader stay completely smooth
    const batch = queue.slice(idx, idx + 2);
    idx += 2;
    batch.forEach(k => prefetchModuleForTab(k));
    if (idx < queue.length) {
      timer = setTimeout(step, 600);
    }
  };

  timer = setTimeout(step, 1400);
  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
    backgroundPrefetchStarted = false;
  };
}
