import {
  CompanyProject,
  Employee,
  EmployeeCareerHistoryRecord,
  EmployeeFileChangeLog,
  EmployeeHistoryChangeType,
  PayrollLockedEmployeeMeta
} from '../types';

/**
 * Calculates human-readable years and months of service from date of joining
 */
export function calculateYearsOfService(doj: string): string {
  if (!doj) return '0 mos';
  try {
    const joinDate = new Date(doj);
    if (isNaN(joinDate.getTime())) return 'N/A';
    const now = new Date();
    
    let years = now.getFullYear() - joinDate.getFullYear();
    let months = now.getMonth() - joinDate.getMonth();
    
    if (months < 0) {
      years--;
      months += 12;
    }
    
    if (years <= 0 && months <= 0) {
      return '< 1 mo';
    }
    
    if (years <= 0) {
      return `${months} mo${months > 1 ? 's' : ''}`;
    }
    
    if (months === 0) {
      return `${years} yr${years > 1 ? 's' : ''}`;
    }
    
    return `${years} yr${years > 1 ? 's' : ''} ${months} mo${months > 1 ? 's' : ''}`;
  } catch {
    return 'N/A';
  }
}

/**
 * Computes summary statistics for an employee's career history
 */
export interface CareerHistorySummary {
  joiningDate: string;
  totalYearsOfService: string;
  promotionsCount: number;
  transfersCount: number;
  lastSalaryRevisionDate: string;
  totalChangesCount: number;
}

