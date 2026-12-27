import { LeaveSalarySettlement } from '../types';

export interface KPIStats {
  totalActiveHeadcount: number;
  totalEmployees: number;
  onLeaveToday: number;
  expiringIn30Days: number;
  wpsCompliancePct: number;
  openPositionsCount: number;
  pendingEOSBSettlements: number;
}

export interface DepartmentHeadcount {
  name: string;
  count: number;
  color: string;
  percentage: number;
}

export interface MonthlyHeadcountTrend {
  month: string;
  joiners: number;
  exits: number;
  netHeadcount: number;
}

export interface NationalityDistribution {
  nationality: string;
  count: number;
  percentage: number;
}

export interface TenureBucket {
  bucket: string;
  description: string;
  count: number;
  percentage: number;
  avgWage: number;
  eosbRule: string;
}

export interface OvertimeDeptData {
  department: string;
  regularOTHours: number; // 1.25x
  holidayOTHours: number; // 1.50x
  totalCost: number;
}

export interface LeaveDeptBalance {
  department: string;
  entitledDays: number;
  takenDays: number;
  remainingDays: number;
  emergencyDays: number;
}

export interface UpcomingLeaveItem {
  id: string;
  empNo: string;
  employeeName: string;
  department: string;
  designation: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  status: string;
}

export interface MonthlyPayrollTrend {
  month: string;
  basicSalary: number;
  allowances: number;
  overtimePay: number;
  totalPayroll: number;
}

export interface GradeSalaryDist {
  grade: string;
  title: string;
  employeeCount: number;
  avgSalary: number;
  minSalary: number;
  maxSalary: number;
}

export interface DocumentExpiryRecord {
  id: string;
  empNo: string;
  employeeName: string;
  department: string;
  docType: 'QID' | 'Passport' | 'Work Permit' | 'Health Card';
  docNumber: string;
  expiryDate: string;
  daysRemaining: number;
  status: 'Expired' | 'Critical (<30d)' | 'Warning (30-60d)' | 'Valid (>60d)';
}

export interface ContractStage {
  stage: string;
  count: number;
  description: string;
}

export interface ProbationRecord {
  id: string;
  empNo: string;
  employeeName: string;
  department: string;
  designation: string;
  doj: string;
  probationEndDate: string;
  daysRemaining: number;
  evaluationStatus: 'Pending Manager Review' | 'Passed' | 'Under Observation';
}

export interface OpenPosition {
  id: string;
  title: string;
  department: string;
  grade: string;
  vacancies: number;
  daysOpen: number;
  hiringManager: string;
  urgency: 'High' | 'Medium' | 'Normal';
}

export interface OnboardingTask {
  id: string;
  empName: string;
  designation: string;
  doj: string;
  tasksCompleted: number;
  totalTasks: number;
  currentStep: string;
}

export interface DepartmentAppraisal {
  department: string;
  totalStaff: number;
  completed: number;
  inProgress: number;
  completionRate: number;
}

export interface TrainingCourse {
  courseName: string;
  category: string;
  plannedHours: number;
  completedHours: number;
  attendeesCount: number;
}

export interface DisciplinaryCase {
  caseId: string;
  employeeName: string;
  empNo: string;
  department: string;
  issueType: 'Unexcused Absence' | 'Safety Violation' | 'Insubordination' | 'Grievance';
  dateReported: string;
  investigatingOfficer: string;
  status: 'Under Investigation' | 'Warning Issued' | 'Resolved' | 'Escalated to MOL';
}

export interface EOSBSettlement {
  id: string;
  employeeName: string;
  empNo: string;
  department: string;
  reason: 'Resignation' | 'Contract Completion' | 'Termination';
  yearsOfService: number;
  basicSalary: number;
  estimatedSettlementQAR: number;
  status: 'Drafting' | 'HR Review' | 'Finance Approved' | 'Disbursed';
}

export interface MonthlyAttritionMetric {
  month: string;
  quarter: string;
  avgHeadcount: number;
  joiners: number;
  voluntaryExits: number;
  involuntaryExits: number;
  totalExits: number;
  attritionRatePct: number;
  retentionRatePct: number;
}

export interface DepartmentAttritionMetric {
  department: string;
  headcount: number;
  exits: number;
  attritionRatePct: number;
  color: string;
}

export interface AttritionReasonItem {
  reason: string;
  category: 'Voluntary' | 'Involuntary' | 'Other';
  count: number;
  percentage: number;
  color: string;
}

export interface TenureAtExitItem {
  tenureRange: string;
  label: string;
  count: number;
  percentage: number;
  riskFactor: 'High Risk (Early Exit)' | 'Medium Risk' | 'Natural Lifecycle';
}

