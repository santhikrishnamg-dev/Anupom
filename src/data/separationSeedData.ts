import { 
  SeparationRequest, 
  DepartmentalClearanceForm, 
  SeparationSettlement, 
  Employee, 
  CompanyProfile, 
  DCFDepartment
} from '../types';
import { calculateEOSBLiabilityDetails, EOSBCalculationResult, isAnupomSponsor } from '../utils/eosbCalculator';
import { daysInCalendarMonth, getQatarTodayISO, parseISODateParts, roundQAR } from '../utils/qatarDateMoney';

/**
 * Generates an initial Departmental Clearance Form (DCF) with the 5 required departments.
 */
export function generateInitialDCF(
  emp: Employee,
  dcfNumber: string,
  lastWorkingDay: string
): DepartmentalClearanceForm {
  return {
    dcfNumber,
    generatedDate: getQatarTodayISO(),
    employeeId: emp.id,
    empNo: emp.empNo,
    employeeName: emp.name,
    designation: emp.designation,
    department: emp.department,
    project: emp.project || 'General Site Operations',
    lastWorkingDay,
    allCleared: false,
    rows: {
      'Site': {
        department: 'Site',
        departmentLabel: 'Site Operations & Project Management',
        status: 'Pending',
        remarks: 'Pending site handover, project drawings, safety gear, and site keys return.',
        checklist: [
          { id: 'site-1', label: 'Return of site gate access passes & security ID cards', checked: false },
          { id: 'site-2', label: 'Handover of project drawings, specs, submittals & site files', checked: false },
          { id: 'site-3', label: 'Surrender of site lockbox / container / office keys', checked: false },
          { id: 'site-4', label: 'Return of safety equipment, PPE, harness & handheld radios', checked: false },
          { id: 'site-5', label: 'Daily site logbook & handover report countersigned by Site Engineer', checked: false }
        ]
      },
      'Store/Assets': {
        department: 'Store/Assets',
        departmentLabel: 'Central Warehouse & Asset Register',
        status: 'Pending',
        remarks: 'Pending company vehicle inspection, power tools and asset register sign-off.',
        checklist: [
          { id: 'store-1', label: 'Company vehicle handover, key return & physical inspection report', checked: false },
          { id: 'store-2', label: 'Power tools, test instruments & machine accessories surrendered', checked: false },
          { id: 'store-3', label: 'Company uniform, winter jackets & specialized gear returned', checked: false },
          { id: 'store-4', label: 'No missing materials or pending gate passes in Store ledger', checked: false }
        ]
      },
      'IT': {
        department: 'IT',
        departmentLabel: 'IT & Digital Systems',
        status: 'Pending',
        remarks: 'Pending email suspension, ERP login disabling, and hardware return.',
        checklist: [
          { id: 'it-1', label: 'Company Google Workspace / email account deactivated & archived', checked: false },
          { id: 'it-2', label: 'Human Resources, ERP, fingerprint biometric scanner ID access disabled', checked: false },
          { id: 'it-3', label: 'Company laptop, tablet, charger & accessories surrendered', checked: false },
          { id: 'it-4', label: 'Corporate mobile phone & Ooredoo/Vodafone SIM card returned', checked: false }
        ]
      },
      'Accounts': {
        department: 'Accounts',
        departmentLabel: 'Accounts & Finance Department',
        status: 'Pending',
        remarks: 'Pending petty cash statement reconciliation and staff loan verification.',
        checklist: [
          { id: 'acc-1', label: 'Petty cash advance statements fully cleared & receipts verified', checked: false },
          { id: 'acc-2', label: 'Corporate credit card returned & bank credit limit cancelled', checked: false },
          { id: 'acc-3', label: 'Staff personal loan / salary advance balance computed for deduction', checked: false },
          { id: 'acc-4', label: 'Fuel card (Woqod) returned & final odometer reading verified', checked: false }
        ]
      },
      'HR': {
        department: 'HR',
        departmentLabel: 'Human Resources & Administration',
        status: 'Pending',
        remarks: 'Pending QID exit permit verification, health insurance cancellation, and personnel archive.',
        checklist: [
          { id: 'hr-1', label: 'Resignation acceptance / termination notice served & signed', checked: false },
          { id: 'hr-2', label: 'QID return / MOI Exit Permit or Sponsorship Transfer NOC prepared', checked: false },
          { id: 'hr-3', label: 'Hamad Medical / Private Health Insurance policy cancelled', checked: false },
          { id: 'hr-4', label: 'Labour Department contract termination file archived', checked: false }
        ]
      }
    }
  };
}

