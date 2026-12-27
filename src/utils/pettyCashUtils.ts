import { PettyCashMonthlyStatement, PettyCashTransaction, Employee, CompanyDepartment, ApprovalWorkflowConfig } from '../types';
import { canUserApproveWorkflowStage, hasAssignedStageApprover, isGenuineSuperAdminUser } from './workflowApproverUtils';

export const MONTH_NAMES = [
  '',
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * Checks if a department string represents Human Resources
 */
export const isHrDepartment = (dept?: string | null): boolean => {
  if (!dept || typeof dept !== 'string') return false;
  const clean = dept.trim().toLowerCase();
  if (!clean) return false;
  return (
    clean === 'human resources' ||
    clean === 'hr' ||
    clean === 'hr & admin' ||
    clean === 'hr & general admin' ||
    clean === 'hr department' ||
    clean.startsWith('hr ') ||
    clean.startsWith('human resource')
  );
};

/**
 * Checks if a department string represents Engineering
 */
export const isEngineeringDepartment = (dept?: string | null): boolean => {
  if (!dept || typeof dept !== 'string') return false;
  const clean = dept.trim().toLowerCase();
  if (!clean) return false;
  return (
    clean === 'engineering' ||
    clean === 'eng' ||
    clean === 'engineering department' ||
    clean === 'engineering dept'
  );
};

/**
 * Normalizes department name and maps HR & Engineering variants to canonical names
 */
export const normalizeDepartment = (dept?: string, defaultDept: string = 'Human Resources'): string => {
  if (!dept || !dept.trim()) return defaultDept;
  const clean = dept.trim();
  if (isHrDepartment(clean)) {
    return 'Human Resources';
  }
  if (isEngineeringDepartment(clean)) {
    return 'Engineering';
  }
  // Convert all-uppercase department strings (e.g. "OPERATIONS") to Title Case
  if (clean.length > 3 && clean === clean.toUpperCase() && /[A-Z]/.test(clean)) {
    return clean
      .toLowerCase()
      .replace(/\b\w/g, c => c.toUpperCase());
  }
  return clean;
};

/**
 * Case-insensitive normalized department comparison
 */
export const isSameDepartment = (deptA?: string | null, deptB?: string | null): boolean => {
  const normA = normalizeDepartment(deptA || '', '').trim().toLowerCase();
  const normB = normalizeDepartment(deptB || '', '').trim().toLowerCase();
  if (!normA || !normB) return false;
  return normA === normB;
};

/**
 * Normalizes department id
 */
export const normalizeDepartmentId = (deptId?: string, deptName?: string): string => {
  if (deptId && deptId.trim()) return deptId.trim();
  const normName = normalizeDepartment(deptName, 'General');
  if (normName === 'Human Resources') return 'dept-hr';
  return `dept-${normName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
};

/**
 * Dynamic Balance Roll-over & Cascading Recalculation Engine
 * 
 * 1. Groups monthly statements by Department so each department has its own distinct ledger.
 * 2. Sorts each department's statements chronologically (year * 12 + month ascending).
 * 3. For Month T = 0: calculates running balances and closing balance.
 * 4. For Month T + 1 .. N: dynamically sets Opening Balance to Month T's Closing Balance,
 *    updates the Opening transaction row, re-tallies receipts and payments, and re-computes
 *    running balances and closing balance in real-time cascading sequence.
 */
export const roundMoney = (val: number): number => {
  if (isNaN(val)) return 0;
  const rounded2 = Math.round(val * 100) / 100;
  if (Math.abs(val - rounded2) < 0.00001) {
    return Number(val.toFixed(2));
  }
  return Number(val.toFixed(4));
};

const stmtSignature = (s: PettyCashMonthlyStatement): string => {
  const { modifiedAt, ...rest } = s as any;
  delete (rest as any).updatedAt;
  return JSON.stringify(rest);
};

/**
 * Stamps `modifiedAt` on every statement whose content differs from the previous
 * state, so the newest edit wins when devices sync.
 */
export function stampChangedStatements(
  prev: PettyCashMonthlyStatement[],
  next: PettyCashMonthlyStatement[]
): PettyCashMonthlyStatement[] {
  const prevSig = new Map<string, string>();
  (prev || []).forEach(s => { if (s && s.id) prevSig.set(s.id, stmtSignature(s)); });
  const now = Date.now();
  return next.map(s => {
    const before = prevSig.get(s.id);
    if (before !== undefined && before === stmtSignature(s)) return s;
    return { ...s, modifiedAt: now };
  });
}

/**
 * Validates, normalizes, and strictly deduplicates petty cash statements per (department, year, month).
 * Strips deleted/probe/invalid records (such as `_health_probe_*` diagnostics) that lack valid month/year.
 */
export function sanitizePettyCashStatements(
  statements: PettyCashMonthlyStatement[]
): PettyCashMonthlyStatement[] {
  if (!Array.isArray(statements) || statements.length === 0) return [];

  const dedupMap = new Map<string, PettyCashMonthlyStatement>();

  const parseMonthYear = (st: PettyCashMonthlyStatement): { month: number; year: number } | null => {
    let year = Number(st.year);
    let month = Number(st.month);
    if (Number.isInteger(year) && year >= 2000 && year <= 2100 && Number.isInteger(month) && month >= 1 && month <= 12) {
      return { month, year };
    }
    const rawIdStr = String(st.id || '').trim();
    const idMatch = rawIdStr.match(/(?:^|[-_])(\d{4})[-_](\d{1,2})(?:[-_]|$)/);
    if (idMatch) {
      year = parseInt(idMatch[1], 10);
      month = parseInt(idMatch[2], 10);
      if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
        return { month, year };
      }
    }
    if (typeof st.periodLabel === 'string' && st.periodLabel.trim()) {
      const lbl = st.periodLabel.trim();
      const lblMatch = lbl.match(/^([A-Za-z]+)[,\s]+(\d{4})$/);
      if (lblMatch) {
        const mToken = lblMatch[1].toLowerCase();
        const mIdx = MONTH_NAMES.findIndex(
          m => m && (m.toLowerCase() === mToken || m.slice(0, 3).toLowerCase() === mToken.slice(0, 3))
        );
        const yVal = parseInt(lblMatch[2], 10);
        if (mIdx >= 1 && mIdx <= 12 && yVal >= 2000 && yVal <= 2100) {
          return { month: mIdx, year: yVal };
        }
      }
      const numLblMatch = lbl.match(/^(\d{1,2})[\/\-](\d{4})$/) || lbl.match(/^(\d{4})[\/\-](\d{1,2})$/);
      if (numLblMatch) {
        const first = parseInt(numLblMatch[1], 10);
        const second = parseInt(numLblMatch[2], 10);
        const parsedY = first > 1900 ? first : second;
        const parsedM = first > 1900 ? second : first;
        if (parsedY >= 2000 && parsedY <= 2100 && parsedM >= 1 && parsedM <= 12) {
          return { month: parsedM, year: parsedY };
        }
      }
    }
    if (Array.isArray(st.transactions) && st.transactions.length > 0) {
      for (const tx of st.transactions) {
        const dStr = String(tx?.date || '').trim();
        const dmy = dStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (dmy) {
          const txM = parseInt(dmy[2], 10);
          const txY = parseInt(dmy[3], 10);
          if (txY >= 2000 && txY <= 2100 && txM >= 1 && txM <= 12) return { month: txM, year: txY };
        }
        const ymd = dStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (ymd) {
          const txY = parseInt(ymd[1], 10);
          const txM = parseInt(ymd[2], 10);
          if (txY >= 2000 && txY <= 2100 && txM >= 1 && txM <= 12) return { month: txM, year: txY };
        }
      }
    }
    return null;
  };

  const nonOpeningCount = (st: PettyCashMonthlyStatement): number =>
    (Array.isArray(st.transactions) ? st.transactions : []).filter(
      t => t && t.hoa !== 'Opening' && !/opening balance/i.test(t.particulars || '')
    ).length;

  const statusRank = (status?: string): number => {
    if (status === 'Closed' || status === 'Approved') return 4;
    if (status === 'Pending Finance Approval') return 3;
    if (status === 'Pending GM Approval') return 2;
    return 1;
  };

  statements.forEach(st => {
    if (!st || typeof st !== 'object') return;
    if ((st as any)._deleted === true || (st as any).probe === true) return;
    const rawId = String(st.id || '').trim();
    if (!rawId || rawId.startsWith('_health_probe_') || rawId.startsWith('__')) return;

    const my = parseMonthYear(st);
    if (!my) return;

    const dept = normalizeDepartment(st.department, 'Human Resources');
    const deptId = normalizeDepartmentId(st.departmentId, dept);
    const mm = String(my.month).padStart(2, '0');
    const canonicalId = dept === 'Human Resources' ? `${my.year}-${mm}` : `${my.year}-${mm}-${deptId}`;
    const rawLabel = typeof st.periodLabel === 'string' ? st.periodLabel.trim() : '';
    const periodLabel = rawLabel && !/undefined|null|nan/i.test(rawLabel)
      ? rawLabel
      : `${MONTH_NAMES[my.month]} ${my.year}`;

    const normalized: PettyCashMonthlyStatement = {
      ...st,
      id: rawId,
      month: my.month,
      year: my.year,
      periodLabel,
      department: dept,
      departmentId: deptId,
      transactions: Array.isArray(st.transactions) ? st.transactions : []
    };

    const dedupKey = `${dept}::${my.year}-${mm}`;
    const existing = dedupMap.get(dedupKey);
    if (!existing) {
      dedupMap.set(dedupKey, normalized);
      return;
    }

    const eMod = Number(existing.modifiedAt) || 0;
    const nMod = Number(normalized.modifiedAt) || 0;
    let pickNormalized = false;

    if (eMod !== nMod && (eMod > 0 || nMod > 0)) {
      pickNormalized = nMod > eMod;
    } else {
      const eTx = nonOpeningCount(existing);
      const nTx = nonOpeningCount(normalized);
      if (eTx !== nTx) {
        pickNormalized = nTx > eTx;
      } else if ((normalized.id === canonicalId) !== (existing.id === canonicalId)) {
        pickNormalized = normalized.id === canonicalId;
      } else {
        pickNormalized = statusRank(normalized.status) > statusRank(existing.status);
      }
    }

    const winner = pickNormalized ? normalized : existing;
    const loser = pickNormalized ? existing : normalized;

    // Only pull in missing transactions from duplicate if winner has no explicit modifiedAt
    // (preserves deletions when modifiedAt is tracked) or winner has zero non-opening entries
    let finalTransactions = [...(winner.transactions || [])];
    if ((!Number(winner.modifiedAt) || nonOpeningCount(winner) === 0) && nonOpeningCount(loser) > 0) {
      const existingTxIds = new Set(finalTransactions.map(t => t?.id).filter(Boolean));
      (loser.transactions || []).forEach(t => {
        if (!t || !t.id || existingTxIds.has(t.id)) return;
        if (t.hoa === 'Opening' || /opening balance/i.test(t.particulars || '')) return;
        existingTxIds.add(t.id);
        finalTransactions.push({ ...t, statementId: winner.id });
      });
    }

    dedupMap.set(dedupKey, {
      ...winner,
      transactions: finalTransactions
    });
  });

  return Array.from(dedupMap.values());
}

/**
 * Merges local and remote statements.
 * - Both stamped (modifiedAt): the most recently edited statement wins as a whole,
 *   so edits AND deletions made on another device propagate.
 * - Only one side stamped: the stamped (edited after this fix) side wins.
 * - Neither stamped (legacy data): union of transactions, local preferred.
 */
export function mergePettyCashStatements(
  localStatements: PettyCashMonthlyStatement[],
  remoteStatements: PettyCashMonthlyStatement[]
): PettyCashMonthlyStatement[] {
  const cleanLocal = sanitizePettyCashStatements(localStatements);
  const cleanRemote = sanitizePettyCashStatements(remoteStatements);

  if (cleanLocal.length === 0) {
    return cleanRemote;
  }
  if (cleanRemote.length === 0) {
    return cleanLocal;
  }

  const statementMap = new Map<string, PettyCashMonthlyStatement>();
  cleanRemote.forEach(s => {
    if (s && s.id) statementMap.set(s.id, { ...s, transactions: [...(s.transactions || [])] });
  });

  cleanLocal.forEach(localStmt => {
    if (!localStmt || !localStmt.id) return;
    const remoteStmt = statementMap.get(localStmt.id);
    if (!remoteStmt) {
      statementMap.set(localStmt.id, localStmt);
      return;
    }
    const lTs = Number(localStmt.modifiedAt) || 0;
    const rTs = Number(remoteStmt.modifiedAt) || 0;
    if (lTs || rTs) {
      statementMap.set(localStmt.id, lTs > rTs ? localStmt : remoteStmt);
      return;
    }
    const txMap = new Map<string, PettyCashTransaction>();
    (remoteStmt.transactions || []).forEach(t => { if (t && t.id) txMap.set(t.id, t); });
    (localStmt.transactions || []).forEach(t => { if (t && t.id) txMap.set(t.id, t); });
    statementMap.set(localStmt.id, {
      ...remoteStmt,
      ...localStmt,
      transactions: Array.from(txMap.values())
    });
  });

  return sanitizePettyCashStatements(Array.from(statementMap.values()));
}

/**
 * Dynamic Balance Roll-over & Cascading Recalculation Engine
 * 
 * 1. Groups monthly statements by Department so each department has its own distinct ledger.
 * 2. Sorts each department's statements chronologically (year * 12 + month ascending).
 * 3. For Month T = 0: calculates running balances and closing balance.
 * 4. For Month T + 1 .. N: dynamically sets Opening Balance to Month T's Closing Balance,
 *    updates the Opening transaction row, re-tallies receipts and payments, and re-computes
 *    running balances and closing balance in real-time cascading sequence.
 * 5. Supports ANY value (positive, negative, or any decimals).
 */
export function cascadeRecalculateStatements(
  statements: PettyCashMonthlyStatement[]
): PettyCashMonthlyStatement[] {
  const cleanStatements = sanitizePettyCashStatements(statements);
  if (cleanStatements.length === 0) return [];

  // Group statements by normalized department
  const byDept = new Map<string, PettyCashMonthlyStatement[]>();

  cleanStatements.forEach(st => {
    const dept = normalizeDepartment(st.department);
    const deptId = normalizeDepartmentId(st.departmentId, dept);

    if (!byDept.has(dept)) {
      byDept.set(dept, []);
    }

    byDept.get(dept)!.push({
      ...st,
      department: dept,
      departmentId: deptId
    });
  });

  const result: PettyCashMonthlyStatement[] = [];

  byDept.forEach((deptStatements, deptName) => {
    // Sort chronologically ascending
    deptStatements.sort((a, b) => (a.year * 12 + a.month) - (b.year * 12 + b.month));

    let previousClosingBalance: number | null = null;
    let previousPeriodLabel: string | null = null;

    deptStatements.forEach((stmt, index) => {
      // For month index 0: use stmt.openingBalance (or default 0)
      // For month index > 0: Opening Balance MUST rigorously equal previous month's closing balance!
      let openingBalance = (index === 0 || previousClosingBalance === null)
        ? (Number(stmt.openingBalance) || 0)
        : previousClosingBalance;

      openingBalance = roundMoney(openingBalance);

      let running = openingBalance;
      let totalReceipts = 0;
      let totalPayments = 0;

      const transactions = Array.isArray(stmt.transactions) ? stmt.transactions : [];

      // Check if statement has an Opening Balance transaction row
      const hasOpeningRow = transactions.length > 0 && 
        (transactions[0].hoa === 'Opening' || /opening balance/i.test(transactions[0].particulars || ''));

      let updatedTransactions: PettyCashTransaction[] = [];

      if (!hasOpeningRow && openingBalance !== 0) {
        // Synthesize an opening balance row at the very beginning
        const openingTx: PettyCashTransaction = {
          id: `tx-${stmt.id}-opening`,
          statementId: stmt.id,
          date: `01/${String(stmt.month).padStart(2, '0')}/${stmt.year}`,
          hoa: 'Opening',
          particulars: previousPeriodLabel
            ? `Opening Balance Carried Forward from ${previousPeriodLabel}`
            : 'Opening Balance',
          receiptAmount: openingBalance,
          paymentAmount: 0,
          balance: openingBalance,
          createdAt: new Date().toISOString()
        };
        updatedTransactions.push(openingTx);
      }

      transactions.forEach((tx, txIdx) => {
        const isFirstOpening = (tx.hoa === 'Opening' || /opening balance/i.test(tx.particulars || '')) && txIdx === 0;

        if (isFirstOpening) {
          running = openingBalance;
          const rawTxParticulars = typeof tx.particulars === 'string' ? tx.particulars.trim() : '';
          const safeTxParticulars = rawTxParticulars && !/undefined|null|nan/i.test(rawTxParticulars)
            ? rawTxParticulars
            : 'Opening Balance';
          const rawTxDate = typeof tx.date === 'string' ? tx.date.trim() : '';
          const safeTxDate = rawTxDate && !/undefined|null|nan/i.test(rawTxDate)
            ? rawTxDate
            : `01/${String(stmt.month).padStart(2, '0')}/${stmt.year}`;
          updatedTransactions.push({
            ...tx,
            statementId: stmt.id,
            date: safeTxDate,
            hoa: 'Opening',
            particulars: previousPeriodLabel
              ? `Opening Balance Carried Forward from ${previousPeriodLabel}`
              : safeTxParticulars,
            receiptAmount: openingBalance,
            paymentAmount: 0,
            balance: roundMoney(openingBalance)
          });
          return;
        }

        const rec = typeof tx.receiptAmount === 'number' ? tx.receiptAmount : (parseFloat(String(tx.receiptAmount || '0')) || 0);
        const pay = typeof tx.paymentAmount === 'number' ? tx.paymentAmount : (parseFloat(String(tx.paymentAmount || '0')) || 0);

        // Allow any value (positive, negative, or decimals)
        if (rec !== 0) {
          running += rec;
          totalReceipts += rec;
        }
        if (pay !== 0) {
          running -= pay;
          totalPayments += pay;
        }

        running = roundMoney(running);

        updatedTransactions.push({
          ...tx,
          statementId: stmt.id,
          receiptAmount: rec,
          paymentAmount: pay,
          balance: running
        });
      });

      const closingBalance = roundMoney(running);
      previousClosingBalance = closingBalance;
      const safePeriodLabel = stmt.periodLabel && !/undefined|null|nan/i.test(stmt.periodLabel)
        ? stmt.periodLabel
        : `${MONTH_NAMES[stmt.month]} ${stmt.year}`;
      previousPeriodLabel = safePeriodLabel;

      result.push({
        ...stmt,
        periodLabel: safePeriodLabel,
        department: deptName,
        openingBalance: roundMoney(openingBalance),
        totalReceipts: roundMoney(totalReceipts),
        totalPayments: roundMoney(totalPayments),
        closingBalance: closingBalance,
        transactions: updatedTransactions
      });
    });
  });

  return result;
}

/**
 * RBAC Helper: Determines if user has Add/Edit privileges for a given statement's department
 */
export function canUserEditPettyCash(
  statement: PettyCashMonthlyStatement | undefined,
  currentUser: Employee | undefined,
  currentRole: string | undefined,
  departments: CompanyDepartment[] = []
): boolean {
  if (!statement || !currentUser) return false;

  // If user cannot even view this statement (e.g. unauthorized for HR department), editing is strictly forbidden
  if (!canUserViewPettyCashStatement(statement, currentUser, currentRole)) {
    return false;
  }

  const roleClean = (currentRole || currentUser.role || '').trim();
  const isSuperAdmin = roleClean === 'Super Admin' || Boolean(currentUser.isSuperAdminClaim) || currentUser.empNo === '1002' || currentUser.empNo === '1000' || currentUser.id === 'emp-1002' || currentUser.id === 'emp-1000';
  if (isSuperAdmin) return true;

  // General Manager and Executive Management are approvers (view-only for line item entry)
  if (
    roleClean === 'General Manager' || 
    roleClean === 'Management' || 
    roleClean === 'Executive Management'
  ) {
    return false;
  }

  // If statement is locked under review (e.g. submitted to GM/Management or closed), editing is restricted
  if (statement.status === 'Pending GM Approval' || statement.status === 'Pending Finance Approval' || statement.status === 'Closed') {
    return false;
  }

  const statementDept = normalizeDepartment(statement.department, 'Human Resources');
  const userDept = normalizeDepartment(currentUser.department, 'General');

  // For Human Resources department
  if (statementDept === 'Human Resources') {
    if (roleClean === 'HR Admin' || isHrDepartment(currentUser.department) || roleClean.toLowerCase().includes('hr manager')) {
      return true;
    }
  }

  // For Accounts & Finance users working on financial petty cash
  if (
    roleClean === 'Accountant' || 
    roleClean === 'Accounts' || 
    roleClean === 'Finance/Payroll Officer' || 
    roleClean.toLowerCase().includes('finance')
  ) {
    return true;
  }

  // Check if user is Department Head of that department
  const deptObj = departments.find(d => isSameDepartment(d.name, statementDept));
  if (deptObj && deptObj.headOfDepartment) {
    if (deptObj.headOfDepartment.toLowerCase() === currentUser.name.toLowerCase() ||
        deptObj.headOfDepartment.toLowerCase() === (currentUser.empNo || '').toLowerCase()) {
      return true;
    }
  }

  // Assigned custodian or creator
  if (statement.assignedUserId && statement.assignedUserId === currentUser.id) return true;
  if (statement.preparedBy && currentUser.name && statement.preparedBy.toLowerCase() === currentUser.name.toLowerCase()) return true;

  // Department match with managerial role or custodian
  if (isSameDepartment(userDept, statementDept)) {
    if (
      roleClean === 'Department Manager' || 
      roleClean === 'HOD' ||
      roleClean === 'Project Manager' || 
      roleClean === 'Project Engineer' || 
      roleClean === 'Site In-Charge' ||
      roleClean === 'Site Coordinator / Site Engineer' ||
      roleClean === 'Employee'
    ) {
      return true;
    }
  }

  return false;
}

/**
 * RBAC Helper: Determines if user has View-Only privilege
 */
export function isPettyCashViewOnly(
  statement: PettyCashMonthlyStatement | undefined,
  currentUser: Employee | undefined,
  currentRole: string | undefined,
  departments: CompanyDepartment[] = []
): boolean {
  if (!statement || !currentUser) return true;
  return !canUserEditPettyCash(statement, currentUser, currentRole, departments);
}

/**
 * RBAC Helper: Check if user is General Manager or Management authorized to review & approve
 */
export function canUserApproveGM(
  currentRole: string | undefined, 
  currentUser: Employee | undefined,
  configs?: ApprovalWorkflowConfig[],
  statement?: PettyCashMonthlyStatement
): boolean {
  if (!currentRole && !currentUser) return false;
  if (isGenuineSuperAdminUser(currentUser, currentRole)) return true;

  const stageParams = {
    moduleKey: 'pettyCash' as const,
    stageKey: 'gmApproval',
    currentUser,
    currentRole,
    configs: configs || [],
    assignedApprovers: (statement as any)?.assignedApprovers,
    department: statement?.department
  };

  if (hasAssignedStageApprover(stageParams)) {
    return canUserApproveWorkflowStage(stageParams);
  }

  const roleClean = (currentRole || currentUser?.role || '').trim().toLowerCase();
  const designationClean = (currentUser?.designation || '').trim().toLowerCase();

  return (
    roleClean === 'general manager' ||
    roleClean === 'management' ||
    roleClean === 'executive management' ||
    designationClean.includes('general manager') ||
    designationClean.includes('gm operations') ||
    designationClean.includes('managing director')
  );
}

/**
 * RBAC Helper: Check if user is Accountant / Finance Officer authorized to verify & close finance step
 */
export function canUserApproveFinance(
  currentRole: string | undefined, 
  currentUser: Employee | undefined,
  configs?: ApprovalWorkflowConfig[],
  statement?: PettyCashMonthlyStatement
): boolean {
  if (!currentRole && !currentUser) return false;
  if (isGenuineSuperAdminUser(currentUser, currentRole)) return true;

  const stageParams = {
    moduleKey: 'pettyCash' as const,
    stageKey: 'hrVerification',
    currentUser,
    currentRole,
    configs: configs || [],
    assignedApprovers: (statement as any)?.assignedApprovers,
    department: statement?.department
  };

  if (hasAssignedStageApprover(stageParams)) {
    return canUserApproveWorkflowStage(stageParams);
  }

  const roleClean = (currentRole || currentUser?.role || '').trim().toLowerCase();
  const designationClean = (currentUser?.designation || '').trim().toLowerCase();

  return (
    roleClean === 'finance/payroll officer' ||
    roleClean === 'finance / payroll officer' ||
    roleClean === 'accounts' ||
    roleClean === 'accountant' ||
    roleClean === 'finance' ||
    roleClean === 'finance officer' ||
    designationClean.includes('finance') ||
    designationClean.includes('accountant') ||
    designationClean.includes('accounts')
  );
}

/**
 * RBAC Helper: Check if user can submit statement for approval to GM or Management
 */
export function canUserSubmit(
  statement: PettyCashMonthlyStatement | undefined,
  currentUser: Employee | undefined,
  currentRole: string | undefined,
  departments: CompanyDepartment[] = []
): boolean {
  if (!statement) return false;
  // Can submit only if currently in Draft / Open / Revision Requested
  if (statement.status !== 'Draft' && statement.status !== 'Open' && statement.status !== 'Revision Requested') {
    return false;
  }
  if (!currentUser && !currentRole) return false;

  const roleClean = (currentRole || currentUser?.role || '').trim().toLowerCase();
  const empNoClean = (currentUser?.empNo || '').trim();

  // Super Admin can always submit
  if (roleClean === 'super admin' || Boolean(currentUser?.isSuperAdminClaim) || empNoClean === '1002' || empNoClean === '1000' || currentUser?.id === 'emp-1002' || currentUser?.id === 'emp-1000') {
    return true;
  }

  // HR Admin / HR Manager
  if (roleClean === 'hr admin' || roleClean.includes('hr manager')) {
    return true;
  }

  // Management and General Manager can also submit or route
  if (roleClean === 'management' || roleClean === 'general manager' || roleClean === 'executive management') {
    return true;
  }

  // Finance & Accounts officers can submit
  if (
    roleClean === 'finance/payroll officer' ||
    roleClean === 'finance / payroll officer' ||
    roleClean === 'accounts' ||
    roleClean === 'accountant' ||
    roleClean.includes('finance')
  ) {
    return true;
  }

  // Department managers, project engineers, site in-charges
  if (canUserEditPettyCash(statement, currentUser, currentRole, departments)) {
    return true;
  }

  // Assigned custodian or creator or department member
  if (currentUser) {
    if (statement.assignedUserId && statement.assignedUserId === currentUser.id) return true;
    if (statement.preparedBy && currentUser.name && statement.preparedBy.toLowerCase() === currentUser.name.toLowerCase()) return true;

    const statementDept = normalizeDepartment(statement.department, 'Human Resources');
    const userDept = normalizeDepartment(currentUser.department, 'General');
    if (isSameDepartment(statementDept, userDept)) return true;
  }

  return false;
}

/**
 * Checks if a user has privilege to view the HR Department Petty Cash.
/**
 * Checks if a department string represents Accounts / Finance Department
 */
export const isAccountsDepartment = (dept?: string | null): boolean => {
  if (!dept || typeof dept !== 'string') return false;
  const clean = dept.trim().toLowerCase();
  if (!clean) return false;
  return (
    clean === 'accounts' ||
    clean === 'account' ||
    clean === 'accounts department' ||
    clean === 'account department' ||
    clean === 'accounts & finance' ||
    clean === 'accounts and finance' ||
    clean === 'finance' ||
    clean === 'finance department' ||
    clean.includes('account') ||
    clean.includes('finance')
  );
};

/**
 * Checks whether the current user/role has organization-wide visibility
 * across ALL departments' and users' petty cash statements:
 * Super Admin, Admin, Accounts Department (role, designation, or department),
 * Finance, Management, and General Manager.
 */
export function isGlobalPettyCashViewer(
  currentUser: Employee | undefined,
  currentRole: string | undefined
): boolean {
  if (!currentUser && !currentRole) return false;

  const hasExplicitRole = typeof currentRole === 'string' && currentRole.trim().length > 0;
  const roleClean = (currentRole || currentUser?.role || '').trim().toLowerCase();
  const empNoClean = (currentUser?.empNo || '').trim();
  const designationClean = (currentUser?.designation || '').trim().toLowerCase();
  const userDeptClean = (currentUser?.department || '').trim().toLowerCase();

  // 1. Super Admin
  const isSuperAdminByIdentity =
    !hasExplicitRole &&
    (empNoClean === '1002' || empNoClean === '1000' || currentUser?.id === 'emp-1002' || currentUser?.id === 'emp-1000' || currentUser?.role === 'Super Admin');

  if (roleClean === 'super admin' || isSuperAdminByIdentity) {
    return true;
  }

  // 2. Admin
  const isAdminByIdentity = !hasExplicitRole && currentUser?.role === 'Admin';
  if (roleClean === 'admin' || isAdminByIdentity) {
    return true;
  }

  // 3. Accounts Department / Accountant / Accounts Role
  if (
    roleClean === 'accountant' ||
    roleClean === 'accounts' ||
    roleClean.includes('account') ||
    designationClean.includes('accountant') ||
    designationClean.includes('accounts') ||
    isAccountsDepartment(currentUser?.department)
  ) {
    return true;
  }

  // 4. Finance & Payroll Officers
  if (
    roleClean === 'finance' ||
    roleClean === 'finance/payroll officer' ||
    roleClean === 'finance / payroll officer' ||
    roleClean === 'finance officer' ||
    roleClean === 'payroll officer' ||
    roleClean.includes('finance') ||
    designationClean.includes('finance') ||
    userDeptClean === 'finance' ||
    userDeptClean.includes('finance')
  ) {
    return true;
  }

  // 5. Management & General Manager
  if (
    roleClean === 'management' ||
    roleClean === 'executive management' ||
    roleClean.includes('management') ||
    designationClean.includes('management') ||
    userDeptClean === 'management' ||
    userDeptClean === 'executive management' ||
    userDeptClean.includes('management') ||
    roleClean === 'general manager' ||
    roleClean === 'gm' ||
    designationClean.includes('general manager') ||
    designationClean.includes('gm operations') ||
    designationClean.includes('gm')
  ) {
    return true;
  }

  return false;
}

/**
 * Checks if a user has privilege to view the HR Department Petty Cash.
 * Visible for:
 * 1. Super Admin
 * 2. Admin
 * 3. Accounts Department / Accountant / Accounts
 * 4. Finance
 * 5. Management
 * 6. General Manager
 * 7. HR Manager / HR Admin / HR Department
 */
export function canUserViewHrDepartmentPettyCash(
  currentUser: Employee | undefined,
  currentRole: string | undefined
): boolean {
  if (!currentUser && !currentRole) return false;

  if (isGlobalPettyCashViewer(currentUser, currentRole)) {
    return true;
  }

  const hasExplicitRole = typeof currentRole === 'string' && currentRole.trim().length > 0;
  const roleClean = (currentRole || currentUser?.role || '').trim().toLowerCase();
  const designationClean = (currentUser?.designation || '').trim().toLowerCase();

  // HR Manager / HR Admin
  if (
    roleClean === 'hr admin' || 
    roleClean === 'hr manager' || 
    roleClean.includes('hr manager') || 
    designationClean.includes('hr manager') || 
    designationClean.includes('human resources manager') || 
    designationClean.includes('head of hr') || 
    designationClean.includes('hr head') ||
    designationClean.includes('manager - hr') ||
    designationClean.includes('manager hr')
  ) {
    return true;
  }

  // HR Department staff (Staff whose assigned department is Human Resources)
  if (isHrDepartment(currentUser?.department) && (!hasExplicitRole || roleClean === 'employee' || roleClean.includes('hr'))) {
    return true;
  }

  // Strictly NOT visible to anyone else
  return false;
}

/**
 * Determines whether a specific Petty Cash Statement is visible to the user.
 * Super Admin, Admin, Accounts Department, Finance, Management, and GM can view all users'/departments' statements.
 */
export function canUserViewPettyCashStatement(
  statement: PettyCashMonthlyStatement | undefined,
  currentUser: Employee | undefined,
  currentRole: string | undefined
): boolean {
  if (!statement) return false;

  // Super Admin, Admin, Accounts Department, Finance, Management, and General Manager view all petty cash statements
  if (isGlobalPettyCashViewer(currentUser, currentRole)) {
    return true;
  }

  const statementDept = normalizeDepartment(statement.department, 'Human Resources');
  const isHrStatement = isHrDepartment(statementDept);

  if (isHrStatement) {
    return canUserViewHrDepartmentPettyCash(currentUser, currentRole);
  }

  if (!currentUser) return false;

  // Department match
  const userDept = normalizeDepartment(currentUser.department, 'Unknown');
  if (userDept !== 'Unknown' && isSameDepartment(userDept, statementDept)) return true;

  // Custodian / preparer match
  if (statement.assignedUserId === currentUser.id || (currentUser.name && statement.preparedBy?.toLowerCase() === currentUser.name.toLowerCase())) {
    return true;
  }

  return false;
}

/**
 * Filter list of statements based on user visibility permissions
 */
export function filterVisiblePettyCashStatements(
  statements: PettyCashMonthlyStatement[],
  currentUser: Employee | undefined,
  currentRole: string | undefined
): PettyCashMonthlyStatement[] {
  const clean = sanitizePettyCashStatements(statements);
  return clean
    .filter(stmt => canUserViewPettyCashStatement(stmt, currentUser, currentRole))
    .sort((a, b) => {
      const periodDiff = (b.year * 12 + b.month) - (a.year * 12 + a.month);
      if (periodDiff !== 0) return periodDiff;
      return normalizeDepartment(a.department).localeCompare(normalizeDepartment(b.department));
    });
}

/**
 * Ensures the current calendar month has an Open statement for the target department
 * (defaulting to Human Resources), carrying forward the closing balance of the latest
 * prior statement without stamping `modifiedAt` so cloud edits always take precedence.
 */
export function ensureCurrentMonthPettyCashStatement(
  statements: PettyCashMonthlyStatement[],
  options?: { department?: string; referenceDate?: Date }
): PettyCashMonthlyStatement[] {
  const base = sanitizePettyCashStatements(statements);
  const now = options?.referenceDate || new Date();
  const targetYear = now.getFullYear();
  const targetMonth = now.getMonth() + 1;
  const targetDept = normalizeDepartment(options?.department || 'Human Resources');
  const targetDeptId = normalizeDepartmentId(undefined, targetDept);

  const alreadyHasCurrentMonth = base.some(
    s =>
      s &&
      s.year === targetYear &&
      s.month === targetMonth &&
      normalizeDepartment(s.department) === targetDept
  );

  if (alreadyHasCurrentMonth) {
    return base;
  }

  const deptHistory = base
    .filter(s => s && normalizeDepartment(s.department) === targetDept)
    .sort((a, b) => (b.year * 12 + b.month) - (a.year * 12 + a.month));
  const prevStmt = deptHistory[0];

  const baseId = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
  const id = targetDept === 'Human Resources' ? baseId : `${baseId}-${targetDeptId}`;
  if (base.some(s => s && s.id === id)) {
    return base;
  }

  const openingBalance = prevStmt ? roundMoney(Number(prevStmt.closingBalance) || 0) : 0;
  const periodLabel = `${MONTH_NAMES[targetMonth] || 'Month'} ${targetYear}`;
  const mm = String(targetMonth).padStart(2, '0');

  const newCurrentStmt: PettyCashMonthlyStatement = {
    id,
    month: targetMonth,
    year: targetYear,
    periodLabel,
    department: targetDept,
    departmentId: targetDeptId,
    openingBalance,
    totalReceipts: 0,
    totalPayments: 0,
    closingBalance: openingBalance,
    status: 'Open',
    preparedBy: prevStmt?.preparedBy || 'Authorized Signatory',
    preparedByDesignation: prevStmt?.preparedByDesignation || (targetDept === 'Human Resources' ? 'HR Manager' : 'Department Custodian'),
    approvedBy: prevStmt?.approvedBy || 'General Manager',
    approverDesignation: prevStmt?.approverDesignation || 'GM Operations',
    notes: `${periodLabel} Active Monthly Petty Cash Ledger.`,
    transactions: [
      {
        id: `tx-${id}-opening`,
        statementId: id,
        date: `01/${mm}/${targetYear}`,
        hoa: 'Opening',
        particulars: prevStmt
          ? `Opening Balance Carried Forward from ${prevStmt.periodLabel}`
          : 'Opening Balance',
        receiptAmount: openingBalance,
        paymentAmount: 0,
        balance: openingBalance,
        createdAt: `${targetYear}-${mm}-01T08:00:00.000Z`
      }
    ]
  };

  return cascadeRecalculateStatements([...base, newCurrentStmt]);
}

/**
 * Resolves the default landing Petty Cash statement for the current calendar month.
 * Falls back to the chronologically latest statement if none exists for the current month.
 */
export function getDefaultCurrentMonthPettyCashStatement(
  statements: PettyCashMonthlyStatement[],
  options?: { preferredDept?: string; referenceDate?: Date }
): PettyCashMonthlyStatement | undefined {
  const cleanStatements = sanitizePettyCashStatements(statements);
  if (cleanStatements.length === 0) return undefined;

  const now = options?.referenceDate || new Date();
  const targetYear = now.getFullYear();
  const targetMonth = now.getMonth() + 1;
  const preferredNorm = options?.preferredDept
    ? normalizeDepartment(options.preferredDept)
    : undefined;

  const currentMonthMatches = cleanStatements.filter(
    s => s && s.year === targetYear && s.month === targetMonth
  );

  if (currentMonthMatches.length > 0) {
    if (preferredNorm) {
      const deptMatch = currentMonthMatches.find(
        s => normalizeDepartment(s.department) === preferredNorm
      );
      if (deptMatch) return deptMatch;
    }
    const hrOpen = currentMonthMatches.find(
      s => normalizeDepartment(s.department) === 'Human Resources' && s.status === 'Open'
    );
    if (hrOpen) return hrOpen;
    const hrAny = currentMonthMatches.find(
      s => normalizeDepartment(s.department) === 'Human Resources'
    );
    if (hrAny) return hrAny;
    const anyOpen = currentMonthMatches.find(s => s.status === 'Open');
    return anyOpen || currentMonthMatches[0];
  }

  const sortedLatest = [...cleanStatements].sort((a, b) => {
    const periodDiff = (b.year * 12 + b.month) - (a.year * 12 + a.month);
    if (periodDiff !== 0) return periodDiff;
    if (preferredNorm) {
      const aPref = normalizeDepartment(a.department) === preferredNorm ? 1 : 0;
      const bPref = normalizeDepartment(b.department) === preferredNorm ? 1 : 0;
      if (aPref !== bPref) return bPref - aPref;
    }
    const aHr = normalizeDepartment(a.department) === 'Human Resources' ? 1 : 0;
    const bHr = normalizeDepartment(b.department) === 'Human Resources' ? 1 : 0;
    return bHr - aHr;
  });

  return sortedLatest[0];
}