export interface HistoricalExitRecord {
  id: string;
  empNo: string;
  employeeName: string;
  department: string;
  designation: string;
  category: string;
  doj: string;
  lastWorkingDay: string;
  tenureYears: number;
  exitType: 'Voluntary (Resignation)' | 'Involuntary (Contract End)' | 'Involuntary (Termination)' | 'Health / Repatriation';
  exitReason: string;
  settlementQAR: number;
  eosbSettlementQAR?: number;
  clearanceStatus: 'Completed' | 'Pending Final Audit' | 'WPS Settled';
}

export const hrmisMonthlyAttritionData: MonthlyAttritionMetric[] = [];

export const hrmisDepartmentAttritionData: DepartmentAttritionMetric[] = [];

export const hrmisAttritionReasonsData: AttritionReasonItem[] = [];

export const hrmisTenureAtExitData: TenureAtExitItem[] = [];

export const hrmisHistoricalExitRecords: HistoricalExitRecord[] = [];

export const hrmisMockHeadcountTrend: MonthlyHeadcountTrend[] = [];

export const hrmisPayrollTrendData: MonthlyPayrollTrend[] = [];

export const hrmisSalaryGradesData: GradeSalaryDist[] = [];

export const hrmisRecruitmentFunnelData: Array<{ stage: string; count: number; fill: string }> = [];

export const hrmisOpenPositionsData: OpenPosition[] = [];

export const hrmisOnboardingData: OnboardingTask[] = [];

export const hrmisAppraisalData: DepartmentAppraisal[] = [];

export const hrmisTrainingData: TrainingCourse[] = [];

export const hrmisDisciplinaryData: DisciplinaryCase[] = [];

export const hrmisEOSBSettlementsData: EOSBSettlement[] = [];

export interface HRPerformanceSummary {
  currentHeadcount: number;
  headcountTarget: number;
  headcountCapacityPct: number;
  headcountYoYGrowthPct: number;
  activeLeaveCount: number;
  activeLeavePercentage: number;
  optimalLeaveThresholdPct: number;
  monthlyAbsenteeismRatePct: number;
  avgTimeToOnboardDays: number;
  targetTimeToOnboardDays: number;
  onboardingSatisfactionScore: number;
  probation90DayRetentionPct: number;
  hrSlaResolutionHours: number;
  trainingHoursDeliveredYTD: number;
}

export interface MonthlyHRPerformanceTrend {
  month: string;
  headcount: number;
  activeLeavePct: number;
  avgTimeToOnboardDays: number;
  onboardingTargetDays: number;
  optimalLeaveCapPct: number;
  joinersCount: number;
  slaResolutionPct: number;
}

export interface OnboardingStageBreakdown {
  stage: string;
  category: 'Recruitment' | 'Statutory Qatar MOI' | 'Medical & QID' | 'Site Readiness';
  avgDays: number;
  targetDays: number;
  efficiencyRating: 'Fast' | 'Optimal' | 'Requires Attention';
  responsibleParty: string;
}

export interface ActiveLeaveCategoryMetric {
  leaveType: string;
  activeCount: number;
  percentage: number;
  qatarLabourArticle: string;
  color: string;
}

export interface DepartmentHRMetrics {
  department: string;
  headcount: number;
  activeLeavePct: number;
  avgTimeToOnboardDays: number;
  appraisalAvgScore: number;
  retentionRatePct: number;
  color: string;
}

export const hrmisPerformanceSummary: HRPerformanceSummary = {
  currentHeadcount: 0,
  headcountTarget: 0,
  headcountCapacityPct: 0,
  headcountYoYGrowthPct: 0,
  activeLeaveCount: 0,
  activeLeavePercentage: 0,
  optimalLeaveThresholdPct: 0,
  monthlyAbsenteeismRatePct: 0,
  avgTimeToOnboardDays: 0,
  targetTimeToOnboardDays: 0,
  onboardingSatisfactionScore: 0,
  probation90DayRetentionPct: 0,
  hrSlaResolutionHours: 0,
  trainingHoursDeliveredYTD: 0
};

export const hrmisMonthlyPerformanceTrends: MonthlyHRPerformanceTrend[] = [];

export const hrmisOnboardingStagesData: OnboardingStageBreakdown[] = [];

export const hrmisActiveLeaveDistribution: ActiveLeaveCategoryMetric[] = [];

export const hrmisDepartmentMetricsData: DepartmentHRMetrics[] = [];

export const initialLeaveSalarySettlements: LeaveSalarySettlement[] = [];