/**
 * Calculates Qatar Labour Law Article 54 & 79 Final Settlement.
 * Uses EOSB Gratuity Engine calculation details so Gratuity and Accrued Leave Encashment match 1:1.
 */
export function calculateSeparationSettlement(
  emp: Employee,
  lastWorkingDay: string,
  companyProfile?: CompanyProfile | null,
  unutilizedLeaveDays?: number,
  pendingSalaryDays?: number,
  options?: {
    eosbDetails?: EOSBCalculationResult;
    loansDeduction?: number;
  }
): SeparationSettlement {
  const precomputed = options?.eosbDetails;
  const leaveDays = Math.max(
    0,
    unutilizedLeaveDays !== undefined
      ? unutilizedLeaveDays
      : (precomputed?.leaveDaysAccrued ?? emp.leaveBalance?.annual ?? 0)
  );

  const lwdParts = parseISODateParts(lastWorkingDay);
  const resolvedPendingSalaryDays = pendingSalaryDays !== undefined
    ? Math.max(0, pendingSalaryDays)
    : (lwdParts ? Math.min(lwdParts.day, daysInCalendarMonth(lwdParts.year, lwdParts.month)) : 0);

  const eosbDetails = precomputed || calculateEOSBLiabilityDetails(emp, lastWorkingDay, companyProfile, leaveDays);

  const basicSalary = Math.max(0, emp.basicSalary || 0);
  const grossSalary = Math.max(
    0,
    emp.grossSalary || (basicSalary + (emp.housingAllowance || 0) + (emp.foodAllowance || 0) + (emp.transportAllowance || 0) + (emp.otherAllowance || 0))
  );
  const dailyBasic = eosbDetails.dailyBasicSalary || (basicSalary > 0 ? roundQAR(basicSalary / 30) : 0);

  // Pending current month salary follows Qatar gross/30 daily basis matching FullAndFinalSettlementView
  const pendingSalaryAmount = roundQAR((grossSalary * resolvedPendingSalaryDays) / 30);

  // Repatriation flight ticket as per Qatar Labour Law (if applicable)
  const airTicketRepatriation = isAnupomSponsor(emp, companyProfile) ? 1200 : 0;

  const leaveSalaryAmount = eosbDetails.isEligible
    ? (precomputed && unutilizedLeaveDays === undefined
        ? eosbDetails.leaveSalaryAccruedQAR
        : roundQAR((basicSalary * leaveDays) / 30))
    : 0;

  const totalGross = roundQAR(eosbDetails.totalGratuityQAR + leaveSalaryAmount + pendingSalaryAmount + airTicketRepatriation);
  
  const deductionsAdvance = 0;
  const deductionsLoan = Math.max(0, roundQAR(options?.loansDeduction || 0));
  const deductionsAssetDamage = 0;
  const deductionsOther = 0;
  const totalDeductions = roundQAR(deductionsAdvance + deductionsLoan + deductionsAssetDamage + deductionsOther);

  const netPayable = Math.max(0, roundQAR(totalGross - totalDeductions));

  return {
    isLocked: true, // MUST remain locked until GM/Accounts workflow gate clears
    basicSalary,
    grossSalary,
    serviceDays: eosbDetails.serviceDays,
    serviceYearsFormatted: eosbDetails.serviceYearsFormatted,
    completedYearsDecimal: eosbDetails.totalYearsDecimal,
    dailyBasicSalary: dailyBasic,
    gratuityDays: eosbDetails.gratuityDays,
    gratuityAmount: eosbDetails.totalGratuityQAR,
    unutilizedLeaveDays: leaveDays,
    leaveSalaryAmount,
    pendingSalaryDays: resolvedPendingSalaryDays,
    pendingSalaryAmount,
    noticePeriodPay: 0,
    airTicketRepatriation,
    otherAdditions: 0,
    totalGrossSettlement: totalGross,
    deductionsAdvance,
    deductionsLoan,
    deductionsAssetDamage,
    deductionsOther,
    totalDeductions,
    netPayable,
    settlementStatus: 'Locked',
    calculationBasisDate: lastWorkingDay,
    isManuallyAdjusted: false
  };
}

/**
 * Initial separation requests: Cleared sample data as requested.
 */
export const INITIAL_SEPARATION_REQUESTS: SeparationRequest[] = [];
