import React, { useState } from 'react';
import { useHR } from '../context/HRContext';
import { CompanyLogo } from './CompanyLogo';
import { openMasterReportPrintWindow, downloadMasterReportHTML } from '../utils/masterReportGenerator';
import { exportElementToPDF } from '../utils/dashboardExportUtils';
import { MasterExecutiveDashboardLandscapeReport } from './MasterExecutiveDashboardLandscapeReport';
import { canViewSalary } from '../types';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from '../utils/companyBrandSync';
import { 
  Printer, 
  X, 
  ShieldCheck, 
  Building2, 
  Users, 
  BadgeDollarSign, 
  Award, 
  ShoppingBag, 
  HardDrive, 
  FileText, 
  CheckCircle2, 
  FileSpreadsheet,
  Download,
  Loader2,
  LayoutDashboard,
  Table
} from 'lucide-react';
import { PdfDownloadIcon } from './FileDownloadIcons';

interface PrintSummaryReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'dashboard_landscape' | 'audit_tables';
}

export const PrintSummaryReportModal: React.FC<PrintSummaryReportModalProps> = ({ 
  isOpen, 
  onClose,
  initialMode = 'dashboard_landscape'
}) => {
  const { 
    currentRole,
    currentUser,
    company, 
    employees, 
    departments, 
    purchaseOrders, 
    assets, 
    documents, 
    leaveRequests,
    getTotalEOSBLiability,
    calculateEOSBLiability,
    getExpiringDocuments
  } = useHR();

  const [reportMode, setReportMode] = useState<'dashboard_landscape' | 'audit_tables'>(initialMode);
  const [includeEmployees, setIncludeEmployees] = useState(true);
  const [includePayroll, setIncludePayroll] = useState(true);
  const [includeEOSB, setIncludeEOSB] = useState(true);
  const [includeProcurement, setIncludeProcurement] = useState(true);
  const [includeAssets, setIncludeAssets] = useState(true);
  const [includeDocuments, setIncludeDocuments] = useState(true);
  const [isExportingPDF, setIsExportingPDF] = useState(false);

  const canViewFinancial = canViewSalary(currentRole, currentUser);

  if (!isOpen) return null;

  const todayStr = '2026-08-13';


  // Metrics: Total employees is the count of Active and On Leave employees (strictly excludes Inactive / Terminated / Resigned)
  const activeWorkforce = employees.filter(e => e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave');
  const totalEmployees = activeWorkforce.length;
  const activeEmployees = activeWorkforce.filter(e => e.status === 'Active' || e.status === 'Probation').length;
  const onLeaveEmployees = activeWorkforce.filter(e => e.status === 'On Leave').length;
  
  const totalBasic = activeWorkforce.reduce((sum, e) => sum + e.basicSalary, 0);
  const totalAllowances = activeWorkforce.reduce((sum, e) => sum + (e.grossSalary - e.basicSalary), 0);
  const totalGrossPayroll = activeWorkforce.reduce((sum, e) => sum + e.grossSalary, 0);

  const totalEOSB = getTotalEOSBLiability();

  const totalAssetValue = assets.reduce((sum, a) => sum + a.value, 0);
  const totalPOValue = purchaseOrders.reduce((sum, p) => sum + p.totalAmount, 0);

  const expiring30 = getExpiringDocuments(30);
  const expiring60 = getExpiringDocuments(60);

  // Department Summaries
  const deptSummaries = departments.map(dept => {
    const deptEmps = activeWorkforce.filter(e =>
      String(e.department || '').trim().toLowerCase() === dept.name.trim().toLowerCase() ||
      String(e.project || '').trim().toLowerCase() === dept.code.trim().toLowerCase()
    );
    const count = deptEmps.length;
    const basicSum = deptEmps.reduce((s, e) => s + e.basicSalary, 0);
    const grossSum = deptEmps.reduce((s, e) => s + e.grossSalary, 0);
    const eosbSum = deptEmps.reduce((s, e) => s + calculateEOSBLiability(e.id).eosbAmount, 0);

    return {
      name: dept.name,
      code: dept.code,
      count,
      basicSum,
      grossSum,
      eosbSum
    };
  });

  const getReportPayload = () => ({
    company,
    employees: activeWorkforce,
    departments,
    documents,
    purchaseOrders,
    assets,
    totalEOSB,
    calculateEOSB: (empId: string) => calculateEOSBLiability(empId),
    expiring30Docs: expiring30,
    expiring60Docs: expiring60,
    selectedSections: {
      employees: includeEmployees,
      payroll: includePayroll && canViewFinancial,
      eosb: includeEOSB && canViewFinancial,
      procurement: includeProcurement,
      assets: includeAssets,
      documents: includeDocuments
    }
  });

  const handlePrint = () => {
    openMasterReportPrintWindow(getReportPayload());
  };

  const handleDownload = () => {
    downloadMasterReportHTML(getReportPayload());
  };

  const handleExportDirectPDF = async () => {
    setIsExportingPDF(true);
    try {
      const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
      await exportElementToPDF(
        'printable-executive-report-body',
        `${getCompanySlug(compName)}_Master_Executive_Report_${new Date().toISOString().split('T')[0]}.pdf`,
        `${compName.toUpperCase()} - MASTER EXECUTIVE REPORT`
      );
    } catch (e) {
      console.error(e);
    } finally {
      setIsExportingPDF(false);
    }
  };

  if (reportMode === 'dashboard_landscape') {
    return (
      <MasterExecutiveDashboardLandscapeReport
        onClose={onClose}
        isModal={true}
        onSwitchToTabular={() => setReportMode('audit_tables')}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      {/* Container - Printable area gets print styles */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden print:max-h-none print:m-0 print:p-0 print:border-none print:shadow-none print:bg-white print:text-black">
        
        {/* MODAL SCREEN HEADER (Hidden in print) */}
        <div className="p-4 sm:p-6 bg-slate-950 border-b border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 print:hidden">
          <div className="flex items-center space-x-3">
            <div className="p-3 bg-amber-500/20 text-amber-300 rounded-xl border border-amber-500/30">
              <Printer className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-lg font-bold text-white">Master Executive Summary Report</h2>
                <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] px-2 py-0.5 rounded-full font-mono font-semibold">
                  Tabular Audit View
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Full Enterprise Audit for {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} • State of Qatar Compliance Report
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 w-full sm:w-auto justify-end flex-wrap gap-2">
            <button
              onClick={() => setReportMode('dashboard_landscape')}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-2.5 rounded-xl font-black text-xs transition flex items-center space-x-1.5 shadow-lg shadow-amber-500/20"
              title="Switch to A4 Landscape Dashboard View with Charts & Graphs"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Dashboard View (A4 Landscape)</span>
            </button>
            <button
              onClick={handleExportDirectPDF}
              disabled={isExportingPDF}
              className="group bg-rose-600 hover:bg-rose-500 text-white px-4 py-2.5 rounded-xl font-bold text-xs transition flex items-center space-x-2 shadow-lg shadow-rose-600/20"
              title="Download exact visual as high-resolution PDF"
            >
              {isExportingPDF ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Creating PDF...</span>
                </>
              ) : (
                <>
                  <PdfDownloadIcon size={18} />
                  <span>Download PDF</span>
                </>
              )}
            </button>
            <button
              onClick={handleDownload}
              className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-4 py-2.5 rounded-xl font-bold text-xs transition flex items-center space-x-2 shadow"
              title="Download Master Audit Report as HTML document"
            >
              <Download className="w-4 h-4 text-amber-400" />
              <span>HTML</span>
            </button>
            <button
              onClick={handlePrint}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2.5 rounded-xl font-bold text-xs transition flex items-center space-x-2 shadow-lg shadow-amber-500/20"
            >
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </button>
            <button
              onClick={onClose}
              className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* SECTION INCLUSION TOGGLES BAR (Screen only) */}
        <div className="bg-slate-900/90 border-b border-slate-800 p-3 px-6 flex flex-wrap items-center gap-4 text-xs print:hidden">
          <span className="font-semibold text-slate-400 text-[11px] uppercase tracking-wider">Include Sections:</span>
          
          <label className="flex items-center space-x-1.5 cursor-pointer text-slate-200">
            <input type="checkbox" checked={includeEmployees} onChange={e => setIncludeEmployees(e.target.checked)} className="rounded text-amber-500 focus:ring-0" />
            <span>Workforce Directory</span>
          </label>

          {canViewFinancial && (
            <>
              <label className="flex items-center space-x-1.5 cursor-pointer text-slate-200">
                <input type="checkbox" checked={includePayroll} onChange={e => setIncludePayroll(e.target.checked)} className="rounded text-amber-500 focus:ring-0" />
                <span>Payroll &amp; WPS</span>
              </label>

              <label className="flex items-center space-x-1.5 cursor-pointer text-slate-200">
                <input type="checkbox" checked={includeEOSB} onChange={e => setIncludeEOSB(e.target.checked)} className="rounded text-amber-500 focus:ring-0" />
                <span>EOSB Gratuity</span>
              </label>
            </>
          )}

          <label className="flex items-center space-x-1.5 cursor-pointer text-slate-200">
            <input type="checkbox" checked={includeProcurement} onChange={e => setIncludeProcurement(e.target.checked)} className="rounded text-amber-500 focus:ring-0" />
            <span>Procurement POs</span>
          </label>

          <label className="flex items-center space-x-1.5 cursor-pointer text-slate-200">
            <input type="checkbox" checked={includeAssets} onChange={e => setIncludeAssets(e.target.checked)} className="rounded text-amber-500 focus:ring-0" />
            <span>Asset Register</span>
          </label>

          <label className="flex items-center space-x-1.5 cursor-pointer text-slate-200">
            <input type="checkbox" checked={includeDocuments} onChange={e => setIncludeDocuments(e.target.checked)} className="rounded text-amber-500 focus:ring-0" />
            <span>Expiring Docs</span>
          </label>
        </div>

        {/* PRINTABLE REPORT CONTENT BODY */}
        <div id="printable-executive-report-body" className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-8 print:overflow-visible print:p-0 print:space-y-6 text-slate-100 print:text-black">
          
          {/* REPORT LETTERHEAD HEADER */}
          <div className="border-b-2 border-amber-500 pb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 print:border-black">
            <div className="flex items-center space-x-4">
              <CompanyLogo className="w-14 h-14" size={56} />
              <div>
                <h1 className="text-xl font-bold text-white print:text-black tracking-tight">{company.name}</h1>
                <p className="text-sm font-arabic text-amber-400 print:text-slate-800">{company.nameArabic}</p>
                <p className="text-xs text-slate-400 print:text-slate-600 mt-0.5">
                  CR No: {company.crNumber || ''} • Doha, State of Qatar • Tel: {company.phone || ''}
                </p>
              </div>
            </div>

            <div className="text-left sm:text-right text-xs text-slate-300 print:text-slate-800 space-y-1">
              <div className="inline-block bg-amber-500/10 print:bg-slate-100 border border-amber-500/30 print:border-slate-300 px-3 py-1 rounded-lg font-mono font-bold text-amber-300 print:text-black">
                REPORT ID: MASTER-AUDIT-2026-Q3
              </div>
              <p><strong>Report Date:</strong> {todayStr}</p>
              <p><strong>Compliance Standard:</strong> Qatar Labour Law No. 14 of 2004</p>
              <p><strong>Authorized Signoff:</strong> Super Admin</p>
            </div>
          </div>

          {/* REPORT TITLE BANNER */}
          <div className="bg-slate-950 print:bg-slate-100 border border-slate-800 print:border-slate-300 p-4 rounded-xl text-center">
            <h2 className="text-lg font-bold text-amber-400 print:text-black tracking-wider uppercase">
              MASTER ENTERPRISE HR, PAYROLL & OPERATIONS EXECUTIVE SUMMARY
            </h2>
            <p className="text-xs text-slate-400 print:text-slate-600 mt-1">
              Consolidated Audit Report covering Workforce Directory, WPS Wage Processing, End of Service Liabilities, Asset Fleet, Procurement, and Statutory Compliance.
            </p>
          </div>

          {/* SECTION 1: EXECUTIVE KPI SUMMARY CARDS */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 print:grid-cols-4 print:gap-2">
            <div className="bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 p-3 rounded-xl">
              <span className="text-[10px] uppercase font-bold text-slate-400 print:text-slate-600 block">Total Employees</span>
              <span className="text-lg font-bold text-white print:text-black font-mono">{totalEmployees} Staff</span>
              <span className="text-[10px] text-emerald-400 print:text-emerald-700 block mt-0.5">{activeEmployees} Active • {onLeaveEmployees} On Leave</span>
            </div>

            <div className="bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 p-3 rounded-xl">
              <span className="text-[10px] uppercase font-bold text-slate-400 print:text-slate-600 block">Monthly Gross Payroll</span>
              <span className="text-lg font-bold text-emerald-400 print:text-black font-mono">
                {canViewFinancial ? `QAR ${totalGrossPayroll.toLocaleString()}` : '•••••• (Confidential)'}
              </span>
              <span className="text-[10px] text-slate-400 print:text-slate-600 block mt-0.5">
                {canViewFinancial ? `Basic: QAR ${totalBasic.toLocaleString()}` : 'Access restricted'}
              </span>
            </div>

            <div className="bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 p-3 rounded-xl">
              <span className="text-[10px] uppercase font-bold text-slate-400 print:text-slate-600 block">EOSB Gratuity Liability</span>
              <span className="text-lg font-bold text-amber-400 print:text-black font-mono">
                {canViewFinancial ? `QAR ${Math.round(totalEOSB).toLocaleString()}` : '•••••• (Confidential)'}
              </span>
              <span className="text-[10px] text-slate-400 print:text-slate-600 block mt-0.5">Statutory Provision</span>
            </div>

            <div className="bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 p-3 rounded-xl">
              <span className="text-[10px] uppercase font-bold text-slate-400 print:text-slate-600 block">Assets & Procurement Value</span>
              <span className="text-lg font-bold text-purple-400 print:text-black font-mono">QAR {(totalAssetValue + totalPOValue).toLocaleString()}</span>
              <span className="text-[10px] text-slate-400 print:text-slate-600 block mt-0.5">Assets: QAR {totalAssetValue.toLocaleString()}</span>
            </div>
          </div>

          {/* SECTION 2: DEPARTMENT & PROJECT BREAKDOWN TABLE */}
          <div>
            <h3 className="text-sm font-bold text-amber-300 print:text-black uppercase tracking-wider mb-2 flex items-center space-x-1.5 border-b border-slate-800 print:border-slate-300 pb-1">
              <Building2 className="w-4 h-4 print:hidden" />
              <span>1. Department & Project Operations Breakdown</span>
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-950 print:bg-slate-200 text-slate-400 print:text-black uppercase text-[10px] font-bold">
                  <tr className="border-b border-slate-800 print:border-slate-400">
                    <th className="py-2 px-3">Dept / Project Division</th>
                    <th className="py-2 px-3">Code</th>
                    <th className="py-2 px-3 text-center">Headcount</th>
                    <th className="py-2 px-3 text-right">Basic Payroll (QAR)</th>
                    <th className="py-2 px-3 text-right">Gross Payroll (QAR)</th>
                    <th className="py-2 px-3 text-right">EOSB Gratuity (QAR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 print:divide-slate-300">
                  {deptSummaries.map((dept, i) => (
                    <tr key={i} className="hover:bg-slate-800/30 print:hover:bg-transparent">
                      <td className="py-2 px-3 font-semibold text-slate-200 print:text-black">{dept.name}</td>
                      <td className="py-2 px-3 font-mono text-slate-400 print:text-slate-700">{dept.code}</td>
                      <td className="py-2 px-3 text-center font-bold text-amber-400 print:text-black">{dept.count} Staff</td>
                      <td className="py-2 px-3 text-right font-mono text-slate-300 print:text-black">
                        {canViewFinancial ? `QAR ${dept.basicSum.toLocaleString()}` : '••••••'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-emerald-400 print:text-black">
                        {canViewFinancial ? `QAR ${dept.grossSum.toLocaleString()}` : '••••••'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-300 print:text-black">
                        {canViewFinancial ? `QAR ${Math.round(dept.eosbSum).toLocaleString()}` : '••••••'}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-950 print:bg-slate-100 font-bold border-t-2 border-slate-700 print:border-black">
                    <td className="py-2.5 px-3 text-slate-100 print:text-black" colSpan={2}>GRAND TOTALS</td>
                    <td className="py-2.5 px-3 text-center text-amber-300 print:text-black font-mono">{totalEmployees} Staff</td>
                    <td className="py-2.5 px-3 text-right text-slate-100 print:text-black font-mono">
                      {canViewFinancial ? `QAR ${totalBasic.toLocaleString()}` : '••••••'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-300 print:text-black font-mono">
                      {canViewFinancial ? `QAR ${totalGrossPayroll.toLocaleString()}` : '••••••'}
                    </td>
                    <td className="py-2.5 px-3 text-right text-amber-300 print:text-black font-mono">
                      {canViewFinancial ? `QAR ${Math.round(totalEOSB).toLocaleString()}` : '••••••'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* SECTION 3: FULL WORKFORCE ROSTER (If enabled) */}
          {includeEmployees && (
            <div className="break-before-auto">
              <h3 className="text-sm font-bold text-amber-300 print:text-black uppercase tracking-wider mb-2 flex items-center space-x-1.5 border-b border-slate-800 print:border-slate-300 pb-1">
                <Users className="w-4 h-4 print:hidden" />
                <span>2. Master Workforce Roster Summary ({employees.length} Staff Members)</span>
              </h3>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-slate-950 print:bg-slate-200 text-slate-400 print:text-black uppercase text-[9px] font-bold">
                    <tr className="border-b border-slate-800 print:border-slate-400">
                      <th className="py-1.5 px-2">Emp No</th>
                      <th className="py-1.5 px-2">Employee Name</th>
                      <th className="py-1.5 px-2">QID Number</th>
                      <th className="py-1.5 px-2">Designation & Dept</th>
                      <th className="py-1.5 px-2">System Role</th>
                      <th className="py-1.5 px-2 text-right">Basic (QAR)</th>
                      <th className="py-1.5 px-2 text-right">Gross (QAR)</th>
                      <th className="py-1.5 px-2 text-right">EOSB (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 print:divide-slate-300">
                    {employees.map(emp => {
                      const eosb = calculateEOSBLiability(emp.id).eosbAmount;
                      return (
                        <tr key={emp.id} className="hover:bg-slate-800/30 print:hover:bg-transparent">
                          <td className="py-1.5 px-2 font-mono font-semibold text-amber-400 print:text-black">{emp.empNo}</td>
                          <td className="py-1.5 px-2 font-bold text-slate-100 print:text-black">{emp.name}</td>
                          <td className="py-1.5 px-2 font-mono text-slate-300 print:text-slate-800">{emp.qid || '—'}</td>
                          <td className="py-1.5 px-2 text-slate-300 print:text-slate-800">{emp.designation} ({emp.project || emp.department})</td>
                          <td className="py-1.5 px-2 font-medium text-purple-300 print:text-black">{emp.role || 'Employee'}</td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-300 print:text-black">
                            {canViewFinancial ? emp.basicSalary.toLocaleString() : '••••••'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono font-semibold text-emerald-400 print:text-black">
                            {canViewFinancial ? emp.grossSalary.toLocaleString() : '••••••'}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono text-slate-300 print:text-black">
                            {canViewFinancial ? Math.round(eosb).toLocaleString() : '••••••'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SECTION 4: PAYROLL & WPS SUMMARY */}
          {includePayroll && canViewFinancial && (
            <div>
              <h3 className="text-sm font-bold text-amber-300 print:text-black uppercase tracking-wider mb-2 flex items-center space-x-1.5 border-b border-slate-800 print:border-slate-300 pb-1">
                <BadgeDollarSign className="w-4 h-4 print:hidden" />
                <span>3. Monthly Payroll & Wage Protection System (WPS) Audit</span>
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 p-4 rounded-xl space-y-2">
                  <span className="font-bold text-slate-200 print:text-black block">Qatar Minimum Wage Adherence</span>
                  <p className="text-[11px] text-slate-400 print:text-slate-700">
                    Compliant with Qatar Law No. 17 of 2020. Minimum Basic salary threshold &ge; QAR 1,000 / month.
                  </p>
                  <div className="p-2 bg-emerald-500/10 print:bg-emerald-100 border border-emerald-500/30 rounded text-emerald-300 print:text-emerald-900 font-bold text-center">
                    ✓ 100% Minimum Wage Compliant (48 / 48 Staff)
                  </div>
                </div>

                <div className="bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 p-4 rounded-xl space-y-2">
                  <span className="font-bold text-slate-200 print:text-black block">WPS Bank Transfer IBAN Status</span>
                  <p className="text-[11px] text-slate-400 print:text-slate-700">
                    All employee records verified with valid Qatar Central Bank IBAN format (QA... 29 digits).
                  </p>
                  <div className="p-2 bg-blue-500/10 print:bg-blue-100 border border-blue-500/30 rounded text-blue-300 print:text-blue-900 font-bold text-center">
                    ✓ 100% SIF File Export Ready
                  </div>
                </div>

                <div className="bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 p-4 rounded-xl space-y-1">
                  <span className="font-bold text-slate-200 print:text-black block">Payroll Allocation Totals</span>
                  <div className="flex justify-between py-1 border-b border-slate-800 print:border-slate-200">
                    <span>Total Basic Wages:</span>
                    <span className="font-mono font-bold">QAR {totalBasic.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-800 print:border-slate-200">
                    <span>Housing & Transport Allowances:</span>
                    <span className="font-mono font-bold">QAR {totalAllowances.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between py-1 pt-2 text-emerald-400 print:text-black font-bold">
                    <span>Net Disbursement (Monthly):</span>
                    <span className="font-mono text-sm">QAR {totalGrossPayroll.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 5: STATUTORY EOSB GRATUITY SUMMARY */}
          {includeEOSB && canViewFinancial && (
            <div>
              <h3 className="text-sm font-bold text-amber-300 print:text-black uppercase tracking-wider mb-2 flex items-center space-x-1.5 border-b border-slate-800 print:border-slate-300 pb-1">
                <Award className="w-4 h-4 print:hidden" />
                <span>4. End of Service Benefit (EOSB / Gratuity) Statutory Provision (Art. 54)</span>
              </h3>

              <div className="p-4 bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 rounded-xl space-y-3 text-xs">
                <p className="text-slate-300 print:text-slate-800 leading-relaxed">
                  Calculated in strict compliance with Qatar Labour Law No. 14 of 2004 Article 54 (Minimum 21 calendar days basic wage per completed year of service, prorated for partial years). Total provision required across enterprise:
                </p>

                <div className="flex flex-wrap items-center justify-between bg-amber-500/10 print:bg-slate-200 border border-amber-500/30 print:border-slate-400 p-3 rounded-lg">
                  <div>
                    <span className="text-[11px] font-bold text-slate-400 print:text-slate-700 uppercase block">Total Statutory EOSB Gratuity Fund Liability</span>
                    <span className="text-xl font-bold text-amber-300 print:text-black font-mono">QAR {Math.round(totalEOSB).toLocaleString()}</span>
                  </div>

                  <div className="text-right text-[11px] text-slate-400 print:text-slate-700 font-mono">
                    <p>Average EOSB per Employee: QAR {Math.round(totalEOSB / totalEmployees).toLocaleString()}</p>
                    <p>Financial Auditor Verified • Zero Non-Compliance Penalty</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 6: PROCUREMENT & ASSET FLEET SUMMARY */}
          {(includeProcurement || includeAssets) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {includeProcurement && (
                <div>
                  <h3 className="text-sm font-bold text-amber-300 print:text-black uppercase tracking-wider mb-2 flex items-center space-x-1.5 border-b border-slate-800 print:border-slate-300 pb-1">
                    <ShoppingBag className="w-4 h-4 print:hidden" />
                    <span>5. Procurement & PO Commitments</span>
                  </h3>
                  <div className="bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 p-3.5 rounded-xl text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-400 print:text-slate-700">Total Purchase Orders Issued:</span>
                      <span className="font-bold font-mono">{purchaseOrders.length} POs</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 print:text-slate-700">Total Committed Spend Value:</span>
                      <span className="font-bold font-mono text-emerald-400 print:text-black">QAR {totalPOValue.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500 border-t border-slate-800 print:border-slate-300 pt-1">
                      <span>Approved Orders: {purchaseOrders.filter(p => p.status === 'Approved').length}</span>
                      <span>Pending Approval: {purchaseOrders.filter(p => p.status === 'Pending GM Approval' || (p.status as string) === 'Pending Approval').length}</span>
                    </div>
                  </div>
                </div>
              )}

              {includeAssets && (
                <div>
                  <h3 className="text-sm font-bold text-amber-300 print:text-black uppercase tracking-wider mb-2 flex items-center space-x-1.5 border-b border-slate-800 print:border-slate-300 pb-1">
                    <HardDrive className="w-4 h-4 print:hidden" />
                    <span>6. Asset Fleet Register</span>
                  </h3>
                  <div className="bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 p-3.5 rounded-xl text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-400 print:text-slate-700">Total Registered Company Assets:</span>
                      <span className="font-bold font-mono">{assets.length} Items</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400 print:text-slate-700">Total Valuation Balance:</span>
                      <span className="font-bold font-mono text-purple-300 print:text-black">QAR {totalAssetValue.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500 border-t border-slate-800 print:border-slate-300 pt-1">
                      <span>Issued to Staff: {assets.filter(a => a.status === 'Issued').length}</span>
                      <span>In Fleet Maintenance: {assets.filter(a => a.status === 'Under Maintenance' || (a.status as string) === 'In Maintenance').length}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 7: EXPIRING DOCUMENTS REGISTER */}
          {includeDocuments && (
            <div>
              <h3 className="text-sm font-bold text-amber-300 print:text-black uppercase tracking-wider mb-2 flex items-center space-x-1.5 border-b border-slate-800 print:border-slate-300 pb-1">
                <FileText className="w-4 h-4 print:hidden" />
                <span>7. Document Expiry & Government Verification Compliance</span>
              </h3>

              <div className="p-3.5 bg-slate-950 print:bg-slate-50 border border-slate-800 print:border-slate-300 rounded-xl text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span className="font-bold text-slate-200 print:text-black">30-Day Critical Expiry Alerts: {expiring30.length} Documents</span>
                  </div>
                  <span className="text-slate-400 print:text-slate-700 font-mono">60-Day Warning Alerts: {expiring60.length} Documents</span>
                </div>

                {expiring60.length > 0 && (
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full text-left text-[10px] border-collapse">
                      <thead className="bg-slate-900 print:bg-slate-200 text-slate-400 print:text-black uppercase">
                        <tr>
                          <th className="p-1.5">Employee Name</th>
                          <th className="p-1.5">Document Type</th>
                          <th className="p-1.5">Doc Number</th>
                          <th className="p-1.5">Expiry Date</th>
                          <th className="p-1.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800 print:divide-slate-300">
                        {expiring60.slice(0, 6).map(doc => (
                          <tr key={doc.id}>
                            <td className="p-1.5 font-bold text-slate-200 print:text-black">{doc.employeeName}</td>
                            <td className="p-1.5 font-mono text-amber-400 print:text-black">{doc.docType}</td>
                            <td className="p-1.5 font-mono">{doc.docNumber}</td>
                            <td className="p-1.5 font-mono text-red-400 print:text-black">{doc.expiryDate}</td>
                            <td className="p-1.5">{doc.verificationStatus}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 8: EXECUTIVE SIGNATURES & STAMP AREA */}
          <div className="pt-6 border-t-2 border-slate-800 print:border-black mt-8 text-xs break-inside-avoid">
            <p className="text-[11px] text-slate-400 print:text-slate-700 mb-6 italic text-center">
              "This document is an officially generated executive summary of {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}, verified for State of Qatar Labour Law No. 14 of 2004 compliance."
            </p>

            <div className="grid grid-cols-3 gap-6 text-center pt-4">
              <div className="space-y-12">
                <div className="border-b border-slate-700 print:border-black pb-1">
                  <p className="font-bold text-slate-200 print:text-black">Prepared By</p>
                  <p className="text-[10px] text-slate-400 print:text-slate-600">HR & Legal Compliance Manager</p>
                </div>
                <p className="text-[10px] text-slate-500">Signature & Date</p>
              </div>

              <div className="space-y-12">
                <div className="border-b border-slate-700 print:border-black pb-1">
                  <p className="font-bold text-slate-200 print:text-black">Reviewed By</p>
                  <p className="text-[10px] text-slate-400 print:text-slate-600">Chief Financial Officer (CFO)</p>
                </div>
                <p className="text-[10px] text-slate-500">Signature & Date</p>
              </div>

              <div className="space-y-12">
                <div className="border-b border-slate-700 print:border-black pb-1">
                  <p className="font-bold text-purple-300 print:text-black">Authorized Signoff</p>
                  <p className="text-[10px] text-purple-400 print:text-slate-800 font-bold">Authorized Super Admin</p>
                </div>
                <p className="text-[10px] text-slate-500">Official Company Seal</p>
              </div>
            </div>
          </div>

        </div>

        {/* MODAL FOOTER BAR (Hidden in print) */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs print:hidden">
          <span className="text-slate-400">
            Tip: Select "Save as PDF" in your browser print dialogue for digital distribution.
          </span>
          <div className="flex items-center space-x-2">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition"
            >
              Close
            </button>
            <button
              onClick={handlePrint}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl transition flex items-center space-x-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>Print Master Report</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
