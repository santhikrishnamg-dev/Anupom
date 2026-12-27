/**
 * Pure Hourly Payroll Engine (Prompt 4)
 * - Source: APPROVED timesheets only ('Contractor Approved' or 'Locked').
 * - Rate: employee directory hourly rate effective on each work date (from rate history or current directory rate).
 * - Normal pay = Normal hrs * rate
 * - Normal OT = Normal OT hrs * rate * normalOtMultiplier (default 1.25)
 * - Night OT = Night OT hrs * rate * nightOtMultiplier (default 1.50)
 * - Friday OT = Friday OT hrs * rate * fridayOtMultiplier (default 1.50)
 * - Holiday OT = Holiday OT hrs * rate * holidayOtMultiplier (default 1.50)
 * - No monthly salary, fixed allowances, or attendance-day proration. No hours worked = 0 work pay.
 * - Keeps advances, loans and other deductions; allows separate manual additions (approved paid leave, allowances, minimum wage adjustment).
 * - Flags (without auto-changing) any full-month employee whose pay is below configured minimum wage.
 * - Missing rate or unapproved/missing timesheet => returns exception and excludes employee (never pays zero silently).
 */
import type { Employee, LoanRecord, PayrollAdjustmentRecord } from '../types';
import type {
  EmployeeRateHistoryRecord,
  HourlyPayrollClientSiteBreakdown,
  HourlyPayrollException,
  HourlyPayrollManualAdditions,
  HourlyPayrollRateBucket,
  HourlyPayrollResult,
  PayrollSettings,
  TimesheetRecord,
} from '../types/operationsTypes';
import { roundHours } from './timesheetEngine';
import { areAllClientsApprovedForInvoicing, getPendingUnapprovedClients } from './timesheetWorkflow';
import { roundQAR } from './qatarDateMoney';

export const DEFAULT_PAYROLL_SETTINGS: PayrollSettings = {
  id: 'default',
  normalOtMultiplier: 1.25,
  nightOtMultiplier: 1.50,
  fridayOtMultiplier: 1.50,
  holidayOtMultiplier: 1.50,
  minWageBasicQAR: 1000,
  minWageHousingQAR: 500,
  minWageFoodQAR: 300,
  updatedAt: new Date(0).toISOString(),
  updatedBy: 'System',
};

/**
 * Resolves the effective hourly pay rate for an employee on a specific work date (YYYY-MM-DD).
 * Returns null if no valid positive hourly rate is effective on that date.
 */
export function resolveEmployeeHourlyRateOnDate(
  employee: Pick<Employee, 'id' | 'empNo' | 'salaryHourlyRate' | 'salaryHourlyRateEffectiveDate' | 'doj'>,
  dateISO: string,
  rateHistory: EmployeeRateHistoryRecord[] = []
): number | null {
  const empHistory = rateHistory
    .filter(
      r =>
        (r.employeeId === employee.id || (employee.empNo && r.empNo === employee.empNo)) &&
        r.payType === 'Hourly' &&
        r.hourlyRateQAR > 0 &&
        r.effectiveFrom <= dateISO &&
        (!r.effectiveTo || r.effectiveTo >= dateISO)
    )
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));

  if (empHistory.length > 0) {
    return roundQAR(empHistory[0].hourlyRateQAR);
  }

  // Fallback to current employee directory hourly rate only if effective on or before the work date
  if (employee.salaryHourlyRate && employee.salaryHourlyRate > 0) {
    const effFrom = employee.salaryHourlyRateEffectiveDate || employee.doj || '1900-01-01';
    if (effFrom <= dateISO) {
      return roundQAR(employee.salaryHourlyRate);
    }
  }

  return null;
}

/**
 * Determines whether an employee is active for the full calendar month (not mid-month joiner/leaver).
 */
