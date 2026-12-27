import React, { useMemo } from 'react';
import {
  Users,
  ShieldCheck,
  FileCheck2,
  Plane,
  UserCheck,
  AlertTriangle,
  Building2,
  ArrowUpRight,
  Lock,
  CheckCircle2,
  Briefcase,
  ClipboardCheck,
  FileText
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import {
  RECRUITMENT_PIPELINE_STAGES,
  RecruitmentPipelineStage,
  canViewSalary
} from '../../types';
import {
  calculateChecklistPercentage,
  checkPassportValidityForVisa
} from '../../utils/recruitmentHelpers';

export type RecruitmentModuleTab = 'dashboard' | 'manpower-requisition' | 'pipeline-8stage' | 'pipeline' | 'onboarding' | 'offer-letters';

interface RecruitmentDashboardViewProps {
  onNavigateTab: (tab: RecruitmentModuleTab) => void;
  onOpenPipelineStage: (stage: RecruitmentPipelineStage) => void;
  onOpenCandidate: (candidateId: string) => void;
}

export const RecruitmentDashboardView: React.FC<RecruitmentDashboardViewProps> = ({
  onNavigateTab,
  onOpenPipelineStage,
  onOpenCandidate
}) => {
  const {
    recruitmentCandidates,
    jobPostings,
    jobApplicants,
    onboardingCandidates,
    departments,
    manpowerRequisitions = [],
    requisitionApprovals = [],
    currentRole,
    currentUser
  } = useHR();

  const canViewFinancial = canViewSalary(currentRole, currentUser);

  const metrics = useMemo(() => {
    const active8Stage = recruitmentCandidates.filter(c => c.exitStatus === 'Active');
    const converted8Stage = recruitmentCandidates.filter(c => c.exitStatus === 'Converted to Employee');
    const exited8Stage = recruitmentCandidates.filter(
      c => c.exitStatus === 'Rejected' || c.exitStatus === 'Withdrawn' || c.exitStatus === 'No-Show'
    );

    const onboardingActive = onboardingCandidates.filter(c => c.stage !== 'Joined');
    const onboardingJoined = onboardingCandidates.filter(c => c.stage === 'Joined');
    const onboardingReady = onboardingCandidates.filter(c => c.stage === 'Ready to Join');
    const onboardingOffersIssued = onboardingCandidates.filter(
      c => c.offerStatus === 'Issued' && c.stage !== 'Joined'
    );

    const atsHired = jobApplicants.filter(a => a.stage === 'Hired');
    const atsActive = jobApplicants.filter(a => a.stage !== 'Hired');

    // Stage breakdown across 8-stage pipeline (Active vs Total)
    const stageBreakdown = RECRUITMENT_PIPELINE_STAGES.map((stage, index) => {
      const inStage = recruitmentCandidates.filter(c => c.currentStage === stage);
      const activeCount = inStage.filter(c => c.exitStatus === 'Active').length;
      const totalCount = inStage.length;
      return {
        index: index + 1,
        stage,
        activeCount,
        totalCount
      };
    });

    // Mobilization & Visa/QVC bottlenecks across active 8-stage candidates
    const passportAlerts = active8Stage
      .filter(c => {
        const idx = RECRUITMENT_PIPELINE_STAGES.indexOf(c.currentStage);
        if (idx > 3) return false; // Past Visa issuance
        return !checkPassportValidityForVisa(c.passportExpiry).valid;
      })
      .map(c => ({
        id: c.id,
        name: c.candidateName,
        expiry: c.passportExpiry,
        check: checkPassportValidityForVisa(c.passportExpiry)
      }));

    const offerStagePending = active8Stage.filter(
      c => c.currentStage === 'Selected' || c.currentStage === 'Offer Letter' || c.currentStage === 'Offer Signed'
    ).length;

    const visaQvcTicketPending = active8Stage.filter(
      c => c.currentStage === 'Visa' || c.currentStage === 'QVC' || c.currentStage === 'Air Ticket'
    ).length;

    const joiningStageCandidates = active8Stage.filter(c => c.currentStage === 'Joining');
    const avgChecklistPct =
      joiningStageCandidates.length > 0
        ? Math.round(
            joiningStageCandidates.reduce(
              (acc, c) => acc + calculateChecklistPercentage(c.joining.checklist),
              0
            ) / joiningStageCandidates.length
          )
        : 0;

    // Visa & QVC granular counts among active candidates
    const visaProcessing = active8Stage.filter(
      c => c.visa.status === 'Submitted' || c.visa.status === 'Under Process'
    ).length;
    const qvcScheduledOrPending = active8Stage.filter(
      c => c.currentStage === 'QVC' && c.qvc.status !== 'Cleared'
    ).length;
    const airTicketPending = active8Stage.filter(
      c => c.currentStage === 'Air Ticket' && c.airTicket.status !== 'Issued'
    ).length;

    // Department allocation across active recruitment + onboarding
    const deptMap = new Map<string, { eightStage: number; onboarding: number; ats: number }>();
    departments.forEach(d => deptMap.set(d.name, { eightStage: 0, onboarding: 0, ats: 0 }));

    active8Stage.forEach(c => {
      const curr = deptMap.get(c.department) || { eightStage: 0, onboarding: 0, ats: 0 };
      curr.eightStage += 1;
      deptMap.set(c.department, curr);
    });
    onboardingActive.forEach(c => {
      const curr = deptMap.get(c.department) || { eightStage: 0, onboarding: 0, ats: 0 };
      curr.onboarding += 1;
      deptMap.set(c.department, curr);
    });
    atsActive.forEach(a => {
      const job = jobPostings.find(j => j.id === a.jobPostingId);
      const deptName = job?.department || 'Operations';
      const curr = deptMap.get(deptName) || { eightStage: 0, onboarding: 0, ats: 0 };
      curr.ats += 1;
      deptMap.set(deptName, curr);
    });

    const deptDemand = Array.from(deptMap.entries())
      .map(([department, counts]) => ({
        department,
        ...counts,
        total: counts.eightStage + counts.onboarding + counts.ats
      }))
      .filter(d => d.total > 0)
      .sort((a, b) => b.total - a.total);

    // Sourcing & NOC readiness breakdown
    const nocReadyCount =
      atsActive.filter(a => a.hasNOC).length + onboardingActive.filter(o => o.hasNOC).length;
    const directEntryCount =
      atsActive.filter(a => !a.hasNOC).length + onboardingActive.filter(o => !o.hasNOC).length;

    // Open Requisitions summary
    const openPositionsTotal = jobPostings
      .filter(j => j.status === 'Active')
      .reduce((sum, j) => sum + Math.max(0, (j.openPositions || 0) - (j.hiredCount || 0)), 0);

    // Financial Offer Commitments (guarded by canViewFinancial when displayed)
    const committedMonthlyQAR =
      active8Stage.reduce((sum, c) => sum + (c.totalSalary || 0), 0) +
      onboardingActive.reduce((sum, c) => sum + (c.grossSalary || 0), 0);
    const activePackageCount = active8Stage.length + onboardingActive.length;
    const avgMonthlyPackageQAR =
      activePackageCount > 0 ? Math.round(committedMonthlyQAR / activePackageCount) : 0;

    // Priority Action Queue (active candidates in operational stages needing next action)
    const priorityQueue = active8Stage
      .map(c => {
        let nextAction = 'Advance workflow';
        let priorityLevel: 'high' | 'normal' = 'normal';

        if (c.currentStage === 'Selected') {
          nextAction = 'Finalize details & prepare offer';
        } else if (c.currentStage === 'Offer Letter') {
          nextAction =
            c.offerLetter.status === 'Draft' ? 'Issue official offer letter' : 'Await signed copy';
          priorityLevel = c.offerLetter.status === 'Draft' ? 'high' : 'normal';
        } else if (c.currentStage === 'Offer Signed') {
          const pwCheck = checkPassportValidityForVisa(c.passportExpiry);
          if (!pwCheck.valid) {
            nextAction = `Passport renewal needed (${pwCheck.monthsRemaining} mo left)`;
            priorityLevel = 'high';
          } else {
            nextAction = 'Submit MOI work visa application';
          }
        } else if (c.currentStage === 'Visa') {
          nextAction = `Visa: ${c.visa.status}`;
        } else if (c.currentStage === 'QVC') {
          nextAction = `QVC: ${c.qvc.status}`;
          if (c.qvc.status === 'Failed') priorityLevel = 'high';
        } else if (c.currentStage === 'Air Ticket') {
          nextAction = `Flight: ${c.airTicket.status}`;
        } else if (c.currentStage === 'Joining') {
          const pct = calculateChecklistPercentage(c.joining.checklist);
          nextAction =
            pct === 100
              ? '100% verified — ready to convert to Directory'
              : `Verify joining checklist (${pct}%)`;
          priorityLevel = pct === 100 ? 'high' : 'normal';
        }

        return {
          id: c.id,
          name: c.candidateName,
          position: c.position,
          department: c.department,
          stage: c.currentStage,
          stageNum: RECRUITMENT_PIPELINE_STAGES.indexOf(c.currentStage) + 1,
          nationality: c.nationality,
          totalSalary: c.totalSalary,
          nextAction,
          priorityLevel
        };
      })
      .sort((a, b) => (a.priorityLevel === 'high' && b.priorityLevel !== 'high' ? -1 : b.stageNum - a.stageNum))
      .slice(0, 8);

    const totalJoinedAll = converted8Stage.length + onboardingJoined.length + atsHired.length;

    // Manpower Requisition (MRF) executive summary
    const mrfTotal = manpowerRequisitions.length;
    const mrfPendingApprovals = manpowerRequisitions.filter(r =>
      ['Submitted', 'HOD Approval', 'HR Review', 'Finance/Budget Approval', 'Management/GM Approval'].includes(r.status)
    ).length;
    const mrfApprovedOpen = manpowerRequisitions.filter(r =>
      r.status === 'Approved' || r.status === 'Open for Recruitment'
    );
    const mrfOpenVacancies = mrfApprovedOpen.reduce(
      (sum, r) => sum + Math.max(0, (r.vacancies || 0) - (r.filledVacancies || 0)),
      0
    );
    const mrfOverdueSteps = requisitionApprovals.filter(
      a => a.status === 'Pending' && a.dueAt && new Date(a.dueAt).getTime() < Date.now()
    ).length;

    return {
      active8StageCount: active8Stage.length,
      convertedCount: converted8Stage.length,
      exitedCount: exited8Stage.length,
      onboardingActiveCount: onboardingActive.length,
      onboardingReadyCount: onboardingReady.length,
      offersAwaitingCount:
        offerStagePending + onboardingOffersIssued.length + atsActive.filter(a => a.stage === 'Offer Letter Issued').length,
      mobilizationQueueCount: visaQvcTicketPending,
      totalJoinedAll,
      stageBreakdown,
      passportAlerts,
      visaProcessing,
      qvcScheduledOrPending,
      airTicketPending,
      joiningStageCount: joiningStageCandidates.length,
      avgChecklistPct,
      deptDemand,
      nocReadyCount,
      directEntryCount,
      openPositionsTotal,
      openRequisitionsCount: jobPostings.filter(j => j.status === 'Active').length,
      atsActiveCount: atsActive.length,
      committedMonthlyQAR,
      avgMonthlyPackageQAR,
      priorityQueue,
      mrfTotal,
      mrfPendingApprovals,
      mrfApprovedOpenCount: mrfApprovedOpen.length,
      mrfOpenVacancies,
      mrfOverdueSteps
    };
  }, [recruitmentCandidates, jobPostings, jobApplicants, onboardingCandidates, departments, manpowerRequisitions, requisitionApprovals]);

  const maxStageCount = Math.max(1, ...metrics.stageBreakdown.map(s => s.totalCount));

  return (
    <div className="space-y-6">
      {/* Row 1: Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('pipeline-8stage')}
          className="text-left p-4 bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-xl transition-colors"
        >
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-medium uppercase tracking-wider">
            <span>Active 8-Stage Pipeline</span>
            <ShieldCheck className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white tabular-nums font-mono">
              {metrics.active8StageCount}
            </span>
            <span className="text-[11px] text-amber-400 flex items-center gap-0.5 font-medium">
              Open board <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {metrics.exitedCount} exited / {recruitmentCandidates.length} total records
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenPipelineStage('Offer Letter')}
          className="text-left p-4 bg-slate-900 border border-slate-800 hover:border-cyan-500/40 rounded-xl transition-colors"
        >
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-medium uppercase tracking-wider">
            <span>Offer Stage &amp; Review</span>
            <FileCheck2 className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white tabular-nums font-mono">
              {metrics.offersAwaitingCount}
            </span>
            <span className="text-[11px] text-cyan-400 flex items-center gap-0.5 font-medium">
              Offer queue <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            Selected, Offer Issued &amp; Signature pending
          </p>
        </button>

        <button
          type="button"
          onClick={() => onOpenPipelineStage('Visa')}
          className="text-left p-4 bg-slate-900 border border-slate-800 hover:border-sky-500/40 rounded-xl transition-colors"
        >
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-medium uppercase tracking-wider">
            <span>Visa / QVC / Travel</span>
            <Plane className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white tabular-nums font-mono">
              {metrics.mobilizationQueueCount}
            </span>
            <span className="text-[11px] text-sky-400 flex items-center gap-0.5 font-medium">
              Mobilization <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {metrics.passportAlerts.length > 0
              ? `${metrics.passportAlerts.length} passport validity alert(s)`
              : 'All active passports valid >6 mo'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('onboarding')}
          className="text-left p-4 bg-slate-900 border border-slate-800 hover:border-teal-500/40 rounded-xl transition-colors"
        >
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-medium uppercase tracking-wider">
            <span>Onboarding Flow</span>
            <ClipboardCheck className="w-4 h-4 text-teal-400" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-white tabular-nums font-mono">
              {metrics.onboardingActiveCount}
            </span>
            <span className="text-[11px] text-teal-400 flex items-center gap-0.5 font-medium">
              View flow <ArrowUpRight className="w-3 h-3" />
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {metrics.onboardingReadyCount} ready for directory transfer
          </p>
        </button>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl">
          <div className="flex items-center justify-between text-slate-400 text-[11px] font-medium uppercase tracking-wider">
            <span>Joined &amp; Transferred</span>
            <UserCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-emerald-400 tabular-nums font-mono">
              {metrics.totalJoinedAll}
            </span>
            <span className="text-[11px] text-slate-400 font-medium tabular-nums">
              {metrics.openPositionsTotal} open seats
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
            {metrics.convertedCount} 8-Stage · {metrics.totalJoinedAll - metrics.convertedCount} ATS/Onboarded
          </p>
        </div>
      </div>

      {/* Row 2: Main 12-Col Analytics Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: 8-Stage Conversion Funnel + Mobilization Bottlenecks */}
        <div className="lg:col-span-7 space-y-6">
          {/* 8-Stage Pipeline Distribution */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-white">8-Stage Mobilization Funnel</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click any stage to filter and manage candidates in the pipeline.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('pipeline-8stage')}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 whitespace-nowrap"
              >
                <span>Open Full Pipeline</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {metrics.stageBreakdown.map(row => {
                const widthPct =
                  row.totalCount > 0 ? Math.max(8, Math.round((row.totalCount / maxStageCount) * 100)) : 0;
                const isFinal = row.stage === 'Completed';

                return (
                  <button
                    key={row.stage}
                    type="button"
                    onClick={() => onOpenPipelineStage(row.stage)}
                    className="w-full text-left group p-2 -mx-2 rounded-lg hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="flex items-center justify-between text-xs mb-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-slate-500 w-5 tabular-nums">
                          0{row.index}
                        </span>
                        <span className="font-semibold text-slate-200 group-hover:text-amber-300 transition-colors truncate">
                          {row.stage}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 tabular-nums font-mono text-[11px]">
                        {!isFinal && row.activeCount !== row.totalCount && (
                          <span className="text-slate-500">{row.activeCount} active</span>
                        )}
                        <span className="font-bold text-slate-100 w-16 text-right">
                          {row.totalCount} {row.totalCount === 1 ? 'cand.' : 'cands.'}
                        </span>
                      </div>
                    </div>

                    <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden border border-slate-800/80">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isFinal
                            ? 'bg-emerald-500'
                            : row.index >= 4 && row.index <= 6
                            ? 'bg-sky-500'
                            : 'bg-amber-500'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compliance & Mobilization Monitor */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-white">Pre-Joining &amp; Mobilization Status</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Qatar Immigration, QVC medical/biometrics, flight scheduling, and arrival verification.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">Visa In Processing</div>
                <div className="text-lg font-bold text-white font-mono tabular-nums mt-1">
                  {metrics.visaProcessing}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">MOI submissions</div>
              </div>

              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">QVC Pending Clearance</div>
                <div className="text-lg font-bold text-white font-mono tabular-nums mt-1">
                  {metrics.qvcScheduledOrPending}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Medical / Biometrics</div>
              </div>

              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">Air Ticket Queue</div>
                <div className="text-lg font-bold text-white font-mono tabular-nums mt-1">
                  {metrics.airTicketPending}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">Pending flight booking</div>
              </div>

              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">Joining Checklist Avg</div>
                <div className="text-lg font-bold text-emerald-400 font-mono tabular-nums mt-1">
                  {metrics.joiningStageCount > 0 ? `${metrics.avgChecklistPct}%` : '—'}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {metrics.joiningStageCount} in Stage 7
                </div>
              </div>
            </div>

            {metrics.passportAlerts.length > 0 ? (
              <div className="p-3 bg-rose-950/30 border border-rose-500/30 rounded-lg space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Passport Validity Warning ({metrics.passportAlerts.length} active candidate
                    {metrics.passportAlerts.length > 1 ? 's' : ''} under 6 months)
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pl-6">
                  {metrics.passportAlerts.map(alert => (
                    <button
                      key={alert.id}
                      type="button"
                      onClick={() => onOpenCandidate(alert.id)}
                      className="text-xs text-rose-200 hover:text-white underline font-medium"
                    >
                      {alert.name} (Exp: {alert.expiry || 'Missing'})
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-lg flex items-center gap-2 text-xs text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  All active pre-visa candidates pass Qatar Immigration 6-month minimum passport validity checks.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right 5 Columns: Dept Demand, ATS Sourcing Split, Open Requisitions, Compensation Summary */}
        <div className="lg:col-span-5 space-y-6">
          {/* Compensation Commitment Card (Role-Gated) */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-400" />
                <span>Committed Offer Payroll</span>
              </h2>
              <span className="text-[11px] font-mono text-slate-400">Active Pipeline</span>
            </div>

            {canViewFinancial ? (
              <div className="mt-4 grid grid-cols-2 gap-4">
                <div>
                  <div className="text-[11px] text-slate-400">Monthly Gross Commitment</div>
                  <div className="text-xl font-bold text-amber-300 font-mono tabular-nums mt-0.5">
                    QAR {metrics.committedMonthlyQAR.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Across {metrics.active8StageCount + metrics.onboardingActiveCount} active offers
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Avg. Monthly Package</div>
                  <div className="text-xl font-bold text-white font-mono tabular-nums mt-0.5">
                    QAR {metrics.avgMonthlyPackageQAR.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    WPS Gross per candidate
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 p-3 bg-slate-950 border border-slate-800 rounded-lg flex items-center gap-2.5 text-xs text-slate-400">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Offer salary commitments are restricted to HR, GM, Management, and Super Admin.</span>
              </div>
            )}
          </div>

          {/* Department Demand & Active Requisitions */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-cyan-400" />
                  <span>Hiring Demand by Department</span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('pipeline')}
                className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
              >
                <span>ATS ({metrics.atsActiveCount})</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {metrics.deptDemand.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No active hiring demand recorded across departments.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/80 text-xs">
                {metrics.deptDemand.slice(0, 6).map(item => (
                  <div key={item.department} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-200 truncate">{item.department}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {item.eightStage} 8-Stage · {item.onboarding} Onboarding · {item.ats} ATS
                      </div>
                    </div>
                    <span className="font-mono font-bold text-white tabular-nums shrink-0">
                      {item.total}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Sourcing & Open Requisitions Footer */}
            <div className="pt-3 border-t border-slate-800 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">Open Job Posts</div>
                <div className="font-mono font-bold text-white tabular-nums mt-0.5">
                  {metrics.openRequisitionsCount}
                </div>
              </div>
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">NOC Local Transfer</div>
                <div className="font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
                  {metrics.nocReadyCount}
                </div>
              </div>
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">Direct / Overseas</div>
                <div className="font-mono font-bold text-sky-400 tabular-nums mt-0.5">
                  {metrics.directEntryCount}
                </div>
              </div>
            </div>
          </div>

          {/* Manpower Requisitions (MRF) Governance Card */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-amber-400" />
                <span>Manpower Requisitions (MRF)</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('manpower-requisition')}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1"
              >
                <span>Open MRF Hub</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">Approved Open</div>
                <div className="font-mono font-bold text-emerald-400 tabular-nums mt-0.5">
                  {metrics.mrfApprovedOpenCount}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">{metrics.mrfOpenVacancies} seats left</div>
              </div>
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">In Approval</div>
                <div className="font-mono font-bold text-amber-300 tabular-nums mt-0.5">
                  {metrics.mrfPendingApprovals}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {metrics.mrfOverdueSteps > 0 ? `${metrics.mrfOverdueSteps} SLA overdue` : 'On SLA track'}
                </div>
              </div>
              <div className="p-2.5 bg-slate-950/70 border border-slate-800 rounded-lg">
                <div className="text-[11px] text-slate-400">Total MRFs</div>
                <div className="font-mono font-bold text-white tabular-nums mt-0.5">
                  {metrics.mrfTotal}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">JD-locked workflow</div>
              </div>
            </div>
          </div>

          {/* Open Job Requisitions List */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-slate-400" />
                <span>Active Requisitions</span>
              </h2>
              <span className="text-[11px] text-slate-400 tabular-nums font-mono">
                {metrics.openPositionsTotal} total vacancies
              </span>
            </div>
            <div className="mt-3 divide-y divide-slate-800/80 text-xs max-h-48 overflow-y-auto">
              {jobPostings.filter(j => j.status === 'Active').length === 0 ? (
                <p className="text-slate-500 py-4 text-center">No active requisitions.</p>
              ) : (
                jobPostings
                  .filter(j => j.status === 'Active')
                  .map(job => {
                    const remaining = Math.max(0, (job.openPositions || 0) - (job.hiredCount || 0));
                    return (
                      <div key={job.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-200 truncate">{job.title}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {job.department} · {job.project}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-amber-300 tabular-nums shrink-0">
                          {remaining} {remaining === 1 ? 'seat' : 'seats'}
                        </span>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Priority Action Queue Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Priority Action Queue</h2>
            <p className="text-xs text-slate-400">
              Active pipeline candidates awaiting offer issuance, visa submission, QVC clearance, or joining transfer.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canViewFinancial && (
              <button
                type="button"
                onClick={() => onNavigateTab('offer-letters')}
                className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Issue / Bulk Offer Letters</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab('pipeline-8stage')}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold transition-colors"
            >
              Manage All Candidates
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[720px]">
            <thead className="bg-slate-950 text-slate-400 uppercase font-mono text-[10px] border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-4">Candidate</th>
                <th className="py-2.5 px-4">Role &amp; Department</th>
                <th className="py-2.5 px-4">Current Stage</th>
                <th className="py-2.5 px-4">Required Next Action</th>
                <th className="py-2.5 px-4 text-right">Package</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {metrics.priorityQueue.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No active candidates currently queued in the 8-stage pipeline.
                  </td>
                </tr>
              ) : (
                metrics.priorityQueue.map(row => (
                  <tr
                    key={row.id}
                    onClick={() => onOpenCandidate(row.id)}
                    className="hover:bg-slate-800/40 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-white">{row.name}</div>
                      <div className="text-[11px] text-slate-500">{row.nationality}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-slate-200 font-medium">{row.position}</div>
                      <div className="text-[11px] text-slate-500">{row.department}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono text-[11px] font-semibold text-amber-300 tabular-nums">
                        {row.stageNum}/8 · {row.stage}
                      </span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`text-xs font-medium ${
                          row.priorityLevel === 'high' ? 'text-amber-300' : 'text-slate-300'
                        }`}
                      >
                        {row.nextAction}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-200">
                      {canViewFinancial ? `QAR ${row.totalSalary?.toLocaleString()}` : 'Restricted'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onOpenCandidate(row.id);
                        }}
                        className="px-2.5 py-1 bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-200 rounded text-xs font-semibold transition-colors"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