export function calculateCareerHistorySummary(
  employee: Employee, 
  historyRecords: EmployeeCareerHistoryRecord[]
): CareerHistorySummary {
  const empHistory = historyRecords.filter(h => h.employeeId === employee.id || h.employeeNumber === employee.empNo);
  const approvedHistory = empHistory.filter(h => h.approvalStatus === 'Approved');
  
  // Promotions count: reason === 'Promotion'
  const promotionsCount = approvedHistory.filter(h => h.reason === 'Promotion').length;

  // Transfers count: reason === 'Transfer' or department/project changed
  const transfersCount = approvedHistory.filter(h => 
    h.reason === 'Transfer' || 
    (h.oldDepartment && h.newDepartment && h.oldDepartment !== h.newDepartment) ||
    (h.oldProject && h.newProject && h.oldProject !== h.newProject)
  ).length;

  // Last salary revision date: find newest approved record with a salary change (excluding initial joining)
  const salaryRevisions = approvedHistory
    .filter(h => 
      h.reason !== 'Initial Joining' && 
      (h.changeType === 'Salary' || h.changeType === 'Combined' || (h.oldTotalSalary && h.newTotalSalary && h.oldTotalSalary !== h.newTotalSalary))
    )
    .sort((a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime());

  const lastSalaryRevisionDate = salaryRevisions.length > 0 
    ? salaryRevisions[0].effectiveDate 
    : 'None recorded';

  return {
    joiningDate: employee.doj || 'N/A',
    totalYearsOfService: calculateYearsOfService(employee.doj),
    promotionsCount,
    transfersCount,
    lastSalaryRevisionDate,
    totalChangesCount: approvedHistory.length
  };
}

/**
 * Calculates salary difference and percentage change
 */
export interface SalaryDiffResult {
  diff: number;
  percentage: number;
  isIncrease: boolean;
  isDecrease: boolean;
  isUnchanged: boolean;
  formattedDiff: string;
  formattedPercentage: string;
}

export function calculateSalaryDiff(oldTotal?: number, newTotal?: number): SalaryDiffResult {
  const oldVal = Number(oldTotal) || 0;
  const newVal = Number(newTotal) || 0;
  const diff = newVal - oldVal;
  const percentage = oldVal > 0 ? (diff / oldVal) * 100 : 0;
  
  const isIncrease = diff > 0.001;
  const isDecrease = diff < -0.001;
  const isUnchanged = !isIncrease && !isDecrease;

  let formattedDiff = `QAR 0.00`;
  let formattedPercentage = `0.0%`;

  if (isIncrease) {
    formattedDiff = `+QAR ${diff.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    formattedPercentage = `+${percentage.toFixed(1)}%`;
  } else if (isDecrease) {
    formattedDiff = `-QAR ${Math.abs(diff).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    formattedPercentage = `${percentage.toFixed(1)}%`;
  }

  return {
    diff,
    percentage,
    isIncrease,
    isDecrease,
    isUnchanged,
    formattedDiff,
    formattedPercentage
  };
}

/**
 * Detects which attributes have changed between current and new values
 */
export function detectCareerChanges(
  current: {
    position: string;
    department: string;
    project?: string;
    basicSalary: number;
    housingAllowance: number;
    transportAllowance: number;
    foodAllowance: number;
    otAllowance?: number;
    otherAllowance?: number;
    grossSalary: number;
  },
  updated: {
    position: string;
    department: string;
    project?: string;
    basicSalary: number;
    housingAllowance: number;
    transportAllowance: number;
    foodAllowance: number;
    otAllowance?: number;
    otherAllowance?: number;
    grossSalary: number;
  }
): {
  positionChanged: boolean;
  departmentChanged: boolean;
  projectChanged: boolean;
  salaryChanged: boolean;
  hasAnyChange: boolean;
  changeType: EmployeeHistoryChangeType;
} {
  const positionChanged = current.position.trim() !== updated.position.trim();
  const departmentChanged = current.department.trim() !== updated.department.trim();
  const projectChanged = (current.project || '').trim() !== (updated.project || '').trim();
  
  const salaryChanged = (
    Math.abs(current.basicSalary - updated.basicSalary) > 0.01 ||
    Math.abs(current.housingAllowance - updated.housingAllowance) > 0.01 ||
    Math.abs(current.transportAllowance - updated.transportAllowance) > 0.01 ||
    Math.abs(current.foodAllowance - updated.foodAllowance) > 0.01 ||
    Math.abs((current.otAllowance || 0) - (updated.otAllowance || 0)) > 0.01 ||
    Math.abs((current.otherAllowance || 0) - (updated.otherAllowance || 0)) > 0.01 ||
    Math.abs(current.grossSalary - updated.grossSalary) > 0.01
  );

  const changedCount = (positionChanged ? 1 : 0) + (departmentChanged ? 1 : 0) + (projectChanged ? 1 : 0) + (salaryChanged ? 1 : 0);
  const hasAnyChange = changedCount > 0;

  let changeType: EmployeeHistoryChangeType = 'Combined';
  if (changedCount === 1) {
    if (positionChanged) changeType = 'Position';
    else if (departmentChanged) changeType = 'Department';
    else if (projectChanged) changeType = 'Project';
    else if (salaryChanged) changeType = 'Salary';
  } else if (changedCount > 1) {
    changeType = 'Combined';
  }

  return {
    positionChanged,
    departmentChanged,
    projectChanged,
    salaryChanged,
    hasAnyChange,
    changeType
  };
}

/**
 * Creates seed career history records for all existing employees
 */
export function generateInitialCareerHistory(employees: Employee[]): EmployeeCareerHistoryRecord[] {
  const records: EmployeeCareerHistoryRecord[] = [];

  for (const emp of employees) {
    // 1. Initial Joining Milestone
    records.push({
      id: `hist-join-${emp.id}`,
      employeeId: emp.id,
      employeeNumber: emp.empNo,
      employeeName: emp.name,
      changeType: 'Combined',
      effectiveDate: emp.doj || '2023-01-01',
      recordedDate: `${emp.doj || '2023-01-01'}T08:00:00.000Z`,
      recordedBy: 'HR Onboarding Team',
      newPosition: emp.designation,
      newDepartment: emp.department,
      newProject: emp.project,
      newBasicSalary: emp.basicSalary,
      newAllowances: {
        housing: emp.housingAllowance,
        transport: emp.transportAllowance,
        food: emp.foodAllowance,
        other: emp.otherAllowance,
        ot: emp.otAllowance
      },
      newTotalSalary: emp.grossSalary,
      reason: 'Initial Joining',
      remarks: `Official appointment and Qatar employment contract execution as ${emp.designation} in ${emp.department}.`,
      approvalStatus: 'Approved',
      approvedBy: 'General Manager (General Manager)',
      approvalDate: emp.doj || '2023-01-01',
      appliedToProfile: true
    });

    // 2. Add realistic historical progression for key senior staff
    if (emp.empNo === '1001' || emp.name.includes('Tariq')) {
      records.push({
        id: `hist-promo-1001-1`,
        employeeId: emp.id,
        employeeNumber: emp.empNo,
        employeeName: emp.name,
        changeType: 'Combined',
        effectiveDate: '2024-01-01',
        recordedDate: '2023-12-20T10:00:00.000Z',
        recordedBy: 'Super Admin',
        oldPosition: 'Operations Manager',
        newPosition: 'General Manager',
        oldDepartment: 'Management',
        newDepartment: 'Executive Management',
        oldBasicSalary: 16000,
        oldAllowances: { housing: 4000, transport: 2000, food: 1000 },
        oldTotalSalary: 23000,
        newBasicSalary: 18000,
        newAllowances: { housing: 5000, transport: 3000, food: 1500 },
        newTotalSalary: 27500,
        reason: 'Promotion',
        remarks: 'Executive promotion to General Manager following board committee review and operational expansion.',
        approvalStatus: 'Approved',
        approvedBy: 'Board of Directors',
        approvalDate: '2023-12-28',
        appliedToProfile: true
      });
    }

    if (emp.empNo === '1002' || emp.name.includes('Nadia')) {
      records.push({
        id: `hist-sal-1002-1`,
        employeeId: emp.id,
        employeeNumber: emp.empNo,
        employeeName: emp.name,
        changeType: 'Salary',
        effectiveDate: '2025-01-01',
        recordedDate: '2024-12-15T09:30:00.000Z',
        recordedBy: 'General Manager',
        oldPosition: emp.designation,
        newPosition: emp.designation,
        oldBasicSalary: 10000,
        oldAllowances: { housing: 3000, transport: 1500, food: 800 },
        oldTotalSalary: 15300,
        newBasicSalary: 11500,
        newAllowances: { housing: 3500, transport: 2000, food: 1000 },
        newTotalSalary: 18000,
        reason: 'Annual Increment',
        remarks: 'Merit-based annual increment awarded for exceptional project management and ERP delivery.',
        approvalStatus: 'Approved',
        approvedBy: 'General Manager (General Manager)',
        approvalDate: '2024-12-22',
        appliedToProfile: true
      });
    }

    if (emp.empNo === '1004' || emp.name.includes('Arjun')) {
      records.push({
        id: `hist-promo-1004-1`,
        employeeId: emp.id,
        employeeNumber: emp.empNo,
        employeeName: emp.name,
        changeType: 'Combined',
        effectiveDate: '2024-06-01',
        recordedDate: '2024-05-18T14:15:00.000Z',
        recordedBy: 'HR Admin',
        oldPosition: 'Site Supervisor',
        newPosition: 'Senior Site Coordinator',
        oldDepartment: 'Mesaieed Site Operations',
        newDepartment: 'North Field Site Operations',
        oldBasicSalary: 5500,
        oldAllowances: { housing: 1500, transport: 800, food: 500 },
        oldTotalSalary: 8300,
        newBasicSalary: 6500,
        newAllowances: { housing: 2000, transport: 1000, food: 600 },
        newTotalSalary: 10100,
        reason: 'Promotion',
        remarks: 'Promotion to Senior Site Coordinator with site relocation to North Field Operations.',
        approvalStatus: 'Approved',
        approvedBy: 'General Manager (General Manager)',
        approvalDate: '2024-05-25',
        appliedToProfile: true
      });
    }
  }

  return records;
}

/**
 * Interface representing the effective salary calculation for a specific payroll month and year
 */
export interface EffectiveSalaryResult {
  basicSalary: number;
  housingAllowance: number;
  foodAllowance: number;
  transportAllowance: number;
  otherAllowance: number;
  otAllowance: number;
  grossSalary: number;
  contractualBasicSalary: number;
  contractualGrossSalary: number;
  hasCareerChange: boolean;
  isProratedMidMonth: boolean;
  effectiveDate?: string;
  revisionReason?: string;
  revisionNote?: string;
}

export function getPeriodYearMonth(month: string | number, year: number): number {
  let monthIdx = 7;
  if (typeof month === 'number') {
    if (month >= 1 && month <= 12) monthIdx = month - 1;
    else if (month >= 0 && month <= 11) monthIdx = month;
  } else if (typeof month === 'string') {
    const trimmed = month.trim().toLowerCase();
    const parsedNum = parseInt(trimmed, 10);
    if (!isNaN(parsedNum) && parsedNum >= 1 && parsedNum <= 12 && String(parsedNum) === trimmed.replace(/^0+/, '')) {
      monthIdx = parsedNum - 1;
    } else {
      const monthNames = [
        'january', 'february', 'march', 'april', 'may', 'june',
        'july', 'august', 'september', 'october', 'november', 'december'
      ];
      const shortNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
      let found = monthNames.findIndex(m => trimmed.startsWith(m) || trimmed === m);
      if (found === -1) found = shortNames.findIndex(m => trimmed.startsWith(m) || trimmed === m);
      if (found === -1) found = monthNames.findIndex(m => trimmed.includes(m));
      if (found !== -1) monthIdx = found;
    }
  }
  return year * 100 + (monthIdx + 1);
}

export function getIsoDateYearMonth(isoDate?: string): number {
  if (!isoDate) return 0;
  const m = String(isoDate).trim().match(/^(\d{4})-(\d{2})/);
  if (m) {
    return parseInt(m[1], 10) * 100 + parseInt(m[2], 10);
  }
  const d = new Date(isoDate);
  if (!isNaN(d.getTime())) {
    return d.getFullYear() * 100 + (d.getMonth() + 1);
  }
  return 0;
}

/**
 * Calculates the exact effective salary breakdown for an employee in a given month and year
 * based on all approved Career History records and their effective dates.
 * Supports:
 * 1. Historical salaries for past months prior to revision
 * 2. 100% full-month revised salary when effectiveDate <= monthStartStr
 * 3. Mid-month proration when monthStartStr < effectiveDate <= monthEndStr
 * 4. Future revision scheduling without pre-polluting current/past months
 */
export function getEffectiveEmployeeSalaryForMonth(
  employee: Employee,
  month: string | number,
  year: number,
  historyRecords: EmployeeCareerHistoryRecord[] = []
): EffectiveSalaryResult {
  // Normalize month index (0 to 11)
  const monthIdx = (getPeriodYearMonth(month, year) % 100) - 1;

  const totalCalendarDays = new Date(year, monthIdx + 1, 0).getDate();
  const monthNumStr = String(monthIdx + 1).padStart(2, '0');
  const monthStartStr = `${year}-${monthNumStr}-01`;
  const monthEndStr = `${year}-${monthNumStr}-${String(totalCalendarDays).padStart(2, '0')}`;

  // Default fallback from employee profile
  const defaultBasic = Number(employee.basicSalary) || 0;
  const defaultHousing = Number(employee.housingAllowance) || 0;
  const defaultTransport = Number(employee.transportAllowance) || 0;
  const defaultFood = Number(employee.foodAllowance) || 0;
  const defaultOther = Number(employee.otherAllowance) || 0;
  const defaultOt = Number(employee.otAllowance) || 0;
  const defaultGross = Number(employee.grossSalary) || (defaultBasic + defaultHousing + defaultTransport + defaultFood + defaultOt + defaultOther);

  // Filter approved records for this employee that define salary
  const empRecords = (historyRecords || [])
    .filter(h => 
      (h.employeeId === employee.id || (employee.empNo && h.employeeNumber === employee.empNo)) &&
      h.approvalStatus === 'Approved' &&
      (h.newBasicSalary !== undefined || h.newTotalSalary !== undefined || (h.newAllowances && Object.keys(h.newAllowances).length > 0))
    )
    .sort((a, b) => {
      const dateCmp = String(a.effectiveDate || '').localeCompare(String(b.effectiveDate || ''));
      if (dateCmp !== 0) return dateCmp;
      // Ensure Initial Joining baseline always precedes any same-day revision
      if (a.reason === 'Initial Joining' && b.reason !== 'Initial Joining') return -1;
      if (b.reason === 'Initial Joining' && a.reason !== 'Initial Joining') return 1;
      const recA = a.recordedDate ? Date.parse(a.recordedDate) : 0;
      const recB = b.recordedDate ? Date.parse(b.recordedDate) : 0;
      if (!isNaN(recA) && !isNaN(recB) && recA !== recB) return recA - recB;
      return (a.id || '').localeCompare(b.id || '');
    });

  // If the employee only has an Initial Joining baseline record (no subsequent salary revisions),
  // use the live Employee Directory salary figures directly so direct directory edits always stay in sync.
  if (empRecords.length === 0 || (empRecords.length === 1 && empRecords[0].reason === 'Initial Joining')) {
    return {
      basicSalary: defaultBasic,
      housingAllowance: defaultHousing,
      transportAllowance: defaultTransport,
      foodAllowance: defaultFood,
      otherAllowance: defaultOther,
      otAllowance: defaultOt,
      grossSalary: defaultGross,
      contractualBasicSalary: defaultBasic,
      contractualGrossSalary: defaultGross,
      hasCareerChange: false,
      isProratedMidMonth: false
    };
  }

  // 1. Find the latest record whose effectiveDate <= monthStartStr
  const priorRecords = empRecords.filter(r => r.effectiveDate <= monthStartStr);
  const latestPriorRecord = priorRecords.length > 0 ? priorRecords[priorRecords.length - 1] : undefined;
  const futureRevisions = empRecords.filter(r => r.effectiveDate > monthEndStr && r.reason !== 'Initial Joining');

  interface SalarySnapshot {
    basic: number;
    housing: number;
    transport: number;
    food: number;
    other: number;
    ot: number;
    gross: number;
  }

  let startSalary: SalarySnapshot;
  if (latestPriorRecord) {
    // If the only prior baseline is Initial Joining and a later non-joining revision explicitly recorded
    // the pre-revision salary (e.g. if earlier direct edits adjusted salary before that revision), preserve old* for past months.
    const nextRev = latestPriorRecord.reason === 'Initial Joining' && futureRevisions.length > 0
      ? futureRevisions[0]
      : undefined;
    const useNextOld = Boolean(nextRev && nextRev.oldBasicSalary !== undefined);

    const b = useNextOld
      ? Number(nextRev!.oldBasicSalary)
      : (latestPriorRecord.newBasicSalary !== undefined ? Number(latestPriorRecord.newBasicSalary) : defaultBasic);
    const h = useNextOld && nextRev!.oldAllowances?.housing !== undefined
      ? Number(nextRev!.oldAllowances.housing)
      : (latestPriorRecord.newAllowances?.housing !== undefined ? Number(latestPriorRecord.newAllowances.housing) : defaultHousing);
    const t = useNextOld && nextRev!.oldAllowances?.transport !== undefined
      ? Number(nextRev!.oldAllowances.transport)
      : (latestPriorRecord.newAllowances?.transport !== undefined ? Number(latestPriorRecord.newAllowances.transport) : defaultTransport);
    const f = useNextOld && nextRev!.oldAllowances?.food !== undefined
      ? Number(nextRev!.oldAllowances.food)
      : (latestPriorRecord.newAllowances?.food !== undefined ? Number(latestPriorRecord.newAllowances.food) : defaultFood);
    const o = useNextOld && nextRev!.oldAllowances?.other !== undefined
      ? Number(nextRev!.oldAllowances.other)
      : (latestPriorRecord.newAllowances?.other !== undefined ? Number(latestPriorRecord.newAllowances.other) : defaultOther);
    const ot = useNextOld && nextRev!.oldAllowances?.ot !== undefined
      ? Number(nextRev!.oldAllowances.ot)
      : (latestPriorRecord.newAllowances?.ot !== undefined ? Number(latestPriorRecord.newAllowances.ot) : defaultOt);
    const g = useNextOld && nextRev!.oldTotalSalary !== undefined
      ? Number(nextRev!.oldTotalSalary)
      : (latestPriorRecord.newTotalSalary !== undefined ? Number(latestPriorRecord.newTotalSalary) : (b + h + t + f + o + ot));
    startSalary = { basic: b, housing: h, transport: t, food: f, other: o, ot, gross: g };
  } else {
    // No revision happened before the start of this month.
    // Use the earliest record's old salary if specified, otherwise employee default
    const earliest = empRecords.find(r => r.reason !== 'Initial Joining') || empRecords[0];
    const b = earliest.oldBasicSalary !== undefined ? Number(earliest.oldBasicSalary) : defaultBasic;
    const h = earliest.oldAllowances?.housing !== undefined ? Number(earliest.oldAllowances.housing) : defaultHousing;
    const t = earliest.oldAllowances?.transport !== undefined ? Number(earliest.oldAllowances.transport) : defaultTransport;
    const f = earliest.oldAllowances?.food !== undefined ? Number(earliest.oldAllowances.food) : defaultFood;
    const o = earliest.oldAllowances?.other !== undefined ? Number(earliest.oldAllowances.other) : defaultOther;
    const ot = earliest.oldAllowances?.ot !== undefined ? Number(earliest.oldAllowances.ot) : defaultOt;
    const g = earliest.oldTotalSalary !== undefined ? Number(earliest.oldTotalSalary) : (b + h + t + f + o + ot);
    startSalary = { basic: b, housing: h, transport: t, food: f, other: o, ot, gross: g };
  }

  // 2. Check if a revision takes effect during this month (monthStartStr < effectiveDate <= monthEndStr)
  const midMonthRecords = empRecords.filter(r => r.effectiveDate > monthStartStr && r.effectiveDate <= monthEndStr);

  if (midMonthRecords.length > 0) {
    // Take the latest revision in this month
    const midRecord = midMonthRecords[midMonthRecords.length - 1];
    const effDayStr = midRecord.effectiveDate.split('-')[2];
    const effDay = Math.min(totalCalendarDays, Math.max(1, parseInt(effDayStr, 10)));

    const newBasic = midRecord.newBasicSalary !== undefined ? Number(midRecord.newBasicSalary) : startSalary.basic;
    const newHousing = midRecord.newAllowances?.housing !== undefined ? Number(midRecord.newAllowances.housing) : startSalary.housing;
    const newTransport = midRecord.newAllowances?.transport !== undefined ? Number(midRecord.newAllowances.transport) : startSalary.transport;
    const newFood = midRecord.newAllowances?.food !== undefined ? Number(midRecord.newAllowances.food) : startSalary.food;
    const newOther = midRecord.newAllowances?.other !== undefined ? Number(midRecord.newAllowances.other) : startSalary.other;
    const newOt = midRecord.newAllowances?.ot !== undefined ? Number(midRecord.newAllowances.ot) : startSalary.ot;
    const newGross = midRecord.newTotalSalary !== undefined 
      ? Number(midRecord.newTotalSalary) 
      : (newBasic + newHousing + newTransport + newFood + newOther + newOt);

    const endSalary: SalarySnapshot = {
      basic: newBasic,
      housing: newHousing,
      transport: newTransport,
      food: newFood,
      other: newOther,
      ot: newOt,
      gross: newGross
    };

    // Only prorate mid-month when explicitly requested on the career revision (opt-in).
    // By default, approved revisions apply the revised full-month salary for the effective month.
    if (midRecord.prorateMidMonth === true && midRecord.reason !== 'Initial Joining') {
      const daysPrior = effDay - 1;
      const daysNew = totalCalendarDays - daysPrior;

      const proratedBasic = Number(((startSalary.basic * daysPrior + endSalary.basic * daysNew) / totalCalendarDays).toFixed(2));
      const proratedHousing = Number(((startSalary.housing * daysPrior + endSalary.housing * daysNew) / totalCalendarDays).toFixed(2));
      const proratedTransport = Number(((startSalary.transport * daysPrior + endSalary.transport * daysNew) / totalCalendarDays).toFixed(2));
      const proratedFood = Number(((startSalary.food * daysPrior + endSalary.food * daysNew) / totalCalendarDays).toFixed(2));
      const proratedOther = Number(((startSalary.other * daysPrior + endSalary.other * daysNew) / totalCalendarDays).toFixed(2));
      const proratedOt = Number(((startSalary.ot * daysPrior + endSalary.ot * daysNew) / totalCalendarDays).toFixed(2));
      const proratedGross = Number((proratedBasic + proratedHousing + proratedTransport + proratedFood + proratedOther + proratedOt).toFixed(2));

      const note = `Mid-month salary revision effective ${midRecord.effectiveDate} (${daysPrior}d @ QAR ${startSalary.gross.toLocaleString('en-US', { minimumFractionDigits: 2 })} + ${daysNew}d @ QAR ${endSalary.gross.toLocaleString('en-US', { minimumFractionDigits: 2 })})`;

      return {
        basicSalary: proratedBasic,
        housingAllowance: proratedHousing,
        transportAllowance: proratedTransport,
        foodAllowance: proratedFood,
        otherAllowance: proratedOther,
        otAllowance: proratedOt,
        grossSalary: proratedGross,
        contractualBasicSalary: endSalary.basic,
        contractualGrossSalary: endSalary.gross,
        hasCareerChange: true,
        isProratedMidMonth: true,
        effectiveDate: midRecord.effectiveDate,
        revisionReason: midRecord.reason,
        revisionNote: note
      };
    }

    return {
      basicSalary: endSalary.basic,
      housingAllowance: endSalary.housing,
      transportAllowance: endSalary.transport,
      foodAllowance: endSalary.food,
      otherAllowance: endSalary.other,
      otAllowance: endSalary.ot,
      grossSalary: endSalary.gross,
      contractualBasicSalary: endSalary.basic,
      contractualGrossSalary: endSalary.gross,
      hasCareerChange: midRecord.reason !== 'Initial Joining',
      isProratedMidMonth: false,
      effectiveDate: midRecord.effectiveDate,
      revisionReason: midRecord.reason
    };
  }

  // 3. No mid-month revision: salary is uniform across the entire month
  const isRevision = latestPriorRecord ? (latestPriorRecord.reason !== 'Initial Joining') : false;

  return {
    basicSalary: startSalary.basic,
    housingAllowance: startSalary.housing,
    transportAllowance: startSalary.transport,
    foodAllowance: startSalary.food,
    otherAllowance: startSalary.other,
    otAllowance: startSalary.ot,
    grossSalary: startSalary.gross,
    contractualBasicSalary: startSalary.basic,
    contractualGrossSalary: startSalary.gross,
    hasCareerChange: isRevision,
    isProratedMidMonth: false,
    effectiveDate: latestPriorRecord?.effectiveDate,
    revisionReason: latestPriorRecord?.reason
  };
}

function normalizeAssignedDimensionValue(val?: string): string {
  const trimmed = String(val || '').trim();
  if (
    !trimmed ||
    trimmed === '—' ||
    trimmed === '-' ||
    trimmed.toUpperCase() === 'N/A' ||
    trimmed.toLowerCase() === 'unassigned' ||
    trimmed.toLowerCase() === 'unassigned project' ||
    trimmed.toLowerCase() === 'unassigned department'
  ) {
    return '';
  }
  return trimmed;
}

/**
 * Resolves a project's effective start date (YYYY-MM-DD), falling back to createdAt
 * or the 13-digit epoch timestamp embedded in legacy auto-generated project IDs (`proj-<ms>`).
 */
export function inferProjectStartDateIso(project?: Partial<CompanyProject> | null): string {
  if (!project) return '';
  if (project.startDate && String(project.startDate).trim()) {
    return String(project.startDate).trim().slice(0, 10);
  }
  if (project.createdAt && String(project.createdAt).trim()) {
    return String(project.createdAt).trim().slice(0, 10);
  }
  const idMatch = String(project.id || '').match(/^(?:proj|project)[-_]?(\d{13})/i);
  if (idMatch) {
    const ms = parseInt(idMatch[1], 10);
    if (!isNaN(ms) && ms >= 946684800000 && ms <= 4102444800000) {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Qatar',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        }).format(new Date(ms));
      } catch {
        return new Date(ms).toISOString().slice(0, 10);
      }
    }
  }
  return '';
}

function resolveProjectStartYearMonth(
  projectName: string,
  projects: CompanyProject[] = []
): number {
  const clean = normalizeAssignedDimensionValue(projectName).toLowerCase();
  if (!clean || !projects || projects.length === 0) return 0;
  const matched = projects.find(
    p =>
      (p.name || '').trim().toLowerCase() === clean ||
      (p.code || '').trim().toLowerCase() === clean
  );
  if (!matched) return 0;
  const startRaw = inferProjectStartDateIso(matched);
  return startRaw ? getIsoDateYearMonth(startRaw) : 0;
}

/**
 * Resolves the exact Project an employee belonged to during a specific payroll month & year
 * from approved career history, employee change logs, and project start/creation dates.
 */
export function getEffectiveEmployeeProjectForMonth(
  employee: Employee,
  month: string | number,
  year: number,
  historyRecords: EmployeeCareerHistoryRecord[] = [],
  changeLogs: EmployeeFileChangeLog[] = [],
  lockedMeta?: Partial<PayrollLockedEmployeeMeta> | null,
  projects: CompanyProject[] = []
): string {
  const periodYm = getPeriodYearMonth(month, year);

  if (lockedMeta && lockedMeta.project !== undefined) {
    const lockedProj = String(lockedMeta.project || '').trim();
    const lockedProjStartYm = lockedProj && projects && projects.length > 0
      ? resolveProjectStartYearMonth(lockedProj, projects)
      : 0;
    if (lockedProjStartYm === 0 || periodYm >= lockedProjStartYm) {
      return lockedProj;
    }
  }

  interface ProjectTransition {
    ym: number;
    effectiveDate: string;
    sortTs: number;
    isJoining: boolean;
    oldProject: string;
    newProject: string;
  }

  const transitions: ProjectTransition[] = [];

  (historyRecords || []).forEach(h => {
    if (
      (h.employeeId === employee.id || (employee.empNo && h.employeeNumber === employee.empNo)) &&
      h.approvalStatus === 'Approved' &&
      (h.oldProject !== undefined || h.newProject !== undefined)
    ) {
      const oldP = normalizeAssignedDimensionValue(h.oldProject);
      const newP = normalizeAssignedDimensionValue(h.newProject);
      const isJoining = h.reason === 'Initial Joining';
      if (oldP === newP && !(isJoining && newP)) return;
      const effYm = getIsoDateYearMonth(h.effectiveDate);
      if (!effYm) return;
      transitions.push({
        ym: effYm,
        effectiveDate: h.effectiveDate || '',
        sortTs: Date.parse(h.recordedDate || '') || 0,
        isJoining,
        oldProject: oldP,
        newProject: newP
      });
    }
  });

  (changeLogs || []).forEach(log => {
    if (log.employeeId !== employee.id && (!employee.empNo || log.empNo !== employee.empNo)) {
      return;
    }
    const projDiff = (log.changes || []).find(d => d.field === 'project');
    if (!projDiff) return;
    const oldP = normalizeAssignedDimensionValue(projDiff.oldValue);
    const newP = normalizeAssignedDimensionValue(projDiff.newValue);
    if (oldP === newP) return;
    const logDate = log.recordedDate || (log.timestamp ? log.timestamp.slice(0, 10) : '');
    const logYm = getIsoDateYearMonth(logDate);
    if (!logYm) return;
    const logYmMonths = Math.floor(logYm / 100) * 12 + (logYm % 100);
    const alreadyCovered = transitions.some(t => {
      const tMonths = Math.floor(t.ym / 100) * 12 + (t.ym % 100);
      if (t.newProject.toLowerCase() !== newP.toLowerCase()) return false;
      return t.ym === logYm || (t.oldProject.toLowerCase() === oldP.toLowerCase() && Math.abs(tMonths - logYmMonths) <= 12);
    });
    if (alreadyCovered) return;
    transitions.push({
      ym: logYm,
      effectiveDate: logDate,
      sortTs: Date.parse(log.timestamp || log.recordedDate || '') || 0,
      isJoining: false,
      oldProject: oldP,
      newProject: newP
    });
  });

  transitions.sort((a, b) => {
    if (a.ym !== b.ym) return a.ym - b.ym;
    const dateCmp = String(a.effectiveDate).localeCompare(String(b.effectiveDate));
    if (dateCmp !== 0) return dateCmp;
    if (a.isJoining && !b.isJoining) return -1;
    if (b.isJoining && !a.isJoining) return 1;
    return a.sortTs - b.sortTs;
  });

  let resolvedProj = normalizeAssignedDimensionValue(employee.project);

  if (transitions.length > 0) {
    const prior = transitions.filter(t => t.ym <= periodYm);
    if (prior.length > 0) {
      resolvedProj = prior[prior.length - 1].newProject;
    } else {
      const firstFuture = transitions.find(t => !t.isJoining) || transitions[0];
      if (firstFuture) {
        resolvedProj = firstFuture.isJoining ? '' : firstFuture.oldProject;
      }
    }
  }

  // Lifecycle guard: if the resolved project itself has a startDate/createdAt strictly after periodYm,
  // it cannot have employee payroll expenses attributed before it existed.
  if (resolvedProj && projects && projects.length > 0) {
    const projStartYm = resolveProjectStartYearMonth(resolvedProj, projects);
    if (projStartYm > 0 && periodYm < projStartYm) {
      // Try latest earlier transition's project that existed during periodYm
      const validPriorTransitions = transitions.filter(t => {
        if (t.ym <= periodYm && t.newProject && t.newProject.toLowerCase() !== resolvedProj.toLowerCase()) {
          const sy = resolveProjectStartYearMonth(t.newProject, projects);
          return sy === 0 || periodYm >= sy;
        }
        return false;
      });
      const fallbackTransition = validPriorTransitions.length > 0
        ? validPriorTransitions[validPriorTransitions.length - 1]
        : undefined;
      if (fallbackTransition) {
        resolvedProj = fallbackTransition.newProject;
      } else {
        const firstOld = transitions.find(t => !t.isJoining && t.oldProject)?.oldProject || '';
        const oldSy = firstOld ? resolveProjectStartYearMonth(firstOld, projects) : 0;
        resolvedProj = firstOld && (oldSy === 0 || periodYm >= oldSy) ? firstOld : '';
      }
    }
  }

  return resolvedProj;
}

/**
 * Resolves the exact Department an employee belonged to during a specific payroll month & year
 * from approved career history and employee change logs.
 */
export function getEffectiveEmployeeDepartmentForMonth(
  employee: Employee,
  month: string | number,
  year: number,
  historyRecords: EmployeeCareerHistoryRecord[] = [],
  changeLogs: EmployeeFileChangeLog[] = [],
  lockedMeta?: Partial<PayrollLockedEmployeeMeta> | null
): string {
  if (lockedMeta && lockedMeta.department !== undefined) {
    return String(lockedMeta.department || '').trim();
  }

  const periodYm = getPeriodYearMonth(month, year);

  interface DeptTransition {
    ym: number;
    effectiveDate: string;
    sortTs: number;
    isJoining: boolean;
    oldDepartment: string;
    newDepartment: string;
  }

  const transitions: DeptTransition[] = [];

  (historyRecords || []).forEach(h => {
    if (
      (h.employeeId === employee.id || (employee.empNo && h.employeeNumber === employee.empNo)) &&
      h.approvalStatus === 'Approved' &&
      (h.oldDepartment !== undefined || h.newDepartment !== undefined)
    ) {
      const oldD = normalizeAssignedDimensionValue(h.oldDepartment);
      const newD = normalizeAssignedDimensionValue(h.newDepartment);
      const isJoining = h.reason === 'Initial Joining';
      if (oldD === newD && !(isJoining && newD)) return;
      const effYm = getIsoDateYearMonth(h.effectiveDate);
      if (!effYm) return;
      transitions.push({
        ym: effYm,
        effectiveDate: h.effectiveDate || '',
        sortTs: Date.parse(h.recordedDate || '') || 0,
        isJoining,
        oldDepartment: oldD,
        newDepartment: newD
      });
    }
  });

  (changeLogs || []).forEach(log => {
    if (log.employeeId !== employee.id && (!employee.empNo || log.empNo !== employee.empNo)) {
      return;
    }
    const deptDiff = (log.changes || []).find(d => d.field === 'department');
    if (!deptDiff) return;
    const oldD = normalizeAssignedDimensionValue(deptDiff.oldValue);
    const newD = normalizeAssignedDimensionValue(deptDiff.newValue);
    if (oldD === newD) return;
    const logDate = log.recordedDate || (log.timestamp ? log.timestamp.slice(0, 10) : '');
    const logYm = getIsoDateYearMonth(logDate);
    if (!logYm) return;
    const logYmMonths = Math.floor(logYm / 100) * 12 + (logYm % 100);
    const alreadyCovered = transitions.some(t => {
      const tMonths = Math.floor(t.ym / 100) * 12 + (t.ym % 100);
      if (t.newDepartment.toLowerCase() !== newD.toLowerCase()) return false;
      return t.ym === logYm || (t.oldDepartment.toLowerCase() === oldD.toLowerCase() && Math.abs(tMonths - logYmMonths) <= 12);
    });
    if (alreadyCovered) return;
    transitions.push({
      ym: logYm,
      effectiveDate: logDate,
      sortTs: Date.parse(log.timestamp || log.recordedDate || '') || 0,
      isJoining: false,
      oldDepartment: oldD,
      newDepartment: newD
    });
  });

  transitions.sort((a, b) => {
    if (a.ym !== b.ym) return a.ym - b.ym;
    const dateCmp = String(a.effectiveDate).localeCompare(String(b.effectiveDate));
    if (dateCmp !== 0) return dateCmp;
    if (a.isJoining && !b.isJoining) return -1;
    if (b.isJoining && !a.isJoining) return 1;
    return a.sortTs - b.sortTs;
  });

  let resolvedDept = normalizeAssignedDimensionValue(employee.department);

  if (transitions.length > 0) {
    const prior = transitions.filter(t => t.ym <= periodYm);
    if (prior.length > 0) {
      resolvedDept = prior[prior.length - 1].newDepartment;
    } else {
      const firstFuture = transitions.find(t => !t.isJoining) || transitions[0];
      if (firstFuture && !firstFuture.isJoining) {
        resolvedDept = firstFuture.oldDepartment || resolvedDept;
      }
    }
  }

  return resolvedDept;
}

/**
 * Returns an Employee copy with `project` and `department` resolved for a specific payroll period.
 */
export function withEffectiveProjectForPeriod(
  employee: Employee,
  month: string | number,
  year: number,
  historyRecords: EmployeeCareerHistoryRecord[] = [],
  changeLogs: EmployeeFileChangeLog[] = [],
  lockedMeta?: Partial<PayrollLockedEmployeeMeta> | null,
  projects: CompanyProject[] = []
): Employee {
  const effectiveProject = getEffectiveEmployeeProjectForMonth(
    employee,
    month,
    year,
    historyRecords,
    changeLogs,
    lockedMeta,
    projects
  );
  const effectiveDepartment = getEffectiveEmployeeDepartmentForMonth(
    employee,
    month,
    year,
    historyRecords,
    changeLogs,
    lockedMeta
  );
  if (
    effectiveProject === (employee.project || '') &&
    effectiveDepartment === (employee.department || '')
  ) {
    return employee;
  }
  return {
    ...employee,
    project: effectiveProject,
    department: effectiveDepartment
  };
}