export function isFullMonthEmployee(
  employee: Pick<Employee, 'doj' | 'lastWorkingDay' | 'status'>,
  periodStart: string,
  periodEnd: string
): boolean {
  if (employee.doj && employee.doj > periodStart) return false;
  const st = (employee.status || 'Active').toLowerCase().trim();
  const isLeaver = ['inactive', 'terminated', 'resigned', 'separated', 'left'].includes(st);
  if (isLeaver && employee.lastWorkingDay && employee.lastWorkingDay < periodEnd) return false;
  if (employee.lastWorkingDay && employee.lastWorkingDay >= periodStart && employee.lastWorkingDay < periodEnd) {
    return false;
  }
  return true;
}

/**
 * Checks whether housing or food is already provided (non-zero in employee profile or manual allowances)
 * and computes the Qatar minimum wage benchmark (default 1,000 + 500 housing if not provided + 300 food if not provided).
 */
export function computeMinimumWageThreshold(
  employee: Pick<Employee, 'housingAllowance' | 'foodAllowance'>,
  settings: PayrollSettings = DEFAULT_PAYROLL_SETTINGS
): number {
  const base = Math.max(0, Number(settings.minWageBasicQAR ?? 1000));
  const housingProvided = (Number(employee.housingAllowance) || 0) > 0;
  const foodProvided = (Number(employee.foodAllowance) || 0) > 0;
  const housingTop = housingProvided ? 0 : Math.max(0, Number(settings.minWageHousingQAR ?? 500));
  const foodTop = foodProvided ? 0 : Math.max(0, Number(settings.minWageFoodQAR ?? 300));
  return roundQAR(base + housingTop + foodTop);
}

export function normalizePeriodKeyYYYYMM(month: string | number, year: number): string {
  const map: Record<string, string> = {
    jan: '01', january: '01',
    feb: '02', february: '02',
    mar: '03', march: '03',
    apr: '04', april: '04',
    may: '05',
    jun: '06', june: '06',
    jul: '07', july: '07',
    aug: '08', august: '08',
    sep: '09', sept: '09', september: '09',
    oct: '10', october: '10',
    nov: '11', november: '11',
    dec: '12', december: '12',
  };
  if (typeof month === 'number') {
    return `${year}-${String(Math.min(12, Math.max(1, month))).padStart(2, '0')}`;
  }
  const s = String(month).trim().toLowerCase();
  const mm = map[s] || map[s.slice(0, 3)] || (/^\d{1,2}$/.test(s) ? s.padStart(2, '0') : '01');
  return `${year}-${mm}`;
}

