import React, { useState, useMemo } from 'react';
import { 
  Calendar, 
  Clock, 
  Award, 
  Shuffle, 
  DollarSign, 
  TrendingUp, 
  TrendingDown, 
  Briefcase, 
  Building2, 
  Plus, 
  CheckCircle2, 
  AlertCircle, 
  ArrowRight, 
  Paperclip, 
  Check, 
  X,
  UserCheck,
  FileText,
  Lock
} from 'lucide-react';
import { 
  Employee, 
  EmployeeCareerHistoryRecord, 
  EmployeeHistoryChangeType, 
  UserRole 
} from '../types';
import { 
  calculateCareerHistorySummary, 
  calculateSalaryDiff 
} from '../utils/careerHistoryUtils';
import { useHR } from '../context/HRContext';

interface EmployeeCareerHistoryTabProps {
  employee: Employee;
  historyRecords: EmployeeCareerHistoryRecord[];
  currentRole: UserRole;
  onOpenChangeModal: () => void;
  onApproveRecord?: (historyId: string) => void;
  onRejectRecord?: (historyId: string) => void;
  onToggleProration?: (historyId: string, prorateMidMonth: boolean) => void;
}

export const EmployeeCareerHistoryTab: React.FC<EmployeeCareerHistoryTabProps> = ({
  employee,
  historyRecords,
  currentRole,
  onOpenChangeModal,
  onApproveRecord,
  onRejectRecord,
  onToggleProration
}) => {
  const [filterType, setFilterType] = useState<'All' | 'Position' | 'Salary' | 'Department' | 'Project'>('All');

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Filter records specifically for this employee and sort newest first
  const empRecords = useMemo(() => {
    return historyRecords
      .filter(h => h.employeeId === employee.id || h.employeeNumber === employee.empNo)
      .sort((a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime());
  }, [historyRecords, employee]);

  // Summary statistics
  const summary = useMemo(() => {
    return calculateCareerHistorySummary(employee, empRecords);
  }, [employee, empRecords]);

  // Counts for filter chips
  const counts = useMemo(() => {
    return {
      all: empRecords.length,
      position: empRecords.filter(r => r.changeType === 'Position' || (r.changeType === 'Combined' && r.newPosition)).length,
      salary: empRecords.filter(r => r.changeType === 'Salary' || (r.changeType === 'Combined' && r.newTotalSalary)).length,
      department: empRecords.filter(r => r.changeType === 'Department' || (r.changeType === 'Combined' && r.newDepartment)).length,
      project: empRecords.filter(r => r.changeType === 'Project' || Boolean(r.newProject || r.oldProject)).length
    };
  }, [empRecords]);

  // Filtered timeline records
  const filteredRecords = useMemo(() => {
    if (filterType === 'All') return empRecords;
    if (filterType === 'Position') {
      return empRecords.filter(r => r.changeType === 'Position' || (r.changeType === 'Combined' && r.newPosition));
    }
    if (filterType === 'Salary') {
      return empRecords.filter(r => r.changeType === 'Salary' || (r.changeType === 'Combined' && r.newTotalSalary));
    }
    if (filterType === 'Department') {
      return empRecords.filter(r => r.changeType === 'Department' || (r.changeType === 'Combined' && r.newDepartment));
    }
    if (filterType === 'Project') {
      return empRecords.filter(r => r.changeType === 'Project' || Boolean(r.newProject || r.oldProject));
    }
    return empRecords;
  }, [empRecords, filterType]);

  const { currentUser, canViewSalary } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const canApprove = currentRole === 'Super Admin' || currentRole === 'General Manager' || currentRole === 'HR Admin';

  return (
    <div className="space-y-5">
      
      {/* 1. SUMMARY STRIP AT TOP */}
      <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
          <div>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-1.5">
              <span>Career Trajectory Summary</span>
              <span className="text-cyan-400 font-mono text-[11px] normal-case">
                ({empRecords.length} milestones recorded)
              </span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Cumulative historical progression for Qatar employment contract lifecycle
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenChangeModal}
            className="self-start sm:self-auto bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow transition shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>{canViewFinancial ? 'Change Position / Salary / Dept' : 'Change Position / Dept'}</span>
          </button>
        </div>

        {/* Summary Metric Cards */}
        <div className={`grid grid-cols-2 ${canViewFinancial ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-3 pt-3 text-center`}>
          
          {/* Joining Date */}
          <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl p-2.5 flex flex-col justify-between">
            <span className="text-[10px] text-slate-400 font-medium flex items-center justify-center space-x-1">
              <Calendar className="w-3 h-3 text-cyan-400" />
              <span>Joining Date</span>
            </span>
            <span className="font-mono font-bold text-white text-xs mt-1">
              {summary.joiningDate}
            </span>
          </div>

          {/* Total Years of Service */}
          <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl p-2.5 flex flex-col justify-between">
            <span className="text-[10px] text-slate-400 font-medium flex items-center justify-center space-x-1">
              <Clock className="w-3 h-3 text-purple-400" />
              <span>Years of Service</span>
            </span>
            <span className="font-mono font-bold text-purple-300 text-xs mt-1">
              {summary.totalYearsOfService}
            </span>
          </div>

          {/* Number of Promotions */}
          <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl p-2.5 flex flex-col justify-between">
            <span className="text-[10px] text-slate-400 font-medium flex items-center justify-center space-x-1">
              <Award className="w-3 h-3 text-amber-400" />
              <span>Promotions</span>
            </span>
            <span className="font-mono font-bold text-amber-300 text-xs mt-1">
              {summary.promotionsCount}
            </span>
          </div>

          {/* Number of Transfers */}
          <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl p-2.5 flex flex-col justify-between">
            <span className="text-[10px] text-slate-400 font-medium flex items-center justify-center space-x-1">
              <Shuffle className="w-3 h-3 text-sky-400" />
              <span>Transfers</span>
            </span>
            <span className="font-mono font-bold text-sky-300 text-xs mt-1">
              {summary.transfersCount}
            </span>
          </div>

          {/* Last Salary Revision Date */}
          {canViewFinancial && (
            <div className="bg-slate-900/90 border border-slate-800/80 rounded-xl p-2.5 flex flex-col justify-between col-span-2 sm:col-span-1">
              <span className="text-[10px] text-slate-400 font-medium flex items-center justify-center space-x-1">
                <DollarSign className="w-3 h-3 text-emerald-400" />
                <span>Last Salary Rev.</span>
              </span>
              <span className="font-mono font-bold text-emerald-300 text-xs mt-1 truncate" title={summary.lastSalaryRevisionDate}>
                {summary.lastSalaryRevisionDate}
              </span>
            </div>
          )}

        </div>
      </div>

      {/* 2. FILTER CHIPS */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-1.5 text-xs">
          <span className="text-slate-400 text-[11px] font-medium mr-1">Filter Timeline:</span>
          
          <button
            type="button"
            onClick={() => setFilterType('All')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
              filterType === 'All' 
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm' 
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            All ({counts.all})
          </button>

          <button
            type="button"
            onClick={() => setFilterType('Position')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
              filterType === 'Position' 
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm' 
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Briefcase className="w-3 h-3" />
            <span>Position ({counts.position})</span>
          </button>

          {canViewFinancial && (
            <button
              type="button"
              onClick={() => setFilterType('Salary')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
                filterType === 'Salary' 
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm' 
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <DollarSign className="w-3 h-3" />
              <span>Salary ({counts.salary})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setFilterType('Department')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
              filterType === 'Department' 
                ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-sm' 
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Building2 className="w-3 h-3" />
            <span>Department ({counts.department})</span>
          </button>

          <button
            type="button"
            onClick={() => setFilterType('Project')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
              filterType === 'Project' 
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm' 
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shuffle className="w-3 h-3" />
            <span>Project ({counts.project})</span>
          </button>
        </div>

        <span className="text-[11px] text-slate-500 font-mono">
          Sorted Newest First • Immutable Log
        </span>
      </div>

      {/* 3. TIMELINE CARDS (NEWEST FIRST) */}
      <div className="space-y-4">
        {filteredRecords.length === 0 ? (
          <div className="bg-slate-950/40 border border-slate-800/80 rounded-2xl p-8 text-center text-slate-400 space-y-2">
            <FileText className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-xs font-semibold text-slate-300">No Career History Records Found</p>
            <p className="text-[11px] text-slate-500 max-w-sm mx-auto">
              No matching records for {filterType} filter. Click &quot;Change Position / Salary / Dept&quot; above to log an official update.
            </p>
          </div>
        ) : (
          <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-800">
            {filteredRecords.map((record) => {
              const isFuture = record.effectiveDate > todayStr;
              const isPending = record.approvalStatus === 'Pending';
              const isRejected = record.approvalStatus === 'Rejected';
              const isApproved = record.approvalStatus === 'Approved';

              // Salary diff calculations
              const salDiff = record.oldTotalSalary && record.newTotalSalary 
                ? calculateSalaryDiff(record.oldTotalSalary, record.newTotalSalary)
                : null;

              return (
                <div 
                  key={record.id}
                  className={`relative bg-slate-950/70 border rounded-2xl p-4 transition shadow-sm ${
                    isPending 
                      ? 'border-amber-500/40 bg-amber-950/10'
                      : isRejected
                        ? 'border-rose-500/30 opacity-75'
                        : isFuture
                          ? 'border-cyan-500/40 bg-cyan-950/10'
                          : 'border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {/* Timeline Node Icon */}
                  <div className={`absolute -left-6 top-4 w-5 h-5 rounded-full border-2 flex items-center justify-center text-[10px] bg-slate-900 ${
                    isPending
                      ? 'border-amber-400 text-amber-400'
                      : isRejected
                        ? 'border-rose-400 text-rose-400'
                        : isFuture
                          ? 'border-cyan-400 text-cyan-400'
                          : 'border-emerald-400 text-emerald-400'
                  }`}>
                    <div className={`w-2 h-2 rounded-full ${
                      isPending ? 'bg-amber-400' : isRejected ? 'bg-rose-400' : isFuture ? 'bg-cyan-400' : 'bg-emerald-400'
                    }`} />
                  </div>

                  {/* Header Row: Date, Change Type, Reason & Status */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80 text-xs">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-white text-xs flex items-center space-x-1">
                        <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Effective: {record.effectiveDate}</span>
                      </span>

                      {/* Future Scheduled Badge */}
                      {isFuture && isApproved && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                          Scheduled
                        </span>
                      )}

                      {/* Change Type Badge */}
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        record.changeType === 'Position'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          : record.changeType === 'Salary'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                            : record.changeType === 'Department'
                              ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                              : 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                      }`}>
                        {record.changeType}
                      </span>

                      {/* Reason */}
                      <span className="text-[11px] font-semibold text-slate-300 bg-slate-800 px-2 py-0.5 rounded-md">
                        {record.reason}
                      </span>
                    </div>

                    {/* Approval Status Badge */}
                    <div className="flex items-center space-x-2">
                      {isApproved && (
                        <span className="text-[11px] font-bold text-emerald-400 flex items-center space-x-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Approved</span>
                        </span>
                      )}
                      {isPending && (
                        <span className="text-[11px] font-bold text-amber-400 flex items-center space-x-1 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/30">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                          <span>Pending Approval</span>
                        </span>
                      )}
                      {isRejected && (
                        <span className="text-[11px] font-bold text-rose-400 flex items-center space-x-1">
                          <X className="w-3.5 h-3.5 text-rose-400" />
                          <span>Rejected</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Body: Old to New Value Visual Comparison */}
                  <div className="py-3 space-y-2.5 text-xs">
                    
                    {/* Position Change Display */}
                    {(record.newPosition || record.oldPosition) && (
                      <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <Briefcase className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="text-slate-400 text-[11px] font-medium">Position:</span>
                        </div>
                        <div className="flex items-center space-x-2 font-semibold">
                          <span className="text-slate-400 line-through">
                            {record.oldPosition || 'Prior Appointment'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span className="text-white font-bold text-xs bg-amber-500/10 px-2 py-0.5 rounded text-amber-300 border border-amber-500/20">
                            {record.newPosition}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Department Change Display */}
                    {(record.newDepartment || record.oldDepartment) && (
                      <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <Building2 className="w-4 h-4 text-purple-400 shrink-0" />
                          <span className="text-slate-400 text-[11px] font-medium">Department:</span>
                        </div>
                        <div className="flex items-center space-x-2 font-semibold">
                          <span className="text-slate-400 line-through">
                            {record.oldDepartment || 'Initial Unit'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span className="text-white font-bold text-xs bg-purple-500/10 px-2 py-0.5 rounded text-purple-300 border border-purple-500/20">
                            {record.newDepartment}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Project Change Display */}
                    {(record.newProject || record.oldProject) && (
                      <div className="bg-slate-900/60 p-2.5 rounded-xl border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center space-x-2">
                          <Shuffle className="w-4 h-4 text-cyan-400 shrink-0" />
                          <span className="text-slate-400 text-[11px] font-medium">Project Allocation:</span>
                        </div>
                        <div className="flex items-center space-x-2 font-semibold">
                          <span className="text-slate-400 line-through">
                            {record.oldProject || 'Prior Project'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="text-white font-bold text-xs bg-cyan-500/10 px-2 py-0.5 rounded text-cyan-300 border border-cyan-500/20">
                            {record.newProject || 'Unassigned Project'}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Salary Change Display with prominent difference & percentage */}
                    {record.newTotalSalary !== undefined && (
                      canViewFinancial ? (
                        <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800/80 space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono">
                            <div className="flex items-center space-x-2 font-sans">
                              <DollarSign className="w-4 h-4 text-emerald-400 shrink-0" />
                              <span className="text-slate-400 text-[11px] font-medium">Monthly Gross Pay:</span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {record.oldTotalSalary ? (
                                <>
                                  <span className="text-slate-400 line-through text-xs">
                                    QAR {record.oldTotalSalary.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                  </span>
                                  <ArrowRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                </>
                              ) : null}

                              <span className="text-white font-bold text-xs bg-slate-950 px-2 py-0.5 rounded border border-slate-700">
                                QAR {record.newTotalSalary.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                              </span>

                              {/* Difference Pill (Green for increase, Red for decrease) */}
                              {salDiff && (
                                <span className={`inline-flex items-center space-x-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border shadow-sm ${
                                  salDiff.isIncrease
                                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                    : salDiff.isDecrease
                                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                      : 'bg-slate-800 text-slate-400 border-slate-700'
                                }`}>
                                  {salDiff.isIncrease && <TrendingUp className="w-3 h-3 text-emerald-400" />}
                                  {salDiff.isDecrease && <TrendingDown className="w-3 h-3 text-rose-400" />}
                                  <span>{salDiff.formattedDiff} ({salDiff.formattedPercentage})</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Breakdown line (Basic & All Allowances including Overtime Allowance) */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1.5 border-t border-slate-800/60 text-[11px] font-mono text-slate-400">
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Basic Salary:</span>
                              <span className="text-slate-200">
                                QAR {(record.newBasicSalary ?? 0).toLocaleString()}
                              </span>
                              {record.oldBasicSalary !== undefined && record.oldBasicSalary !== record.newBasicSalary && (
                                <span className="block text-[10px] text-slate-500 line-through">
                                  QAR {record.oldBasicSalary.toLocaleString()}
                                </span>
                              )}
                            </div>
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Housing:</span>
                              <span className="text-slate-300">
                                QAR {(record.newAllowances?.housing ?? 0).toLocaleString()}
                              </span>
                              {record.oldAllowances?.housing !== undefined && record.oldAllowances.housing !== (record.newAllowances?.housing ?? 0) && (
                                <span className="block text-[10px] text-slate-500 line-through">
                                  QAR {record.oldAllowances.housing.toLocaleString()}
                                </span>
                              )}
                            </div>
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Transport:</span>
                              <span className="text-slate-300">
                                QAR {(record.newAllowances?.transport ?? 0).toLocaleString()}
                              </span>
                              {record.oldAllowances?.transport !== undefined && record.oldAllowances.transport !== (record.newAllowances?.transport ?? 0) && (
                                <span className="block text-[10px] text-slate-500 line-through">
                                  QAR {record.oldAllowances.transport.toLocaleString()}
                                </span>
                              )}
                            </div>
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Food:</span>
                              <span className="text-slate-300">
                                QAR {(record.newAllowances?.food ?? 0).toLocaleString()}
                              </span>
                              {record.oldAllowances?.food !== undefined && record.oldAllowances.food !== (record.newAllowances?.food ?? 0) && (
                                <span className="block text-[10px] text-slate-500 line-through">
                                  QAR {record.oldAllowances.food.toLocaleString()}
                                </span>
                              )}
                            </div>
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Overtime Allowance:</span>
                              <span className="text-cyan-300 font-semibold">
                                QAR {(record.newAllowances?.ot ?? 0).toLocaleString()}
                              </span>
                              {record.oldAllowances?.ot !== undefined && record.oldAllowances.ot !== (record.newAllowances?.ot ?? 0) && (
                                <span className="block text-[10px] text-slate-500 line-through">
                                  QAR {record.oldAllowances.ot.toLocaleString()}
                                </span>
                              )}
                            </div>
                            <div>
                              <span className="font-sans text-[10px] text-slate-500 block">Other Allowances:</span>
                              <span className="text-slate-300">
                                QAR {(record.newAllowances?.other ?? 0).toLocaleString()}
                              </span>
                              {record.oldAllowances?.other !== undefined && record.oldAllowances.other !== (record.newAllowances?.other ?? 0) && (
                                <span className="block text-[10px] text-slate-500 line-through">
                                  QAR {record.oldAllowances.other.toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-slate-900/60 p-2.5 rounded-xl border border-amber-500/30 flex items-center space-x-2 text-[11px] text-amber-300">
                          <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          <span>Salary revision figures restricted to HR, General Manager, Super Admin & Management.</span>
                        </div>
                      )
                    )}

                    {/* Remarks Text */}
                    {record.remarks && (
                      <p className="text-[11px] text-slate-300 italic bg-slate-950/40 p-2 rounded-lg border border-slate-800/40">
                        &quot;{record.remarks}&quot;
                      </p>
                    )}

                    {/* Attachment preview if present */}
                    {record.attachment && (
                      <div className="flex items-center space-x-2 pt-1 text-[11px]">
                        <Paperclip className="w-3.5 h-3.5 text-cyan-400" />
                        <span className="text-slate-400">Supporting Document:</span>
                        {record.attachment.url ? (
                          <a
                            href={record.attachment.url}
                            download={record.attachment.name}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-cyan-300 hover:text-cyan-200 font-mono font-medium underline flex items-center space-x-1"
                          >
                            <span>{record.attachment.name}</span>
                            {record.attachment.fileSize && (
                              <span className="text-slate-500 text-[10px]">({record.attachment.fileSize})</span>
                            )}
                          </a>
                        ) : (
                          <span className="text-slate-300 font-mono">{record.attachment.name}</span>
                        )}
                      </div>
                    )}

                  </div>

                  {/* Footer: Recorded by, Approved by & Action Buttons */}
                  <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <div className="flex items-center space-x-3">
                      <span>Recorded by: <strong className="text-slate-300">{record.recordedBy}</strong></span>
                      {record.approvedBy && (
                        <span>• Approved by: <strong className="text-emerald-400">{record.approvedBy}</strong> ({record.approvalDate})</span>
                      )}
                    </div>

                    {/* Pending Approval Action Buttons for HR Admin / Super Admin / GM */}
                    {isPending && canApprove && onApproveRecord && onRejectRecord && (
                      <div className="flex items-center space-x-2">
                        <button
                          type="button"
                          onClick={() => onApproveRecord(record.id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center space-x-1 transition shadow cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Approve & Apply</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRejectRecord(record.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 border border-rose-500/40 font-semibold text-[11px] flex items-center space-x-1 transition cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}

                    {/* Payroll Proration Mode Toggle for Approved Mid-Month Salary Revisions */}
                    {isApproved &&
                      record.reason !== 'Initial Joining' &&
                      (record.changeType === 'Salary' || record.changeType === 'Combined' || record.newBasicSalary !== undefined) &&
                      record.effectiveDate &&
                      record.effectiveDate.split('-')[2] !== '01' && (
                      <div className="flex items-center space-x-2">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          record.prorateMidMonth
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}>
                          {record.prorateMidMonth ? 'Payroll: Mid-Month Prorated' : 'Payroll: Full Month Salary'}
                        </span>
                        {canApprove && onToggleProration && (
                          <button
                            type="button"
                            onClick={() => onToggleProration(record.id, !record.prorateMidMonth)}
                            className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[10px] font-semibold transition cursor-pointer"
                            title="Switch whether payroll applies full new salary or prorates mid-month"
                          >
                            {record.prorateMidMonth ? 'Apply Full Month' : 'Prorate Mid-Month'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
};
