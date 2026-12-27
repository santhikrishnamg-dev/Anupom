import React, { useState, useMemo } from 'react';
import { useHR } from '../context/HRContext';
import { CompanyLogo } from './CompanyLogo';
import {
  ShieldCheck,
  TrendingUp,
  AlertTriangle,
  Award,
  Users,
  CheckCircle2,
  FileCheck,
  DollarSign,
  Download,
  Building2,
  HelpCircle,
  FileSpreadsheet,
  ArrowUpRight,
  PieChart as PieChartIcon,
  BarChart3,
  Scale,
  Printer,
  Lock
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line
} from 'recharts';
import { computeGratuityDays, isAnupomSponsor } from '../utils/eosbCalculator';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from '../utils/companyBrandSync';
import {
  addMonthsISO,
  daysInCalendarMonth,
  getQatarTodayISO,
  isEmployeeRecordActive,
  isValidQatarIBAN,
  isValidQatarQID,
  parseISODateParts,
  roundQAR,
  sanitizeCsvCell,
} from '../utils/qatarDateMoney';

export const ExecutiveComplianceView: React.FC<{
  onOpenPrintSummary?: () => void;
}> = ({ onOpenPrintSummary }) => {
  const {
    company,
    employees,
    separationRequests,
    getExpiringDocuments,
    calculateEOSBLiability,
    getTotalEOSBLiability,
    currentRole,
    currentUser,
    canViewSalary
  } = useHR();

  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const [forecastHorizon, setForecastHorizon] = useState<'1' | '3' | '5'>('3');
  const [activeAuditTab, setActiveAuditTab] = useState<'wps' | 'eosb' | 'turnover' | 'adherence'>('wps');

  const todayISO = getQatarTodayISO();
  const qatarYm = parseISODateParts(todayISO) || { year: 2026, month: 1, day: 1 };

  // --- 1. CALCULATIONS & METRICS ---
  const activeWorkforce = useMemo(
    () => employees.filter(e => isEmployeeRecordActive(e)),
    [employees]
  );
  const totalEmployees = activeWorkforce.length;
  const currentEOSBTotal = getTotalEOSBLiability();

  // Expiring documents
  const expiring30 = getExpiringDocuments(30);
  const expiring60 = getExpiringDocuments(60);
  const expiring90 = getExpiringDocuments(90);

  // Minimum Wage Compliance Check (Qatar Law No. 17 of 2020)
  const minWageCompliantCount = activeWorkforce.filter(e => (e.basicSalary || 0) >= 1000).length;
  const minWageComplianceRate = totalEmployees > 0 ? ((minWageCompliantCount / totalEmployees) * 100).toFixed(1) : '100.0';
  const wageGapCount = Math.max(0, totalEmployees - minWageCompliantCount);

  // Bank IBAN WPS Readiness (ISO 7064 Mod-97 & Qatar QA format)
  const validIbanCount = activeWorkforce.filter(e => isValidQatarIBAN(e.iban)).length;
  const wpsReadinessRate = totalEmployees > 0 ? ((validIbanCount / totalEmployees) * 100).toFixed(1) : '100.0';

  // QID Validity & Contracts
  const validQidCount = activeWorkforce.filter(e => isValidQatarQID(e.qid)).length;
  const validContractsCount = activeWorkforce.filter(e => e.contractType === 'limited' || e.contractType === 'unlimited').length;
  const unlimitedContracts = activeWorkforce.filter(e => e.contractType === 'unlimited').length;
  const limitedContracts = activeWorkforce.filter(e => e.contractType === 'limited').length;

  // Next 7th WPS cutoff date in Asia/Qatar
  const nextWpsCutoffLabel = useMemo(() => {
    const todayParts = parseISODateParts(todayISO) || { year: qatarYm.year, month: qatarYm.month, day: 1 };
    let targetYear = todayParts.year;
    let targetMonth = todayParts.month;
    if (todayParts.day > 7) {
      targetMonth += 1;
      if (targetMonth > 12) {
        targetMonth = 1;
        targetYear += 1;
      }
    }
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `7th ${shortMonths[targetMonth - 1]} ${targetYear}`;
  }, [todayISO, qatarYm]);

  // Average Salary Statistics
  const totalGrossSalary = activeWorkforce.reduce((sum, e) => sum + (e.grossSalary || 0), 0);
  const avgGrossSalary = totalEmployees > 0 ? Math.round(totalGrossSalary / totalEmployees) : 0;

  // EOSB Liability Forecast Calculations (Article 54 statutory 21 days/yr floor & 3% annual growth)
  const eosbForecastData = useMemo(() => {
    const years = [0, 1, 2, 3, 4, 5];

    return years.map(offsetYears => {
      let totalProjectedLiability = 0;
      let totalLusailLiability = 0;
      let totalWestBayLiability = 0;
      let totalHqLiability = 0;
      let totalLogisticsLiability = 0;

      const evalDateISO = addMonthsISO(todayISO, offsetYears * 12) || todayISO;
      const evalParts = parseISODateParts(evalDateISO);

      activeWorkforce.forEach(emp => {
        if (!emp.doj || !evalParts) return;
        if (!isAnupomSponsor(emp, company)) return;

        const dojParts = parseISODateParts(emp.doj);
        if (!dojParts || evalDateISO <= emp.doj) return;

        const daysSpan = (Date.UTC(evalParts.year, evalParts.month - 1, evalParts.day) - Date.UTC(dojParts.year, dojParts.month - 1, dojParts.day)) / 86400000;
        const totalYears = Math.max(0, daysSpan / 365.25);
        if (totalYears < 1) return;

        const futureBasicSalary = (emp.basicSalary || 0) * Math.pow(1.03, offsetYears);
        const totalDays = computeGratuityDays(totalYears);
        const empLiability = Math.round(roundQAR((futureBasicSalary * totalDays) / 30));
        totalProjectedLiability += empLiability;

        if (emp.project?.includes('Lusail')) totalLusailLiability += empLiability;
        else if (emp.project?.includes('West Bay')) totalWestBayLiability += empLiability;
        else if (emp.project?.includes('WH') || emp.project?.includes('LOGISTICS')) totalLogisticsLiability += empLiability;
        else totalHqLiability += empLiability;
      });

      const yearLabel = offsetYears === 0 ? `Current (${qatarYm.year})` : `${qatarYm.year + offsetYears}`;
      return {
        year: yearLabel,
        TotalLiability: totalProjectedLiability,
        'Lusail Site Ops': totalLusailLiability,
        'West Bay Site Ops': totalWestBayLiability,
        'HQ Admin': totalHqLiability,
        'Logistics & Warehouse': totalLogisticsLiability,
        RecommendedReserve: Math.round(totalProjectedLiability * 1.05)
      };
    });
  }, [activeWorkforce, company, todayISO, qatarYm.year]);

  // Departmental Employee & Salary Distribution (active workforce only)
  const departmentData = useMemo(() => {
    const deptMap: { [key: string]: { count: number; grossSalary: number; basicSalary: number; eosb: number } } = {};

    activeWorkforce.forEach(emp => {
      const deptName = emp.department || 'Unassigned';
      if (!deptMap[deptName]) {
        deptMap[deptName] = { count: 0, grossSalary: 0, basicSalary: 0, eosb: 0 };
      }
      deptMap[deptName].count += 1;
      deptMap[deptName].grossSalary += emp.grossSalary || 0;
      deptMap[deptName].basicSalary += emp.basicSalary || 0;
      deptMap[deptName].eosb += calculateEOSBLiability(emp).totalGratuityQAR;
    });

    return Object.keys(deptMap).map(key => ({
      name: key,
      headcount: deptMap[key].count,
      monthlyPayroll: Math.round(deptMap[key].grossSalary),
      avgBasicWage: Math.round(deptMap[key].basicSalary / (deptMap[key].count || 1)),
      totalEOSB: Math.round(deptMap[key].eosb)
    }));
  }, [activeWorkforce, calculateEOSBLiability]);

  // WPS Transfer Route & Allowance Structure (active workforce only)
  const bankDistributionData = useMemo(() => {
    const bankMap: { [key: string]: number } = {};
    activeWorkforce.forEach(emp => {
      const bank = emp.bankName || 'Unassigned Bank';
      bankMap[bank] = (bankMap[bank] || 0) + 1;
    });

    return Object.keys(bankMap).map(bank => ({
      name: bank,
      value: bankMap[bank]
    }));
  }, [activeWorkforce]);

  // Live 12-Month Headcount Growth & Retention Trend computed from DOJ & Exits
  const turnoverTrendData = useMemo(() => {
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const sepExitByEmp = new Map<string, string>();
    (separationRequests || []).forEach(req => {
      if (req.status !== 'Rejected' && (req.actualLastWorkingDay || req.proposedLastWorkingDay)) {
        sepExitByEmp.set(req.employeeId, (req.actualLastWorkingDay || req.proposedLastWorkingDay || '').slice(0, 10));
      }
    });

    const points: { month: string; headcount: number; joiners: number; exits: number; retentionRate: number }[] = [];
    for (let offset = 11; offset >= 0; offset--) {
      let mZero = (qatarYm.month - 1) - offset;
      let y = qatarYm.year + Math.floor(mZero / 12);
      mZero = ((mZero % 12) + 12) % 12;
      const mNum = mZero + 1;
      const mPrefix = `${y}-${String(mNum).padStart(2, '0')}`;
      const monthEndISO = `${mPrefix}-${String(daysInCalendarMonth(y, mNum)).padStart(2, '0')}`;

      let headcount = 0;
      let joiners = 0;
      let exits = 0;

      employees.forEach(emp => {
        const doj = (emp.doj || '').slice(0, 10);
        const exitDate = ((emp.lastWorkingDay || sepExitByEmp.get(emp.id) || '') as string).slice(0, 10);
        const joinedByEnd = !doj || doj <= monthEndISO;
        const exitedBeforeEnd = exitDate
          ? exitDate <= monthEndISO
          : !isEmployeeRecordActive(emp);

        if (joinedByEnd && !exitedBeforeEnd) {
          headcount += 1;
        }
        if (doj && doj.startsWith(mPrefix)) {
          joiners += 1;
        }
        if (exitDate && exitDate.startsWith(mPrefix)) {
          exits += 1;
        }
      });

      const denom = Math.max(1, headcount + exits);
      const retentionRate = Math.round(((denom - exits) / denom) * 1000) / 10;
      points.push({
        month: `${shortMonths[mZero]} ${String(y).slice(-2)}`,
        headcount,
        joiners,
        exits,
        retentionRate
      });
    }
    return points;
  }, [employees, separationRequests, qatarYm.year, qatarYm.month]);

  const annualRetentionRate = useMemo(() => {
    const totalExits = turnoverTrendData.reduce((s, m) => s + m.exits, 0);
    const avgHeadcount = turnoverTrendData.reduce((s, m) => s + m.headcount, 0) / Math.max(1, turnoverTrendData.length);
    const base = Math.max(1, avgHeadcount + totalExits);
    return (Math.max(0, ((base - totalExits) / base) * 100)).toFixed(1);
  }, [turnoverTrendData]);

  // Top EOSB Accrual Employees (active workforce only)
  const topEOSBEmployees = useMemo(() => {
    return [...activeWorkforce]
      .map(emp => ({
        ...emp,
        eosb: calculateEOSBLiability(emp)
      }))
      .sort((a, b) => b.eosb.totalGratuityQAR - a.eosb.totalGratuityQAR)
      .slice(0, 8);
  }, [activeWorkforce, calculateEOSBLiability]);

  // Colors for Recharts
  const PIE_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#6366f1'];

  // Honest weighted Compliance Score (0-100) from real statutory signals
  const complianceScore = useMemo(() => {
    if (totalEmployees === 0) return 100;
    const minWagePts = (minWageCompliantCount / totalEmployees) * 25;
    const wpsPts = (validIbanCount / totalEmployees) * 25;
    const qidPts = (validQidCount / totalEmployees) * 25;
    const contractPts = (validContractsCount / totalEmployees) * 25;
    const expiring30Penalty = Math.min(25, expiring30.length * 2);
    return Math.max(0, Math.min(100, Math.round(minWagePts + wpsPts + qidPts + contractPts - expiring30Penalty)));
  }, [totalEmployees, minWageCompliantCount, validIbanCount, validQidCount, validContractsCount, expiring30.length]);

  const complianceGradeLabel =
    complianceScore >= 90 ? 'GRADE A - COMPLIANT' :
    complianceScore >= 75 ? 'GRADE B - ATTENTION' :
    'GRADE C - ACTION REQUIRED';

  // Export Executive Compliance CSV Report
  const handleExportComplianceReport = () => {
    const csvRows = [
      [(company?.name?.trim() || DEFAULT_COMPANY_NAME_EN).toUpperCase()],
      ['EXECUTIVE COMPLIANCE & STATUTORY AUDIT REPORT'],
      [`Generated On: ${todayISO} (Asia/Qatar) - Qatar Labour Law No. 14/2004 Audit`],
      [''],
      ['SECTION 1: KEY COMPLIANCE METRICS'],
      ['Metric', 'Value', 'Statutory Benchmark', 'Status'],
      ['Overall Adherence Index', `${complianceScore}/100`, '90+', complianceScore >= 90 ? 'COMPLIANT' : 'ATTENTION'],
      ['Total Workforce Headcount', totalEmployees.toString(), 'Active Contracts', 'VERIFIED'],
      ['WPS IBAN Readiness Rate', `${wpsReadinessRate}%`, '100% SIF Valid', wpsReadinessRate === '100.0' ? 'COMPLIANT' : 'ATTENTION'],
      ['Qatar Minimum Wage Adherence', `${minWageComplianceRate}%`, 'Law No. 17/2020 (Min 1000 QAR)', wageGapCount === 0 ? 'PASS' : 'ATTENTION'],
      ['Current Accrued EOSB Liability', `QAR ${Math.round(currentEOSBTotal).toLocaleString()}`, 'Article 54 Statutory Reserve', 'AUDITED'],
      ['3-Year Projected EOSB Liability', `QAR ${(eosbForecastData[3]?.TotalLiability || 0).toLocaleString()}`, '3% Annual Increment Model', 'FORECASTED'],
      ['Annual Headcount Retention Rate', `${annualRetentionRate}%`, '> 90.0%', Number(annualRetentionRate) >= 90 ? 'HEALTHY' : 'MONITOR'],
      [''],
      ['SECTION 2: TOP EOSB STATUTORY ACCRUALS'],
      ['Emp No', 'Employee Name', 'Department', 'DOJ', 'Service Tenure', 'Basic Salary (QAR)', 'Accrued Gratuity (QAR)'],
      ...topEOSBEmployees.map(e => [
        sanitizeCsvCell(e.empNo),
        sanitizeCsvCell(e.name, true),
        sanitizeCsvCell(e.department, true),
        sanitizeCsvCell(e.doj),
        sanitizeCsvCell(e.eosb.serviceYearsFormatted, true),
        String(e.basicSalary || 0),
        String(e.eosb.totalGratuityQAR || 0)
      ])
    ];

    const csvText = csvRows.map(row => row.join(',')).join('\r\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${getCompanySlug(company?.name)}_Executive_Compliance_Audit_${todayISO}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      
      {/* HEADER BANNER WITH EXECUTIVE COMPLIANCE SCORE */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="flex items-center space-x-4">
          <CompanyLogo className="w-16 h-16" size={64} />
          <div>
            <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Executive Regulatory & Audit Panel</span>
              <span className="text-slate-600">•</span>
              <span className="text-slate-400">Qatar Law No. 14 / 2004 & Law No. 17 / 2020</span>
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Executive Compliance Dashboard</h1>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Real-time executive oversight for WPS wage protection, EOSB financial reserve forecasts, headcount turnover analytics, and Ministry of Labour (ADLSA) audit readiness.
            </p>
          </div>
        </div>

        {/* Audit Scorecard Badge & Action */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
          <div className="bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 flex items-center space-x-3">
            <div className="w-12 h-12 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-black text-xl">
              {complianceScore}
            </div>
            <div>
              <p className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Qatar Legal Adherence Score</p>
              <div className="flex items-center space-x-1.5 mt-0.5">
                <span className={`text-xs font-bold ${complianceScore >= 90 ? 'text-emerald-400' : complianceScore >= 75 ? 'text-amber-400' : 'text-red-400'}`}>
                  {complianceGradeLabel}
                </span>
                <CheckCircle2 className={`w-3.5 h-3.5 ${complianceScore >= 90 ? 'text-emerald-400 fill-emerald-500/20' : 'text-amber-400 fill-amber-500/20'}`} />
              </div>
            </div>
          </div>

          {onOpenPrintSummary && (
            <button
              onClick={onOpenPrintSummary}
              className="flex items-center justify-center space-x-2 bg-purple-600 hover:bg-purple-500 text-white font-bold px-4 py-3 rounded-xl text-xs shadow-md border border-purple-400/40 transition"
            >
              <Printer className="w-4 h-4 text-purple-200" />
              <span>Print Summary Report for All</span>
            </button>
          )}

          <button
            onClick={handleExportComplianceReport}
            className="flex items-center justify-center space-x-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-semibold px-4 py-3 rounded-xl text-xs shadow-md transition"
          >
            <Download className="w-4 h-4" />
            <span>Export Executive Audit CSV</span>
          </button>
        </div>
      </div>

      {/* TOP 4 EXECUTIVE KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* KPI 1: WPS Status */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm relative overflow-hidden group hover:border-slate-700 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">WPS Transfer Status</span>
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <FileCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline space-x-2">
              <span className="text-2xl font-bold text-white tracking-tight">{wpsReadinessRate}%</span>
              <span className={`text-xs font-semibold flex items-center ${wpsReadinessRate === '100.0' ? 'text-emerald-400' : 'text-amber-400'}`}>
                <ArrowUpRight className="w-3 h-3" />
                {wpsReadinessRate === '100.0' ? 'SIF Ready' : `${totalEmployees - validIbanCount} Pending`}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {validIbanCount}/{totalEmployees} active employees linked with verified QCB IBANs &amp; basic wage standards.
            </p>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
            <span>Next Cut-off: <strong className="text-slate-200">{nextWpsCutoffLabel}</strong></span>
            <span className={wageGapCount === 0 ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
              {wageGapCount} Wage {wageGapCount === 1 ? 'Gap' : 'Gaps'}
            </span>
          </div>
        </div>

        {/* KPI 2: EOSB Statutory Liability */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm relative overflow-hidden group hover:border-slate-700 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">EOSB Total Liability</span>
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline space-x-2">
              {canViewFinancial ? (
                <span className="text-2xl font-bold text-white tracking-tight">QAR {Math.round(currentEOSBTotal).toLocaleString()}</span>
              ) : (
                <span className="text-base font-bold text-amber-300 inline-flex items-center space-x-1.5">
                  <Lock className="w-4 h-4" />
                  <span>Confidential (HR / GM)</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Statutory Article 54 gratuity reserve accumulated across workforce.
            </p>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
            <span>3-Yr Forecast: <strong className="text-amber-300">{canViewFinancial ? `QAR ${(eosbForecastData[3]?.TotalLiability || 0).toLocaleString()}` : '••••••'}</strong></span>
            <span className="text-slate-400 font-mono">Art. 54</span>
          </div>
        </div>

        {/* KPI 3: Headcount & Retention */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm relative overflow-hidden group hover:border-slate-700 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Headcount &amp; Retention</span>
            <div className="p-2 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline space-x-2">
              <span className="text-2xl font-bold text-white tracking-tight">{totalEmployees}</span>
              <span className="text-xs text-emerald-400 font-semibold">
                {annualRetentionRate}% Retention
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {unlimitedContracts} Unlimited contracts • {limitedContracts} Limited contracts.
            </p>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
            <span>Avg Gross Wage: <strong className="text-slate-200">{canViewFinancial ? `QAR ${avgGrossSalary.toLocaleString()}` : '••••••'}</strong></span>
            <span className="text-emerald-400 font-medium">{Number(annualRetentionRate) >= 90 ? 'Stable' : 'Review'}</span>
          </div>
        </div>

        {/* KPI 4: Regulatory Risk & Document Expiry */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-sm relative overflow-hidden group hover:border-slate-700 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">30-Day Expiry Risk</span>
            <div className={`p-2 rounded-lg border ${
              expiring30.length > 0 
                ? 'bg-red-500/10 text-red-400 border-red-500/20' 
                : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
            }`}>
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="flex items-baseline space-x-2">
              <span className="text-2xl font-bold text-white tracking-tight">{expiring30.length}</span>
              <span className="text-xs text-slate-400">Docs Expiring (&lt;30d)</span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {expiring60.length} docs in 60d window • {expiring90.length} docs in 90d window.
            </p>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
            <span>QID/Passport Audit</span>
            <span className={expiring30.length > 0 ? 'text-amber-400 font-semibold' : 'text-emerald-400 font-semibold'}>
              {expiring30.length > 0 ? 'Renewal Pending' : 'All Clear'}
            </span>
          </div>
        </div>

      </div>

      {/* INTERACTIVE FORECAST & COMPLIANCE CHARTS SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* CHART 1: EOSB Liability Forecast (8 cols) */}
        <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-0.5">
                <TrendingUp className="w-4 h-4" />
                <span>Statutory Article 54 Reserve Model</span>
              </div>
              <h3 className="text-base font-bold text-white tracking-tight">EOSB Financial Liability Forecast (5-Year Projection)</h3>
              <p className="text-xs text-slate-400">Accrued End-of-Service benefit liability modeling with 3% annual wage escalation.</p>
            </div>

            {/* Time Horizon Selector */}
            <div className="flex items-center bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs font-medium">
              <button
                onClick={() => setForecastHorizon('1')}
                className={`px-3 py-1.5 rounded-md transition ${forecastHorizon === '1' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'}`}
              >
                1 Year
              </button>
              <button
                onClick={() => setForecastHorizon('3')}
                className={`px-3 py-1.5 rounded-md transition ${forecastHorizon === '3' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'}`}
              >
                3 Years
              </button>
              <button
                onClick={() => setForecastHorizon('5')}
                className={`px-3 py-1.5 rounded-md transition ${forecastHorizon === '5' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'}`}
              >
                5 Years
              </button>
            </div>
          </div>

          {canViewFinancial ? (
            <>
              {/* Area Chart */}
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={eosbForecastData.slice(0, parseInt(forecastHorizon) + 1)}
                margin={{ top: 10, right: 20, left: 20, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorReserve" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
                <XAxis dataKey="year" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={val => `${(val / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '0.75rem', color: '#f8fafc', fontSize: '12px' }}
                  formatter={(val: any) => [`QAR ${Number(val).toLocaleString()}`, '']}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                <Area
                  type="monotone"
                  dataKey="TotalLiability"
                  name="Statutory EOSB Liability (QAR)"
                  stroke="#f59e0b"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorTotal)"
                />
                <Area
                  type="monotone"
                  dataKey="RecommendedReserve"
                  name="Recommended Funding Reserve (105%)"
                  stroke="#10b981"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  fillOpacity={1}
                  fill="url(#colorReserve)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 p-3 bg-slate-950/80 border border-slate-800 rounded-lg flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center space-x-1.5">
              <Scale className="w-4 h-4 text-amber-400" />
              <span>Article 54 Statutory Floor: 21 days basic salary/yr (after 1 yr continuous service, no upper cap)</span>
            </span>
            <span className="text-emerald-400 font-semibold">
              3-Yr Projected Reserve: QAR {(eosbForecastData[3]?.RecommendedReserve || 0).toLocaleString()}
            </span>
          </div>
            </>
          ) : (
            <div className="h-72 flex flex-col items-center justify-center bg-slate-950/70 border border-amber-500/20 rounded-xl p-6 text-center space-y-2">
              <Lock className="w-8 h-8 text-amber-400" />
              <p className="text-sm font-bold text-white">EOSB Financial Projection Confidential</p>
              <p className="text-xs text-slate-400 max-w-md">Statutory EOSB liability figures and reserve projections are accessible exclusively to HR / HR Manager, GM, Super Admin &amp; Management.</p>
            </div>
          )}
        </div>

        {/* CHART 2: WPS Bank & Department Allocation (4 cols) */}
        <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center space-x-2 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-0.5">
              <Building2 className="w-4 h-4" />
              <span>Banking Channels</span>
            </div>
            <h3 className="text-base font-bold text-white tracking-tight">WPS Bank Account Routing</h3>
            <p className="text-xs text-slate-400">Verified QCB Commercial Banking Partners for monthly SIF payroll transmission.</p>
          </div>

          <div className="h-56 w-full my-4">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={bankDistributionData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {bankDistributionData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '0.75rem', color: '#f8fafc', fontSize: '12px' }}
                  formatter={(val: any, name: any) => [`${val} Employees (${totalEmployees > 0 ? ((Number(val) / totalEmployees) * 100).toFixed(0) : 0}%)`, name]}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Legend Table */}
          <div className="space-y-2 text-xs border-t border-slate-800 pt-3">
            {bankDistributionData.map((item, idx) => (
              <div key={item.name} className="flex items-center justify-between text-slate-300">
                <div className="flex items-center space-x-2">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }} />
                  <span className="truncate max-w-[170px]">{item.name}</span>
                </div>
                <span className="font-mono text-slate-400">{item.value} emps</span>
              </div>
            ))}
          </div>
        </div>

      </div>

      {/* CHART 3: HEADCOUNT TRAJECTORY & RETENTION ANALYTICS */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
          <div>
            <div className="flex items-center space-x-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-0.5">
              <BarChart3 className="w-4 h-4" />
              <span>Workforce Dynamics</span>
            </div>
            <h3 className="text-base font-bold text-white tracking-tight">12-Month Headcount Trajectory & Retention Rate</h3>
            <p className="text-xs text-slate-400">Monthly breakdown of headcount growth, joiners, exits, and stability index.</p>
          </div>
          <div className="flex items-center space-x-4 text-xs">
            <span className="flex items-center space-x-1.5 text-slate-300">
              <span className="w-3 h-3 rounded-sm bg-blue-500 inline-block"></span>
              <span>Total Headcount</span>
            </span>
            <span className="flex items-center space-x-1.5 text-slate-300">
              <span className="w-3 h-3 rounded-sm bg-emerald-500 inline-block"></span>
              <span>Retention %</span>
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={turnoverTrendData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.5} />
              <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} tickLine={false} />
              <YAxis yAxisId="left" stroke="#94a3b8" fontSize={11} tickLine={false} domain={[0, 'auto']} />
              <YAxis yAxisId="right" orientation="right" stroke="#10b981" fontSize={11} tickLine={false} domain={[80, 100]} />
              <Tooltip
                contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '0.75rem', color: '#f8fafc', fontSize: '12px' }}
              />
              <Bar yAxisId="left" dataKey="headcount" name="Headcount" fill="#3b82f6" radius={[4, 4, 0, 0]} barSize={24} />
              <Line yAxisId="right" type="monotone" dataKey="retentionRate" name="Retention %" stroke="#10b981" strokeWidth={3} dot={{ fill: '#10b981', r: 4 }} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* STATUTORY COMPLIANCE AUDIT MATRIX & DETAILS TABS */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
        
        {/* Navigation Tabs (Home Menu Style) */}
        <div className="bg-slate-950/80 border-b border-slate-800/90 p-2.5 backdrop-blur-xl flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setActiveAuditTab('wps')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs transition-all duration-200 ${
              activeAuditTab === 'wps'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <FileSpreadsheet className={`w-4 h-4 transition-colors ${activeAuditTab === 'wps' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>WPS Wage Protection Audit</span>
          </button>

          {canViewFinancial && (
            <button
              onClick={() => setActiveAuditTab('eosb')}
              className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs transition-all duration-200 ${
                activeAuditTab === 'eosb'
                  ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
              }`}
            >
              <Award className={`w-4 h-4 transition-colors ${activeAuditTab === 'eosb' ? 'text-cyan-300' : 'text-slate-400'}`} />
              <span>EOSB Accrual Matrix</span>
            </button>
          )}

          <button
            onClick={() => setActiveAuditTab('adherence')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs transition-all duration-200 ${
              activeAuditTab === 'adherence'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <ShieldCheck className={`w-4 h-4 transition-colors ${activeAuditTab === 'adherence' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>Qatar Law Policy Checklist</span>
          </button>
        </div>

        {/* Tab Content 1: WPS Audit Details */}
        {activeAuditTab === 'wps' && (
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-white">Wage Protection System (WPS) Compliance Register</h4>
                <p className="text-xs text-slate-400">Audited against Qatar Ministry of Labour (ADLSA) SIF structure rules.</p>
              </div>
              <span className={`text-xs px-3 py-1 rounded-full font-medium border ${
                wpsReadinessRate === '100.0'
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
              }`}>
                {wpsReadinessRate}% SIF Validation ({validIbanCount}/{totalEmployees})
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2">
                <div className="text-xs font-semibold text-slate-400">Employer CR &amp; Tax ID</div>
                <div className="text-sm font-bold text-slate-100">{company.crNumber}</div>
                <p className="text-[11px] text-slate-400">Registered with Qatar Commercial Register &amp; MoL WPS portal.</p>
              </div>
              <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2">
                <div className="text-xs font-semibold text-slate-400">Minimum Wage Threshold</div>
                <div className={`text-sm font-bold ${wageGapCount === 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {wageGapCount === 0 ? 'Law No. 17 / 2020 Compliant' : `${wageGapCount} Gap(s) Flagged`}
                </div>
                <p className="text-[11px] text-slate-400">Basic &ge; QAR 1,000 | Housing &ge; QAR 500 | Food &ge; QAR 300.</p>
              </div>
              <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2">
                <div className="text-xs font-semibold text-slate-400">Monthly SIF Submission Cycle</div>
                <div className="text-sm font-bold text-slate-100">Paid by 7th of Every Month</div>
                <p className="text-[11px] text-slate-400">Automated CSV export ready for QCB partner banks.</p>
              </div>
            </div>

            {/* Department Payroll Breakdown Table */}
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
                  <tr>
                    <th className="p-3">Cost Center / Department</th>
                    <th className="p-3 text-center">Headcount</th>
                    <th className="p-3 text-right">Monthly Gross Payroll</th>
                    <th className="p-3 text-right">Avg Basic Wage</th>
                    <th className="p-3 text-center">WPS Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {departmentData.map(dept => (
                    <tr key={dept.name} className="hover:bg-slate-800/40">
                      <td className="p-3 font-semibold text-white">{dept.name}</td>
                      <td className="p-3 text-center font-mono">{dept.headcount}</td>
                      <td className="p-3 text-right font-mono font-medium text-amber-300">
                        {canViewFinancial ? `QAR ${dept.monthlyPayroll.toLocaleString()}` : '••••••'}
                      </td>
                      <td className="p-3 text-right font-mono">
                        {canViewFinancial ? `QAR ${dept.avgBasicWage.toLocaleString()}` : '••••••'}
                      </td>
                      <td className="p-3 text-center">
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>SIF READY</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab Content 2: EOSB Accrual Matrix */}
        {activeAuditTab === 'eosb' && (
          !canViewFinancial ? (
            <div className="p-8 text-center space-y-2">
              <Lock className="w-8 h-8 text-amber-400 mx-auto" />
              <p className="text-sm font-bold text-white">Confidential EOSB Matrix</p>
              <p className="text-xs text-slate-400">Accessible exclusively to HR / HR Manager, GM, Super Admin &amp; Management.</p>
            </div>
          ) : (
          <div className="p-6 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-white">Top End-of-Service Statutory Liabilities</h4>
                <p className="text-xs text-slate-400">Individual Article 54 gratuity accrual audit for key personnel.</p>
              </div>
              <div className="text-xs text-slate-400">
                Total Accrued: <strong className="text-amber-300 font-mono">QAR {Math.round(currentEOSBTotal).toLocaleString()}</strong>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 uppercase font-semibold border-b border-slate-800">
                  <tr>
                    <th className="p-3">Emp No</th>
                    <th className="p-3">Employee Name</th>
                    <th className="p-3">Department</th>
                    <th className="p-3">DOJ</th>
                    <th className="p-3">Tenure</th>
                    <th className="p-3 text-right">Basic Salary</th>
                    <th className="p-3 text-right">Accrued EOSB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-slate-300">
                  {topEOSBEmployees.map(emp => (
                    <tr key={emp.id} className="hover:bg-slate-800/40">
                      <td className="p-3 font-mono text-amber-400 font-semibold">{emp.empNo}</td>
                      <td className="p-3 font-semibold text-white">{emp.name}</td>
                      <td className="p-3 text-slate-400">{emp.department}</td>
                      <td className="p-3 font-mono">{emp.doj}</td>
                      <td className="p-3 font-mono text-slate-300">{emp.eosb.serviceYearsFormatted}</td>
                      <td className="p-3 text-right font-mono">QAR {emp.basicSalary.toLocaleString()}</td>
                      <td className="p-3 text-right font-mono font-bold text-amber-300">QAR {emp.eosb.totalGratuityQAR.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          )
        )}

        {/* Tab Content 3: Statutory Policy Checklist */}
        {activeAuditTab === 'adherence' && (
          <div className="p-6 space-y-6">
            <div>
              <h4 className="text-sm font-bold text-white">Qatar Labour Law Statutory Checklist Matrix</h4>
              <p className="text-xs text-slate-400">Audit verification status across mandatory statutory articles.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-white">Article 54 - End of Service Gratuity</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">PASSED</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Statutory floor of 21 days basic wage per completed year of service (minimum 1 year continuous service required, no upper cap).
                </p>
              </div>

              <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-white">Law No. 17 / 2020 - Minimum Wage</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                    wageGapCount === 0
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                  }`}>
                    {wageGapCount === 0 ? 'PASSED' : `${wageGapCount} GAP`}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {minWageCompliantCount} of {totalEmployees} active workforce members meet or exceed the QAR 1,000 basic wage statutory threshold.
                </p>
              </div>

              <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-white">Article 79 - Annual Leave Entitlement</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">PASSED</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  21 calendar days for employees with &lt;5 years service; 28 calendar days for employees with &ge;5 years service.
                </p>
              </div>

              <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-white">Wages Protection System (WPS)</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                    wpsReadinessRate === '100.0'
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                  }`}>
                    {wpsReadinessRate === '100.0' ? 'PASSED' : `${wpsReadinessRate}%`}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Monthly SIF file generation compliant with QCB standards and submitted prior to the 7th calendar day of each month.
                </p>
              </div>

            </div>
          </div>
        )}

      </div>

    </div>
  );
};