export function getMonthStartEnd(periodKey: string): { start: string; end: string } {
  const [yStr, mStr] = periodKey.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Math.min(12, Math.max(1, Number(mStr) || 1));
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    start: `${y}-${String(m).padStart(2, '0')}-01`,
    end: `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

/**
 * Computes hourly payroll strictly from an approved timesheet and effective-dated employee hourly rates.
 * Returns either `{ ok: true, result }` or `{ ok: false, exception }`.
 */
export function calculateHourlyEmployeePayroll(params: {
  employee: Employee;
  periodKey: string;
  timesheets: TimesheetRecord[];
  rateHistory: EmployeeRateHistoryRecord[];
  settings?: PayrollSettings;
  manualAdditions?: Partial<HourlyPayrollManualAdditions>;
  sourceMode?: 'approved_only' | 'live_attendance';
}): { ok: true; result: HourlyPayrollResult } | { ok: false; exception: HourlyPayrollException } {
  const {
    employee,
    periodKey,
    timesheets,
    rateHistory,
    settings = DEFAULT_PAYROLL_SETTINGS,
    sourceMode = 'approved_only',
  } = params;

  const { start: periodStart, end: periodEnd } = getMonthStartEnd(periodKey);

  // Locate matching timesheet for employee & period
  const matches = timesheets.filter(
    ts =>
      (ts.employeeId === employee.id || (employee.empNo && ts.empNo === employee.empNo)) &&
      ts.periodKey === periodKey
  );

  if (matches.length === 0) {
    return {
      ok: false,
      exception: {
        employeeId: employee.id,
        empNo: employee.empNo,
        employeeName: employee.name,
        periodKey,
        code: 'NO_TIMESHEET',
        message: `No timesheet found for ${periodKey}. Excluded from payroll.`,
      },
    };
  }

  // Never include browser-only unsynced records in payroll
  const syncedMatches = matches.filter(ts => ts.syncStatus !== 'unsynced');
  if (syncedMatches.length === 0) {
    const first = matches[0];
    return {
      ok: false,
      exception: {
        employeeId: employee.id,
        empNo: employee.empNo,
        employeeName: employee.name,
        periodKey,
        timesheetId: first.id,
        timesheetStatus: first.status,
        code: 'UNAPPROVED_TIMESHEET',
        message: 'Timesheet is Not synced to cloud — excluded from payroll until synced.',
      },
    };
  }

  // In strict approved_only mode (default), Payroll includes employee ONLY when ALL worked clients are approved.
  // In live_attendance mode, live Attendance & Clock / draft hours flow straight into payroll immediately.
  const approvedSheet =
    syncedMatches.find(ts => areAllClientsApprovedForInvoicing(ts)) ||
    (sourceMode === 'live_attendance' ? syncedMatches.find(ts => (ts.totals?.totalHours || 0) > 0) : undefined);
  if (!approvedSheet) {
    const first = syncedMatches[0];
    const pendingClients = getPendingUnapprovedClients(first);
    const pendingNames = pendingClients.map(c => c.clientName).join(', ');
    return {
      ok: false,
      exception: {
        employeeId: employee.id,
        empNo: employee.empNo,
        employeeName: employee.name,
        periodKey,
        timesheetId: first.id,
        timesheetStatus: first.status,
        code: 'UNAPPROVED_TIMESHEET',
        message:
          sourceMode === 'live_attendance'
            ? `No working hours recorded in Attendance & Clock or timesheet for ${periodKey}.`
            : pendingNames
              ? `Awaiting approval for: ${pendingNames}. All worked clients must be approved before payroll.`
              : `Timesheet is "${first.status}" — must be Approved for Invoicing.`,
      },
    };
  }

  const normMult = Number(settings.normalOtMultiplier) || 1.25;
  const nightMult = Number(settings.nightOtMultiplier) || 1.5;
  const friMult = Number(settings.fridayOtMultiplier) || 1.5;
  const holMult = Number(settings.holidayOtMultiplier) || 1.5;

  const missingDates: string[] = [];
  const rateSet = new Set<number>();
  const bucketMap = new Map<string, HourlyPayrollRateBucket>();
  const clientSiteMap = new Map<
    string,
    HourlyPayrollClientSiteBreakdown & { dateSet: Set<string> }
  >();

  let normalHours = 0;
  let normalPay = 0;
  let normalOtHours = 0;
  let normalOtPay = 0;
  let nightOtHours = 0;
  let nightOtPay = 0;
  let fridayOtHours = 0;
  let fridayOtPay = 0;
  let holidayOtHours = 0;
  let holidayOtPay = 0;
  const workedDateSet = new Set<string>();

  for (const line of approvedSheet.lines || []) {
    if (line.attendanceFlag !== 'Work') continue;
    const totalLineHrs = roundHours(
      (line.normalHours || 0) +
        (line.normalOtHours || 0) +
        (line.nightOtHours || 0) +
        (line.fridayOtHours || 0) +
        (line.holidayOtHours || 0)
    );
    if (totalLineHrs <= 0) continue;

    const rate = resolveEmployeeHourlyRateOnDate(employee, line.date, rateHistory);
    if (rate === null || rate <= 0) {
      if (!missingDates.includes(line.date)) missingDates.push(line.date);
      continue;
    }

    workedDateSet.add(line.date);
    rateSet.add(rate);

    const nH = roundHours(line.normalHours || 0);
    const noH = roundHours(line.normalOtHours || 0);
    const niH = roundHours(line.nightOtHours || 0);
    const fH = roundHours(line.fridayOtHours || 0);
    const hH = roundHours(line.holidayOtHours || 0);

    const nP = roundQAR(nH * rate);
    const noP = roundQAR(noH * rate * normMult);
    const niP = roundQAR(niH * rate * nightMult);
    const fP = roundQAR(fH * rate * friMult);
    const hP = roundQAR(hH * rate * holMult);

    normalHours = roundHours(normalHours + nH);
    normalPay = roundQAR(normalPay + nP);
    normalOtHours = roundHours(normalOtHours + noH);
    normalOtPay = roundQAR(normalOtPay + noP);
    nightOtHours = roundHours(nightOtHours + niH);
    nightOtPay = roundQAR(nightOtPay + niP);
    fridayOtHours = roundHours(fridayOtHours + fH);
    fridayOtPay = roundQAR(fridayOtPay + fP);
    holidayOtHours = roundHours(holidayOtHours + hH);
    holidayOtPay = roundQAR(holidayOtPay + hP);

    const bKey = `${line.date}__${rate.toFixed(2)}`;
    const prev = bucketMap.get(bKey);
    if (prev) {
      prev.normalHours = roundHours(prev.normalHours + nH);
      prev.normalPay = roundQAR(prev.normalPay + nP);
      prev.normalOtHours = roundHours(prev.normalOtHours + noH);
      prev.normalOtPay = roundQAR(prev.normalOtPay + noP);
      prev.nightOtHours = roundHours(prev.nightOtHours + niH);
      prev.nightOtPay = roundQAR(prev.nightOtPay + niP);
      prev.fridayOtHours = roundHours(prev.fridayOtHours + fH);
      prev.fridayOtPay = roundQAR(prev.fridayOtPay + fP);
      prev.holidayOtHours = roundHours(prev.holidayOtHours + hH);
      prev.holidayOtPay = roundQAR(prev.holidayOtPay + hP);
      prev.totalHours = roundHours(prev.totalHours + totalLineHrs);
      prev.totalPay = roundQAR(prev.totalPay + nP + noP + niP + fP + hP);
    } else {
      bucketMap.set(bKey, {
        date: line.date,
        rateQAR: rate,
        normalHours: nH,
        normalPay: nP,
        normalOtHours: noH,
        normalOtPay: noP,
        nightOtHours: niH,
        nightOtPay: niP,
        fridayOtHours: fH,
        fridayOtPay: fP,
        holidayOtHours: hH,
        holidayOtPay: hP,
        totalHours: totalLineHrs,
        totalPay: roundQAR(nP + noP + niP + fP + hP),
      });
    }

    const lineClientId = (line.clientId || approvedSheet.primaryClientId || employee.clientId || '').trim();
    const lineClientName = (
      line.clientName ||
      approvedSheet.primaryClientName ||
      employee.clientName ||
      'Unassigned Client'
    ).trim();
    const lineSiteId = (line.siteId || approvedSheet.primarySiteId || employee.siteId || '').trim() || undefined;
    const lineSiteName = (
      line.siteName ||
      approvedSheet.primarySiteName ||
      employee.siteName ||
      '-'
    ).trim();
    const csKey = `${lineClientId || '__unassigned__'}__${lineSiteId || lineSiteName.toLowerCase()}`;
    const linePay = roundQAR(nP + noP + niP + fP + hP);
    const prevCs = clientSiteMap.get(csKey);
    if (prevCs) {
      prevCs.dateSet.add(line.date);
      prevCs.workedDays = prevCs.dateSet.size;
      prevCs.normalHours = roundHours(prevCs.normalHours + nH);
      prevCs.normalOtHours = roundHours(prevCs.normalOtHours + noH);
      prevCs.nightOtHours = roundHours(prevCs.nightOtHours + niH);
      prevCs.fridayOtHours = roundHours(prevCs.fridayOtHours + fH);
      prevCs.holidayOtHours = roundHours(prevCs.holidayOtHours + hH);
      prevCs.totalHours = roundHours(prevCs.totalHours + totalLineHrs);
      prevCs.totalPayQAR = roundQAR(prevCs.totalPayQAR + linePay);
    } else {
      clientSiteMap.set(csKey, {
        clientId: lineClientId,
        clientName: lineClientName,
        siteId: lineSiteId,
        siteName: lineSiteName,
        dateSet: new Set([line.date]),
        workedDays: 1,
        normalHours: nH,
        normalOtHours: noH,
        nightOtHours: niH,
        fridayOtHours: fH,
        holidayOtHours: hH,
        totalHours: totalLineHrs,
        totalPayQAR: linePay,
      });
    }
  }

  // If employee worked hours but rate is missing for any work date => exception (never silently pay 0)
  if (missingDates.length > 0) {
    return {
      ok: false,
      exception: {
        employeeId: employee.id,
        empNo: employee.empNo,
        employeeName: employee.name,
        periodKey,
        timesheetId: approvedSheet.id,
        timesheetStatus: approvedSheet.status,
        code: 'MISSING_RATE',
        missingDates: missingDates.sort(),
        message: `Missing effective hourly rate for ${missingDates.length} work date(s) (${missingDates.slice(0, 3).join(', ')}${missingDates.length > 3 ? '...' : ''}). Excluded from payroll.`,
      },
    };
  }

  // Also check employees with 0 worked hours: if no rate exists on period start, surface missing rate exception
  const effectiveRates = Array.from(rateSet).sort((a, b) => a - b);
  let primaryHourlyRateQAR = effectiveRates[effectiveRates.length - 1] || 0;
  if (workedDateSet.size === 0) {
    const fallbackRate = resolveEmployeeHourlyRateOnDate(employee, periodEnd, rateHistory);
    if (fallbackRate === null) {
      return {
        ok: false,
        exception: {
          employeeId: employee.id,
          empNo: employee.empNo,
          employeeName: employee.name,
          periodKey,
          timesheetId: approvedSheet.id,
          timesheetStatus: approvedSheet.status,
          code: 'MISSING_RATE',
          message: `No hourly rate configured in Employee Directory for ${periodKey}. Excluded from payroll.`,
        },
      };
    }
    primaryHourlyRateQAR = fallbackRate;
  }

  const totalHours = roundHours(normalHours + normalOtHours + nightOtHours + fridayOtHours + holidayOtHours);
  const totalWorkPay = roundQAR(normalPay + normalOtPay + nightOtPay + fridayOtPay + holidayOtPay);

  const manualAdditions: HourlyPayrollManualAdditions = {
    approvedPaidLeave: roundQAR(Math.max(0, Number(params.manualAdditions?.approvedPaidLeave) || 0)),
    allowances: roundQAR(Math.max(0, Number(params.manualAdditions?.allowances) || 0)),
    minWageAdjustment: roundQAR(Math.max(0, Number(params.manualAdditions?.minWageAdjustment) || 0)),
    notes: params.manualAdditions?.notes,
  };
  const totalManualAdditions = roundQAR(
    manualAdditions.approvedPaidLeave + manualAdditions.allowances + manualAdditions.minWageAdjustment
  );
  const grossPay = roundQAR(totalWorkPay + totalManualAdditions);

  const fullMonth = isFullMonthEmployee(employee, periodStart, periodEnd);
  const minWageThresholdQAR = computeMinimumWageThreshold(employee, settings);
  const belowMinimumWage = fullMonth && grossPay < minWageThresholdQAR;
  const minWageShortfallQAR = belowMinimumWage ? roundQAR(minWageThresholdQAR - grossPay) : 0;

  return {
    ok: true,
    result: {
      employeeId: employee.id,
      periodKey,
      timesheetId: approvedSheet.id,
      timesheetStatus: approvedSheet.status,
      workedDays: workedDateSet.size,
      effectiveRates,
      primaryHourlyRateQAR,
      normalHours,
      normalPay,
      normalOtHours,
      normalOtPay,
      nightOtHours,
      nightOtPay,
      fridayOtHours,
      fridayOtPay,
      holidayOtHours,
      holidayOtPay,
      totalHours,
      totalWorkPay,
      manualAdditions,
      totalManualAdditions,
      grossPay,
      isFullMonth: fullMonth,
      minWageThresholdQAR,
      belowMinimumWage,
      minWageShortfallQAR,
      dailyBuckets: Array.from(bucketMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      clientSiteBreakdown: Array.from(clientSiteMap.values())
        .map(({ dateSet: _ds, ...rest }) => rest)
        .sort((a, b) => a.clientName.localeCompare(b.clientName) || a.siteName.localeCompare(b.siteName)),
    },
  };
}

/**
 * Converts a computed HourlyPayrollResult into a PayrollAdjustmentRecord so
 * Payroll Register, Payslips, WPS/SIF Export, and Accounting Posting all use
 * the exact same authoritative figures.
 */
export function mapHourlyResultToAdjustmentRecord(params: {
  employee: Employee;
  month: string;
  year: number;
  result: HourlyPayrollResult;
  stored?: Partial<PayrollAdjustmentRecord>;
  loans?: LoanRecord[];
}): PayrollAdjustmentRecord {
  const { employee, month, year, result, stored, loans = [] } = params;
  const key = `${month}_${year}_${employee.id}`;

  const periodKey = normalizePeriodKeyYYYYMM(month, year);
  const activeLoans = loans.filter(l => l.employeeId === employee.id && l.status === 'Active');
  const getDueInstallment = (loan: LoanRecord) => {
    if (loan.status !== 'Active' || loan.remainingBalance <= 0) return 0;
    if (loan.schedule && loan.schedule.length > 0) {
      const item = loan.schedule.find(
        s => s.payrollMonth === periodKey || s.month === periodKey || s.month === month
      );
      if (item) {
        return item.status === 'Pending' ? Math.min(item.installmentAmount, loan.remainingBalance) : 0;
      }
    }
    return Math.min(loan.monthlyInstallment, loan.remainingBalance);
  };

  const defaultAdv = roundQAR(
    activeLoans
      .filter(l => l.type === 'Salary Advance' || l.type === 'Emergency Advance')
      .reduce((s, l) => s + getDueInstallment(l), 0)
  );
  const defaultLoan = roundQAR(
    activeLoans
      .filter(l => l.type === 'Personal Loan' || l.type === 'Housing Loan')
      .reduce((s, l) => s + getDueInstallment(l), 0)
  );

  const salaryAdvanceRecovery = roundQAR(
    Math.max(0, stored?.salaryAdvanceRecovery !== undefined ? stored.salaryAdvanceRecovery : defaultAdv)
  );
  const loanRecovery = roundQAR(
    Math.max(0, stored?.loanRecovery !== undefined ? stored.loanRecovery : defaultLoan)
  );
  const penaltyDeduction = roundQAR(Math.max(0, Number(stored?.penaltyDeduction) || 0));
  const otherDeduction = roundQAR(Math.max(0, Number(stored?.otherDeduction) || 0));

  const totalOtAmount = roundQAR(
    result.normalOtPay + result.nightOtPay + result.fridayOtPay + result.holidayOtPay
  );
  const totalDeductions = roundQAR(
    salaryAdvanceRecovery + loanRecovery + penaltyDeduction + otherDeduction
  );
  const netSalary = Math.max(0, roundQAR(result.grossPay - totalDeductions));

  const noteParts = [
    `Hourly Payroll (${result.totalHours.toFixed(2)}h, ${result.workedDays}d from ${result.timesheetStatus} timesheet)`,
  ];
  if (result.effectiveRates.length > 1) {
    noteParts.push(`Rates: ${result.effectiveRates.map(r => r.toFixed(2)).join(' / ')} QAR/hr`);
  } else {
    noteParts.push(`Rate: ${result.primaryHourlyRateQAR.toFixed(2)} QAR/hr`);
  }
  if (result.belowMinimumWage) {
    noteParts.push(
      `BELOW MIN WAGE (Threshold QAR ${result.minWageThresholdQAR.toFixed(2)}, Shortfall QAR ${result.minWageShortfallQAR.toFixed(2)})`
    );
  }
  if (stored?.deductionNotes) {
    noteParts.push(stored.deductionNotes);
  }

  return {
    id: key,
    employeeId: employee.id,
    month,
    year,
    payType: 'Hourly',
    hourlyTimesheetId: result.timesheetId,
    hourlyRatesUsed: result.effectiveRates,
    hourlyNormalHours: result.normalHours,
    hourlyNormalPay: result.normalPay,
    hourlyNormalOtHours: result.normalOtHours,
    hourlyNormalOtPay: result.normalOtPay,
    hourlyNightOtHours: result.nightOtHours,
    hourlyNightOtPay: result.nightOtPay,
    hourlyFridayOtHours: result.fridayOtHours,
    hourlyFridayOtPay: result.fridayOtPay,
    hourlyHolidayOtHours: result.holidayOtHours,
    hourlyHolidayOtPay: result.holidayOtPay,
    hourlyTotalHours: result.totalHours,
    hourlyClientSiteBreakdown: result.clientSiteBreakdown,
    manualPaidLeaveAddition: result.manualAdditions.approvedPaidLeave,
    manualAllowanceAddition: result.manualAdditions.allowances,
    minWageAdjustmentAmount: result.manualAdditions.minWageAdjustment,
    manualAdditionNotes: result.manualAdditions.notes,
    belowMinimumWage: result.belowMinimumWage,
    minWageThresholdQAR: result.minWageThresholdQAR,
    minWageShortfallQAR: result.minWageShortfallQAR,
    // Keep Basic = Normal Hours Pay (NEVER monthly salary), and Allowances = manual additions only
    contractualBasicSalary: roundQAR(employee.basicSalary || 0), // Retained strictly for EOSB/Gratuity reference
    basicSalary: result.normalPay,
    earnedBasicSalary: result.normalPay,
    housingAllowance: 0,
    foodAllowance: 0,
    transportAllowance: 0,
    contractualOtherAllowance: 0,
    otherAllowance: result.manualAdditions.allowances,
    otherAllowanceEarned: result.manualAdditions.allowances,
    otherAllowanceDeduction: 0,
    fixedOtAllowance: 0,
    fixedOtEarned: 0,
    fixedOtDeduction: 0,
    otHoursNormal: result.normalOtHours,
    normalOtHours: result.normalOtHours,
    normalOtAmount: result.normalOtPay,
    otHoursSpecial: roundHours(result.nightOtHours + result.fridayOtHours + result.holidayOtHours),
    specialOtHours: roundHours(result.nightOtHours + result.fridayOtHours + result.holidayOtHours),
    specialOtAmount: roundQAR(result.nightOtPay + result.fridayOtPay + result.holidayOtPay),
    otHoursRamadan: 0,
    ramadanOtAmount: 0,
    otAmount: totalOtAmount,
    arrearsAmount: result.manualAdditions.minWageAdjustment,
    arrearsDescription:
      result.manualAdditions.minWageAdjustment > 0 ? 'Minimum Wage Adjustment' : stored?.arrearsDescription,
    leaveSalaryAmount: result.manualAdditions.approvedPaidLeave,
    leaveSalaryDays: stored?.leaveSalaryDays || 0,
    daysPresent: result.workedDays,
    unpaidDays: 0,
    unpaidDeduction: 0,
    gpExpiryDays: 0,
    gpExpiryAllowanceDeduction: 0,
    sickLeaveDays: 0,
    slAllowanceDeduction: 0,
    salaryAdvanceRecovery,
    loanRecovery,
    penaltyDeduction,
    otherDeduction,
    deductionNotes: noteParts.join(' | '),
    grossEarnings: result.grossPay,
    totalEarnings: result.grossPay,
    totalDeductions,
    netSalary,
    netPayable: netSalary,
    status: stored?.status || 'Draft',
    paymentStatus: stored?.paymentStatus || 'Draft',
    paymentDate: stored?.paymentDate,
  };
}
