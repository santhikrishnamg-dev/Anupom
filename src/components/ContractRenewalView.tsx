import React, { useState, useMemo, useEffect } from 'react';
import { 
  FileText, 
  Calendar, 
  AlertTriangle, 
  Clock, 
  CheckCircle2, 
  Printer, 
  Download, 
  Search, 
  Filter, 
  ShieldCheck, 
  Building2, 
  RefreshCw, 
  ArrowUpRight, 
  CheckCheck, 
  UserCheck, 
  Copy, 
  ExternalLink,
  ChevronDown,
  Sparkles,
  Info,
  CalendarRange,
  DollarSign,
  Plus
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { Employee, ContractRenewalRecord, ContractRenewalStatus } from '../types';
import { isAnupomSponsor } from '../utils/eosbCalculator';
import {
  DEFAULT_COMPANY_NAME_EN,
  getCompanyShortName,
  getCompanySlug,
} from '../utils/companyBrandSync';
import { ContractRenewalLetterModal } from './ContractRenewalLetterModal';
import { PdfDownloadIcon } from './FileDownloadIcons';
import { 
  printContractRenewalLetter, 
  downloadContractRenewalPdf, 
  formatFullDate, 
  calculateTenure,
  generateRenewalRefNo 
} from '../utils/contractRenewalPdfGenerator';

interface ContractRenewalViewProps {
  setActiveTab?: (tab: string) => void;
}

export const ContractRenewalView: React.FC<ContractRenewalViewProps> = ({ setActiveTab }) => {
  const { employees, company, updateEmployee } = useHR();

  // System anchor date for calculation (standard 2026-08-24 or current date)
  const [referenceDateStr, setReferenceDateStr] = useState<string>('2026-08-24');
  const today = useMemo(() => new Date(referenceDateStr), [referenceDateStr]);

  // Filters
  const [activeFilterTab, setActiveFilterTab] = useState<'urgent30' | 'upcoming60' | 'overdue' | 'all' | 'renewed'>('urgent30');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [sponsorFilter, setSponsorFilter] = useState<'anupom_only' | 'all_sponsors'>('anupom_only');

  // Modal State
  const [selectedEmployeeForLetter, setSelectedEmployeeForLetter] = useState<Employee | null>(null);
  const [showLetterModal, setShowLetterModal] = useState<boolean>(false);

  // Quick Notification Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [pendingBatchPrintStaff, setPendingBatchPrintStaff] = useState<Employee[] | null>(null);

  // Local storage state for tracking renewal status
  const [renewalStatuses, setRenewalStatuses] = useState<Record<string, { status: ContractRenewalStatus; letterRefNo?: string; noticeDate?: string; renewedAt?: string }>>(() => {
    try {
      const saved = localStorage.getItem('anupom_contract_renewals');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    // Default seed statuses for demonstration
    return {
      'emp-1016': { status: '30-Day Notice Served', letterRefNo: 'TC/HR/CR-2026/08-1016', noticeDate: '2026-08-20' },
      'emp-1020': { status: 'Employee Accepted', letterRefNo: 'TC/HR/CR-2026/08-1020', noticeDate: '2026-08-15' }
    };
  });

  // Persist contract renewal statuses ONLY when explicitly modified by the user
  const persistRenewalStatuses = (next: Record<string, { status: ContractRenewalStatus; letterRefNo?: string; noticeDate?: string; renewedAt?: string }>) => {
    try {
      localStorage.setItem('anupom_contract_renewals', JSON.stringify(next));
    } catch (e) {
      console.error(e);
    }
  };

  // Re-hydrate from Cloud Firestore mirror whenever remote updates arrive
  useEffect(() => {
    const handleMirrorHydrated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (Array.isArray(detail?.keys) && !detail.keys.includes('anupom_contract_renewals')) return;
      try {
        const saved = localStorage.getItem('anupom_contract_renewals');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') setRenewalStatuses(parsed);
        }
      } catch (_) {}
    };
    window.addEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
    return () => window.removeEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
  }, []);

  // Filter Anupom Trading & Contracting Company employees
  const anupomEmployees = useMemo(() => {
    return employees.filter(emp => {
      if (sponsorFilter === 'anupom_only') {
        return isAnupomSponsor(emp, company);
      }
      return true;
    });
  }, [employees, company, sponsorFilter]);

  // Calculate days to QID expiry for each employee
  const employeesWithRenewalData = useMemo(() => {
    return anupomEmployees.map(emp => {
      let daysToQidExpiry = 999;
      if (emp.qidExpiry) {
        const qidDate = new Date(emp.qidExpiry);
        if (!isNaN(qidDate.getTime())) {
          const diffMs = qidDate.getTime() - today.getTime();
          daysToQidExpiry = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        }
      }

      const record = renewalStatuses[emp.id];
      const status: ContractRenewalStatus = record?.status || (daysToQidExpiry <= 30 ? 'Notice Required' : 'Renewed & Completed');

      return {
        ...emp,
        daysToQidExpiry,
        renewalStatus: status,
        letterRefNo: record?.letterRefNo,
        noticeDate: record?.noticeDate,
        isAnupom: isAnupomSponsor(emp, company)
      };
    });
  }, [anupomEmployees, today, renewalStatuses, company]);

  // KPI Metrics
  const stats = useMemo(() => {
    const totalAnupom = employeesWithRenewalData.length;
    // Exactly <= 30 days and >= 0 (Urgent 30-Day Window)
    const urgent30Count = employeesWithRenewalData.filter(e => e.daysToQidExpiry >= 0 && e.daysToQidExpiry <= 30).length;
    // Overdue (< 0 days)
    const overdueCount = employeesWithRenewalData.filter(e => e.daysToQidExpiry < 0).length;
    // Upcoming (31 to 60 days)
    const upcoming60Count = employeesWithRenewalData.filter(e => e.daysToQidExpiry > 30 && e.daysToQidExpiry <= 60).length;
    // Notices Served
    const statusList = Object.values(renewalStatuses) as Array<{ status: ContractRenewalStatus; letterRefNo?: string; noticeDate?: string; renewedAt?: string }>;
    const noticesServedCount = statusList.filter(s => s.status === '30-Day Notice Served' || s.status === 'Employee Accepted').length;
    // Completed / Renewed
    const completedCount = statusList.filter(s => s.status === 'Renewed & Completed').length;

    return {
      totalAnupom,
      urgent30Count,
      overdueCount,
      upcoming60Count,
      noticesServedCount,
      completedCount
    };
  }, [employeesWithRenewalData, renewalStatuses]);

  // Filtered List
  const filteredList = useMemo(() => {
    return employeesWithRenewalData.filter(emp => {
      // Tab filter
      if (activeFilterTab === 'urgent30' && (emp.daysToQidExpiry < 0 || emp.daysToQidExpiry > 30)) {
        return false;
      }
      if (activeFilterTab === 'overdue' && emp.daysToQidExpiry >= 0) {
        return false;
      }
      if (activeFilterTab === 'upcoming60' && (emp.daysToQidExpiry <= 30 || emp.daysToQidExpiry > 60)) {
        return false;
      }
      if (activeFilterTab === 'renewed' && emp.renewalStatus !== 'Renewed & Completed') {
        return false;
      }

      // Department filter
      if (selectedDept !== 'all' && emp.department !== selectedDept && emp.project !== selectedDept) {
        return false;
      }

      // Search term
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matches = 
          emp.name.toLowerCase().includes(q) ||
          (emp.empNo && emp.empNo.toLowerCase().includes(q)) ||
          (emp.qid && emp.qid.includes(q)) ||
          (emp.designation && emp.designation.toLowerCase().includes(q)) ||
          (emp.department && emp.department.toLowerCase().includes(q)) ||
          (emp.project && emp.project.toLowerCase().includes(q));
        if (!matches) return false;
      }

      return true;
    }).sort((a, b) => a.daysToQidExpiry - b.daysToQidExpiry);
  }, [employeesWithRenewalData, activeFilterTab, selectedDept, searchTerm]);

  // Unique Departments
  const departments = useMemo(() => {
    const set = new Set<string>();
    employees.forEach(e => {
      if (e.department) set.add(e.department);
      if (e.project) set.add(e.project);
    });
    return Array.from(set);
  }, [employees]);

  // Handlers
  const handleOpenLetterModal = (emp: Employee) => {
    setSelectedEmployeeForLetter(emp);
    setShowLetterModal(true);
  };

  const handleQuickPrint = async (emp: Employee) => {
    try {
      setToastMessage(`Preparing A4 Contract Renewal Notice for ${emp.name}...`);
      await printContractRenewalLetter(emp, {}, company);
      handleMarkNoticeServed(emp.id, generateRenewalRefNo(emp.empNo), referenceDateStr);
      setToastMessage(`Renewal Notice printed & status updated for ${emp.name}.`);
      setTimeout(() => setToastMessage(null), 4000);
    } catch (e) {
      console.error(e);
    }
  };

  const handleQuickDownloadPdf = async (emp: Employee) => {
    try {
      setToastMessage(`Downloading Contract Renewal Notice for ${emp.name}...`);
      await downloadContractRenewalPdf(emp, {}, company);
      handleMarkNoticeServed(emp.id, generateRenewalRefNo(emp.empNo), referenceDateStr);
      setToastMessage(`PDF downloaded successfully.`);
      setTimeout(() => setToastMessage(null), 4000);
    } catch (e) {
      console.error(e);
    }
  };

  const handleMarkNoticeServed = (empId: string, refNo: string, noticeDate: string) => {
    setRenewalStatuses(prev => {
      const next = {
        ...prev,
        [empId]: {
          status: '30-Day Notice Served' as ContractRenewalStatus,
          letterRefNo: refNo,
          noticeDate: noticeDate
        }
      };
      persistRenewalStatuses(next);
      return next;
    });
  };

  const handleUpdateStatus = (empId: string, newStatus: ContractRenewalStatus) => {
    setRenewalStatuses(prev => {
      const next = {
        ...prev,
        [empId]: {
          ...(prev[empId] || {}),
          status: newStatus,
          renewedAt: newStatus === 'Renewed & Completed' ? referenceDateStr : prev[empId]?.renewedAt
        }
      };
      persistRenewalStatuses(next);
      return next;
    });
    setToastMessage(`Status updated to: ${newStatus}`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleExtendQidAndContract = (emp: Employee) => {
    if (!emp.qidExpiry) return;
    const currentExp = new Date(emp.qidExpiry);
    const newExp = new Date(currentExp);
    newExp.setFullYear(newExp.getFullYear() + 1);
    const newExpStr = newExp.toISOString().split('T')[0];

    updateEmployee(emp.id, {
      qidExpiry: newExpStr,
      visaExpiry: newExpStr,
      workPermitExpiry: newExpStr
    });

    handleUpdateStatus(emp.id, 'Renewed & Completed');
    setToastMessage(`Contract renewed! QID & Visa expiry extended by 1 year to ${newExpStr}`);
    setTimeout(() => setToastMessage(null), 5000);
  };

  // Batch Print for All <= 30 Days
  const handleBatchPrintAll30Days = () => {
    const urgentStaff = employeesWithRenewalData.filter(e => e.daysToQidExpiry >= 0 && e.daysToQidExpiry <= 30);
    if (urgentStaff.length === 0) {
      setToastMessage('No employees currently have QID expiring within 30 days.');
      setTimeout(() => setToastMessage(null), 4000);
      return;
    }
    setPendingBatchPrintStaff(urgentStaff);
  };

  const confirmBatchPrintAll30Days = async () => {
    const urgentStaff = pendingBatchPrintStaff;
    setPendingBatchPrintStaff(null);
    if (!urgentStaff || urgentStaff.length === 0) return;

    setToastMessage(`Initiating batch print for ${urgentStaff.length} employees...`);
    for (const emp of urgentStaff) {
      await printContractRenewalLetter(emp, {}, company);
      handleMarkNoticeServed(emp.id, generateRenewalRefNo(emp.empNo), referenceDateStr);
    }
    setToastMessage(`Batch print completed for ${urgentStaff.length} employees.`);
    setTimeout(() => setToastMessage(null), 5000);
  };

  // Export CSV Schedule
  const handleExportCsv = () => {
    const headers = ['Employee No', 'Employee Name', 'QID Number', 'Current QID Expiry', 'Days to Expiry', 'Continuous Service', 'Contract Type', 'Basic Salary', 'Gross Salary', 'Renewal Status', 'Sponsor'];
    const rows = filteredList.map(e => [
      e.empNo,
      `"${e.name}"`,
      e.qid,
      e.qidExpiry || '',
      e.daysToQidExpiry,
      `"${calculateTenure(e.doj, referenceDateStr).text}"`,
      e.contractType,
      e.basicSalary,
      e.grossSalary,
      e.renewalStatus,
      `"${e.sponsor}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${getCompanySlug(company?.name)}_Contract_Renewal_Schedule_${referenceDateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      
      {/* 1. TOP HERO / BANNER */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950/40 border border-slate-800 rounded-2xl p-5 md:p-6 shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 -mt-8 -mr-8 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center space-x-2.5 mb-1.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <FileText className="w-5 h-5" />
              </div>
              <h1 className="text-xl md:text-2xl font-black text-white tracking-tight">
                {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Contract Renewal Hub
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                30-Day Advance QID Rule
              </span>
            </div>
            <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
              Automated Employment Contract Renewal Notices issued <strong>30 days in advance</strong> prior to Qatar ID (QID / RP) expiration, strictly adhering to <strong>Qatar Labour Law No. (14) of 2004 (Articles 38, 40 & 54)</strong> and <strong>Law No. (21) of 2015</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handleBatchPrintAll30Days}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-amber-500/20 active:scale-95"
            >
              <Printer className="w-4 h-4" />
              <span>Batch Print 30d Notices ({stats.urgent30Count})</span>
            </button>

            <button
              onClick={handleExportCsv}
              className="bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 px-3 py-2 rounded-xl text-xs font-medium transition flex items-center space-x-1.5"
            >
              <Download className="w-4 h-4 text-slate-400" />
              <span>Export Schedule</span>
            </button>
          </div>
        </div>

        {/* STATUTORY NOTICE CALLOUT */}
        <div className="mt-4 pt-3.5 border-t border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between text-xs text-slate-300 gap-2">
          <div className="flex items-center space-x-2 text-[11px]">
            <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>
              <strong>Statutory Requirement:</strong> Employers must serve notice 30 days in advance to execute QID renewals with Metrash2 & Ministry of Labour (MoL) with zero lapse in legal residency.
            </span>
          </div>

          <div className="flex items-center space-x-2 text-[11px] bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-700">
            <span className="text-slate-400">Reference Date:</span>
            <input
              type="date"
              value={referenceDateStr}
              onChange={(e) => setReferenceDateStr(e.target.value)}
              className="bg-transparent text-white font-mono text-xs focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between shadow-lg animate-in fade-in">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-emerald-400 hover:text-emerald-200">
            Dismiss
          </button>
        </div>
      )}

      {/* 2. KPI METRIC CARDS */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {/* Urgent 30-day Window */}
        <div 
          onClick={() => setActiveFilterTab('urgent30')}
          className={`cursor-pointer rounded-2xl p-4 border transition-all ${
            activeFilterTab === 'urgent30'
              ? 'bg-amber-500/20 border-amber-500 shadow-lg shadow-amber-500/10'
              : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
              30d Advance Notice
            </span>
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
            </span>
          </div>
          <div className="text-2xl font-black text-white">{stats.urgent30Count}</div>
          <div className="text-[10px] text-amber-300/80 mt-1">QID Expiry &lt;= 30 Days (Urgent)</div>
        </div>

        {/* Overdue / Expired */}
        <div 
          onClick={() => setActiveFilterTab('overdue')}
          className={`cursor-pointer rounded-2xl p-4 border transition-all ${
            activeFilterTab === 'overdue'
              ? 'bg-rose-500/20 border-rose-500 shadow-lg shadow-rose-500/10'
              : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-rose-400 uppercase tracking-wider">
              Expired / Overdue
            </span>
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
          </div>
          <div className="text-2xl font-black text-rose-300">{stats.overdueCount}</div>
          <div className="text-[10px] text-rose-400/80 mt-1">Immediate MoI Action Req.</div>
        </div>

        {/* Upcoming 31-60 Days */}
        <div 
          onClick={() => setActiveFilterTab('upcoming60')}
          className={`cursor-pointer rounded-2xl p-4 border transition-all ${
            activeFilterTab === 'upcoming60'
              ? 'bg-sky-500/20 border-sky-500 shadow-lg shadow-sky-500/10'
              : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-sky-400 uppercase tracking-wider">
              Upcoming (31-60d)
            </span>
            <Clock className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="text-2xl font-black text-white">{stats.upcoming60Count}</div>
          <div className="text-[10px] text-slate-400 mt-1">Advance Review Stage</div>
        </div>

        {/* Notices Served */}
        <div 
          onClick={() => setActiveFilterTab('all')}
          className="rounded-2xl p-4 border bg-slate-900/80 border-slate-800 transition"
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
              Notices Served
            </span>
            <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-white">{stats.noticesServedCount}</div>
          <div className="text-[10px] text-slate-400 mt-1">Letters Issued to Staff</div>
        </div>

        {/* Total Anupom Staff */}
        <div 
          onClick={() => setActiveFilterTab('all')}
          className={`cursor-pointer rounded-2xl p-4 border transition-all col-span-2 md:col-span-1 ${
            activeFilterTab === 'all'
              ? 'bg-slate-800 border-amber-500/60'
              : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              {getCompanyShortName(company?.name)} Staff
            </span>
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-2xl font-black text-white">{stats.totalAnupom}</div>
          <div className="text-[10px] text-emerald-400 mt-1">Directly Sponsored</div>
        </div>
      </div>

      {/* 3. FILTERS & SEARCH BAR */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        
        {/* Tab Selection */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setActiveFilterTab('urgent30')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 ${
              activeFilterTab === 'urgent30'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <span>Urgent: &lt;= 30 Days</span>
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
              activeFilterTab === 'urgent30' ? 'bg-slate-950 text-amber-400' : 'bg-amber-500/20 text-amber-300'
            }`}>
              {stats.urgent30Count}
            </span>
          </button>

          <button
            onClick={() => setActiveFilterTab('overdue')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 ${
              activeFilterTab === 'overdue'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-600/20'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <span>Expired / Overdue</span>
            {stats.overdueCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-black bg-rose-950 text-rose-300">
                {stats.overdueCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveFilterTab('upcoming60')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 ${
              activeFilterTab === 'upcoming60'
                ? 'bg-sky-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <span>Upcoming (31-60d)</span>
            <span className="text-[10px] text-slate-400">({stats.upcoming60Count})</span>
          </button>

          <button
            onClick={() => setActiveFilterTab('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
              activeFilterTab === 'all'
                ? 'bg-slate-700 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            All {getCompanyShortName(company?.name)} Staff ({stats.totalAnupom})
          </button>
        </div>

        {/* Search & Department Selector */}
        <div className="flex items-center space-x-2">
          <div className="relative flex-1 md:w-60">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by name, ID, QID..."
              className="w-full bg-slate-800/80 border border-slate-700 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
          >
            <option value="all">All Departments</option>
            {departments.map((d: any) => {
              const id = typeof d === 'object' && d !== null ? (d.id || d.name) : String(d);
              const name = typeof d === 'object' && d !== null ? (d.name || d.code || d.id) : String(d);
              return <option key={id} value={name}>{name}</option>;
            })}
          </select>
        </div>

      </div>

      {/* 4. MAIN CONTRACT RENEWAL TABLE */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
        
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center space-x-2">
              <span>{getCompanyShortName(company?.name)} Contract Renewal Register</span>
              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-[10px] text-slate-400 font-mono">
                Showing {filteredList.length} of {employeesWithRenewalData.length} records
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Automated renewal letters reflect employee's registered wage components, continuous service, and statutory benefits.
            </p>
          </div>

          <div className="flex items-center space-x-2 text-xs">
            <span className="text-slate-400">Sponsor Scope:</span>
            <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 font-bold border border-amber-500/20 text-[11px]">
              {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}
            </span>
          </div>
        </div>

        {filteredList.length === 0 ? (
          <div className="p-12 text-center text-slate-500 space-y-2">
            <CheckCircle2 className="w-10 h-10 text-emerald-500/60 mx-auto" />
            <h4 className="text-sm font-bold text-slate-300">No Pending Contract Renewals in this Category</h4>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              All employee QIDs in this filter are currently valid beyond the selected notification threshold.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/70 text-[11px] font-bold uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">Employee Details</th>
                  <th className="py-3 px-4">QID & Expiry (30d Advance)</th>
                  <th className="py-3 px-4">Department / Site</th>
                  <th className="py-3 px-4">Tenure & Contract</th>
                  <th className="py-3 px-4">Gross Wage (WPS)</th>
                  <th className="py-3 px-4">Renewal Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredList.map((emp) => {
                  const isUrgent = emp.daysToQidExpiry >= 0 && emp.daysToQidExpiry <= 30;
                  const isExpired = emp.daysToQidExpiry < 0;
                  const tenure = calculateTenure(emp.doj, referenceDateStr);

                  return (
                    <tr 
                      key={emp.id} 
                      className={`hover:bg-slate-800/40 transition group ${
                        isUrgent ? 'bg-amber-950/10' : isExpired ? 'bg-rose-950/10' : ''
                      }`}
                    >
                      {/* Employee Details */}
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-3">
                          <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-white shadow-sm flex-shrink-0">
                            {emp.name.charAt(0)}
                          </div>
                          <div>
                            <div className="font-bold text-white group-hover:text-amber-400 transition flex items-center space-x-1.5">
                              <span>{emp.name}</span>
                              <span className="text-[10px] text-slate-500 font-mono">#{emp.empNo}</span>
                            </div>
                            <div className="text-[11px] text-slate-400">{emp.designation}</div>
                            <div className="text-[10px] text-slate-500">{emp.nationality}</div>
                          </div>
                        </div>
                      </td>

                      {/* QID & Expiry Countdown */}
                      <td className="py-3 px-4">
                        <div className="space-y-1">
                          <div className="font-mono font-bold text-sky-400 flex items-center space-x-1">
                            <span>{emp.qid}</span>
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(emp.qid);
                                setToastMessage(`Copied QID ${emp.qid} to clipboard`);
                                setTimeout(() => setToastMessage(null), 2500);
                              }}
                              className="text-slate-500 hover:text-white"
                              title="Copy QID"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                          </div>
                          
                          <div className="text-[11px] text-slate-300">
                            Expires: <strong>{emp.qidExpiry || 'N/A'}</strong>
                          </div>

                          {/* Dynamic Countdown Badge */}
                          {isExpired ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                              <AlertTriangle className="w-3 h-3" />
                              <span>Expired {Math.abs(emp.daysToQidExpiry)}d ago</span>
                            </span>
                          ) : isUrgent ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 animate-pulse">
                              <Clock className="w-3 h-3" />
                              <span>{emp.daysToQidExpiry}d left (30d Window)</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-800 text-slate-400">
                              <span>In {emp.daysToQidExpiry} days</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Department / Site */}
                      <td className="py-3 px-4">
                        <div className="text-slate-200 font-medium">{emp.department}</div>
                        <div className="text-[11px] text-slate-500">{emp.project || 'HQ Operations'}</div>
                      </td>

                      {/* Continuous Tenure & Contract Type */}
                      <td className="py-3 px-4">
                        <div className="text-emerald-400 font-semibold">{tenure.text}</div>
                        <div className="text-[11px] text-slate-400">
                          {emp.contractType === 'unlimited' ? 'Unlimited Term' : 'Limited Term'}
                        </div>
                        <div className="text-[10px] text-slate-500">Joined: {emp.doj}</div>
                      </td>

                      {/* Wage Schedule */}
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-white">
                          QAR {emp.grossSalary?.toLocaleString() || 0}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Basic: QAR {emp.basicSalary?.toLocaleString() || 0}
                        </div>
                      </td>

                      {/* Renewal Status */}
                      <td className="py-3 px-4">
                        <div className="space-y-1">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            emp.renewalStatus === 'Renewed & Completed'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : emp.renewalStatus === 'Employee Accepted'
                              ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                              : emp.renewalStatus === '30-Day Notice Served'
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          }`}>
                            {emp.renewalStatus}
                          </span>

                          {emp.letterRefNo && (
                            <div className="text-[10px] text-slate-500 font-mono">
                              Ref: {emp.letterRefNo}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Action Buttons */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          {/* Generate Letter Button */}
                          <button
                            onClick={() => handleOpenLetterModal(emp)}
                            className="bg-amber-500/20 hover:bg-amber-500 hover:text-slate-950 text-amber-300 border border-amber-500/40 px-2.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1 shadow-sm active:scale-95"
                            title="Generate official Qatar Labor Law renewal letter"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Renewal Letter</span>
                          </button>

                          {/* Quick Print Button */}
                          <button
                            onClick={() => handleQuickPrint(emp)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 transition"
                            title="Quick Print Notice"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>

                          {/* Quick PDF Download */}
                          <button
                            onClick={() => handleQuickDownloadPdf(emp)}
                            className="group p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 hover:text-white border border-slate-700 transition"
                            title="Download PDF"
                          >
                            <PdfDownloadIcon size={16} />
                          </button>

                          {/* Mark Renewed Dropdown/Button */}
                          <button
                            onClick={() => handleExtendQidAndContract(emp)}
                            className="p-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500 hover:text-slate-950 text-emerald-400 border border-emerald-500/30 transition"
                            title="Mark Renewed & Extend QID by 1 Year"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

      </div>

      {/* 5. STATUTORY QATAR LABOUR LAW EXPLANATORY GUIDE */}
      <div className="p-4 md:p-5 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-3">
        <div className="flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-amber-400">
          <Info className="w-4 h-4" />
          <span>Legal Framework: Qatar Labour Law Contract Renewal Directives</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-400">
          <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-1">
            <h5 className="font-bold text-white text-[11px]">Law No. 14 of 2004 (Article 40)</h5>
            <p className="text-[11px] leading-relaxed">
              Limited employment contracts can be renewed for identical or agreed periods upon mutual consent. If performance continues post-expiry without formal agreement, it converts automatically into an indefinite (unlimited) contract.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-1">
            <h5 className="font-bold text-white text-[11px]">Continuous Service & EOSB (Article 54)</h5>
            <p className="text-[11px] leading-relaxed">
              Contract renewal does not interrupt service. End of Service Gratuity (EOSB) rights continue to accrue uninterrupted from the original Date of Joining (`doj`) and are payable upon final separation.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-1">
            <h5 className="font-bold text-white text-[11px]">Residency & QID Liability (Law 21/2015)</h5>
            <p className="text-[11px] leading-relaxed">
              Employers are prohibited by law from charging workers for QID or residency renewals. {company?.name || 'The company'} covers 100% of all Metrash2 and Ministry of Labour fees with zero salary deductions.
            </p>
          </div>
        </div>
      </div>

      {/* 6. MODAL GENERATOR */}
      <ContractRenewalLetterModal
        isOpen={showLetterModal}
        onClose={() => {
          setShowLetterModal(false);
          setSelectedEmployeeForLetter(null);
        }}
        employee={selectedEmployeeForLetter}
        onSavedToVault={() => {
          setToastMessage('Letter saved to Employee Vault!');
          setTimeout(() => setToastMessage(null), 3000);
        }}
        onMarkNoticeServed={(empId, refNo, noticeDate) => {
          handleMarkNoticeServed(empId, refNo, noticeDate);
        }}
      />

      {pendingBatchPrintStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-white">Batch Print Contract Renewal Notices?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Generate and print Contract Renewal Notices for all <strong className="text-white">{pendingBatchPrintStaff.length}</strong> employee(s) with QID expiring within 30 days?
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingBatchPrintStaff(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmBatchPrintAll30Days}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow"
              >
                Generate & Print ({pendingBatchPrintStaff.length})
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
