import React, { useState } from 'react';
import { Plus, Trash2, Edit3, Shield, BookOpen, Check } from 'lucide-react';
import { useHR } from '../../../context/HRContext';
import {
  ApprovalMatrixRule,
  ApprovalMatrixStepConfig,
  JDTemplate,
  MANPOWER_GRADE_OPTIONS,
  ManpowerGradeLevel,
  RequisitionRequestType,
} from '../../../types';
import { getMRFRoleCapabilities } from '../../../utils/manpowerRequisitionService';

interface RequisitionAdminSettingsViewProps {
  onNotice: (msg: string, isError?: boolean) => void;
}

export const RequisitionAdminSettingsView: React.FC<RequisitionAdminSettingsViewProps> = ({
  onNotice,
}) => {
  const {
    approvalMatrixRules,
    jdTemplates,
    departments,
    currentRole,
    currentUser,
    saveApprovalMatrixRule,
    deleteApprovalMatrixRule,
    saveJDTemplate,
    deleteJDTemplate,
  } = useHR();

  const caps = getMRFRoleCapabilities(currentRole, currentUser);
  const [section, setSection] = useState<'matrix' | 'templates'>('matrix');

  // Matrix editor modal
  const [editingRule, setEditingRule] = useState<Partial<ApprovalMatrixRule> | null>(null);
  // JD Template editor modal
  const [editingTpl, setEditingTpl] = useState<Partial<JDTemplate> | null>(null);

  if (!caps.canConfigureMatrixAndTemplates) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-xs text-slate-400">
        Approval Matrix and JD Template management are restricted to Admin / HR Administrators.
      </div>
    );
  }

  const handleCreateDefaultRule = () => {
    setEditingRule({
      ruleName: '',
      department: '*',
      requestType: 'All',
      gradeLevel: 'All',
      skipFinanceForBudgetedReplacement: true,
      priorityOrder: 50,
      isActive: true,
      steps: [
        { stepOrder: 1, stepKey: 'hod', stepLabel: 'HOD Approval', roleGroup: 'HOD', slaHours: 24, enabled: true, escalationRole: 'HR Admin' },
        { stepOrder: 2, stepKey: 'hr', stepLabel: 'HR Review (JD, Grade & Headcount)', roleGroup: 'HR', slaHours: 24, enabled: true, escalationRole: 'General Manager' },
        { stepOrder: 3, stepKey: 'finance', stepLabel: 'Finance / Budget Approval', roleGroup: 'Finance', slaHours: 36, enabled: true, conditionalBudgetRule: 'NewOrNonBudgetedOnly', escalationRole: 'General Manager' },
        { stepOrder: 4, stepKey: 'gm', stepLabel: 'Management / GM Final Approval', roleGroup: 'Management/GM', slaHours: 48, enabled: true, escalationRole: 'Super Admin' },
      ],
    });
  };

  const handleSaveRule = () => {
    if (!editingRule || !editingRule.ruleName?.trim()) {
      onNotice('Matrix rule name is required.', true);
      return;
    }
    const saved = saveApprovalMatrixRule({
      ...editingRule,
      ruleName: editingRule.ruleName.trim(),
    });
    setEditingRule(null);
    onNotice(`Saved approval matrix rule "${saved.ruleName}".`);
  };

  const handleCreateNewTpl = () => {
    setEditingTpl({
      jobTitle: '',
      department: departments[0]?.name || 'Operations Division',
      gradeLevel: 'Grade 3',
      purposeOfRole: '',
      keyResponsibilities: '',
      reportingLine: '',
      minimumEducation: '',
      preferredCertifications: '',
      minExperienceYears: 2,
      maxExperienceYears: 5,
      industryExperience: '',
      technicalSkills: [],
      softSkills: [],
      status: 'Approved',
    });
  };

  const handleSaveTpl = () => {
    if (!editingTpl || !editingTpl.jobTitle?.trim()) {
      onNotice('Job title is required for JD template.', true);
      return;
    }
    const saved = saveJDTemplate({
      ...editingTpl,
      jobTitle: editingTpl.jobTitle.trim(),
      department: editingTpl.department || 'Operations',
    });
    setEditingTpl(null);
    onNotice(`Saved JD template "${saved.jobTitle}" (v${saved.version}).`);
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {caps.canConfigureMatrixAndTemplates && (
            <button
              type="button"
              onClick={() => setSection('matrix')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                section === 'matrix'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 border border-slate-800'
              }`}
            >
              <Shield className="w-3.5 h-3.5" /> Approval Matrix ({approvalMatrixRules.length})
            </button>
          )}
          {caps.canConfigureMatrixAndTemplates && (
            <button
              type="button"
              onClick={() => setSection('templates')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                section === 'templates'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 border border-slate-800'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" /> JD Template Library ({jdTemplates.length})
            </button>
          )}
        </div>

        <div>
          {section === 'matrix' && caps.canConfigureMatrixAndTemplates && (
            <button
              type="button"
              onClick={handleCreateDefaultRule}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> New Approval Rule
            </button>
          )}
          {section === 'templates' && caps.canConfigureMatrixAndTemplates && (
            <button
              type="button"
              onClick={handleCreateNewTpl}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" /> New JD Template
            </button>
          )}
        </div>
      </div>

      {/* Approval Matrix List */}
      {section === 'matrix' && (
        <div className="space-y-3">
          {approvalMatrixRules.map(rule => (
            <div key={rule.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-white">{rule.ruleName}</h3>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px]">
                      Priority {rule.priorityOrder}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        rule.isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      {rule.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1">
                    Dept: <strong>{rule.department === '*' ? 'All Departments' : rule.department}</strong> &middot; Type: <strong>{rule.requestType}</strong> &middot; Grade:{' '}
                    <strong>{rule.gradeLevel}</strong> &middot; Budgeted Replacement Skips Finance:{' '}
                    <strong>{rule.skipFinanceForBudgetedReplacement ? 'Yes' : 'No'}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingRule({ ...rule, steps: rule.steps.map(s => ({ ...s })) })}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteApprovalMatrixRule(rule.id);
                      onNotice(`Deleted matrix rule "${rule.ruleName}".`);
                    }}
                    className="p-1.5 rounded bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {rule.steps
                  .slice()
                  .sort((a, b) => a.stepOrder - b.stepOrder)
                  .map(s => (
                    <div key={s.stepOrder} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                      <div className="font-bold text-amber-300">{s.stepOrder}. {s.stepLabel}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Role: {s.roleGroup} &middot; SLA: {s.slaHours}h &middot; Esc: {s.escalationRole}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* JD Templates List */}
      {section === 'templates' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {jdTemplates.map(tpl => (
            <div key={tpl.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-bold text-white">{tpl.jobTitle}</h4>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                      {tpl.status} v{tpl.version}
                    </span>
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    {tpl.department} &middot; {tpl.gradeLevel} &middot; {tpl.minExperienceYears}–{tpl.maxExperienceYears} yrs
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingTpl({ ...tpl })}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      deleteJDTemplate(tpl.id);
                      onNotice(`Deleted JD template "${tpl.jobTitle}".`);
                    }}
                    className="p-1 rounded bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-slate-300 line-clamp-2">{tpl.purposeOfRole}</p>
              <div className="flex flex-wrap gap-1">
                {tpl.technicalSkills.slice(0, 5).map(sk => (
                  <span key={sk} className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300 text-[10px]">
                    {sk}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Matrix Rule Modal */}
      {editingRule && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <h3 className="text-base font-bold text-white">Configure Approval Matrix Rule</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-300 mb-1">Rule Name *</label>
                <input
                  type="text"
                  value={editingRule.ruleName || ''}
                  onChange={e => setEditingRule(prev => ({ ...prev, ruleName: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Department Match</label>
                <select
                  value={editingRule.department || '*'}
                  onChange={e => setEditingRule(prev => ({ ...prev, department: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                >
                  <option value="*">All Departments (*)</option>
                  {departments.map(d => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Request Type</label>
                <select
                  value={editingRule.requestType || 'All'}
                  onChange={e =>
                    setEditingRule(prev => ({ ...prev, requestType: e.target.value as RequisitionRequestType | 'All' }))
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                >
                  <option value="All">All Types</option>
                  <option value="New Position">New Position</option>
                  <option value="Replacement">Replacement</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Grade Filter</label>
                <select
                  value={editingRule.gradeLevel || 'All'}
                  onChange={e =>
                    setEditingRule(prev => ({ ...prev, gradeLevel: e.target.value as ManpowerGradeLevel | 'All' }))
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                >
                  <option value="All">All Grades</option>
                  {MANPOWER_GRADE_OPTIONS.map(g => (
                    <option key={g.grade} value={g.grade}>{g.label}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  checked={editingRule.skipFinanceForBudgetedReplacement ?? true}
                  onChange={e =>
                    setEditingRule(prev => ({ ...prev, skipFinanceForBudgetedReplacement: e.target.checked }))
                  }
                />
                <span className="text-slate-200">Skip Finance when Budgeted Replacement</span>
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Priority Order (Lower # = Higher Priority)</label>
                <input
                  type="number"
                  value={editingRule.priorityOrder ?? 50}
                  onChange={e => setEditingRule(prev => ({ ...prev, priorityOrder: Number(e.target.value) }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <div className="font-bold text-amber-300">Step SLA Hours &amp; Escalation</div>
              {(editingRule.steps || []).map((st, idx) => (
                <div key={st.stepOrder} className="grid grid-cols-12 gap-2 items-center bg-slate-950 p-2 rounded-lg border border-slate-800">
                  <div className="col-span-4 text-slate-200 font-medium">{st.stepOrder}. {st.stepLabel}</div>
                  <div className="col-span-2 text-slate-400">{st.roleGroup}</div>
                  <div className="col-span-3 flex items-center gap-1.5">
                    <span className="text-slate-400">SLA (hrs):</span>
                    <input
                      type="number"
                      min={1}
                      value={st.slaHours}
                      onChange={e => {
                        const updated: ApprovalMatrixStepConfig[] = (editingRule.steps || []).map((x, i) =>
                          i === idx ? { ...x, slaHours: Number(e.target.value) } : x
                        );
                        setEditingRule(prev => ({ ...prev, steps: updated }));
                      }}
                      className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 tabular-nums"
                    />
                  </div>
                  <div className="col-span-3">
                    <select
                      value={st.escalationRole || 'Management/GM'}
                      onChange={e => {
                        const updated: ApprovalMatrixStepConfig[] = (editingRule.steps || []).map((x, i) =>
                          i === idx ? { ...x, escalationRole: e.target.value } : x
                        );
                        setEditingRule(prev => ({ ...prev, steps: updated }));
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-100"
                    >
                      <option value="HR Admin">HR Admin</option>
                      <option value="General Manager">General Manager</option>
                      <option value="Super Admin">Super Admin</option>
                      <option value="Finance/Payroll Officer">Finance Officer</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRule(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveRule}
                className="px-4 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold inline-flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" /> Save Matrix Rule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* JD Template Modal */}
      {editingTpl && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-2xl w-full p-5 space-y-3 max-h-[90vh] overflow-y-auto text-xs">
            <h3 className="text-base font-bold text-white">JD Template</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Job Title *</label>
                <input
                  type="text"
                  value={editingTpl.jobTitle || ''}
                  onChange={e => setEditingTpl(prev => ({ ...prev, jobTitle: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Department</label>
                <select
                  value={editingTpl.department || ''}
                  onChange={e => setEditingTpl(prev => ({ ...prev, department: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Grade Level</label>
                <select
                  value={editingTpl.gradeLevel || 'Grade 3'}
                  onChange={e => setEditingTpl(prev => ({ ...prev, gradeLevel: e.target.value as ManpowerGradeLevel }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                >
                  {MANPOWER_GRADE_OPTIONS.map(g => (
                    <option key={g.grade} value={g.grade}>{g.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Status</label>
                <select
                  value={editingTpl.status || 'Approved'}
                  onChange={e =>
                    setEditingTpl(prev => ({ ...prev, status: e.target.value as 'Approved' | 'Draft' | 'Archived' }))
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                >
                  <option value="Approved">Approved</option>
                  <option value="Draft">Draft</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Purpose of Role</label>
              <textarea
                rows={2}
                value={editingTpl.purposeOfRole || ''}
                onChange={e => setEditingTpl(prev => ({ ...prev, purposeOfRole: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-100"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Key Responsibilities</label>
              <textarea
                rows={3}
                value={editingTpl.keyResponsibilities || ''}
                onChange={e => setEditingTpl(prev => ({ ...prev, keyResponsibilities: e.target.value }))}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-100"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Reporting Line</label>
                <input
                  type="text"
                  value={editingTpl.reportingLine || ''}
                  onChange={e => setEditingTpl(prev => ({ ...prev, reportingLine: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Minimum Education</label>
                <input
                  type="text"
                  value={editingTpl.minimumEducation || ''}
                  onChange={e => setEditingTpl(prev => ({ ...prev, minimumEducation: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Technical Skills (comma-separated)</label>
                <input
                  type="text"
                  value={(editingTpl.technicalSkills || []).join(', ')}
                  onChange={e =>
                    setEditingTpl(prev => ({
                      ...prev,
                      technicalSkills: e.target.value.split(',').map(s => s.trim()).filter(Boolean),
                    }))
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Soft Skills (comma-separated)</label>
                <input
                  type="text"
                  value={(editingTpl.softSkills || []).join(', ')}
                  onChange={e =>
                    setEditingTpl(prev => ({
                      ...prev,
                      softSkills: e.target.value.split(',').map(s => s.trim()).filter(Boolean),
                    }))
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTpl(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveTpl}
                className="px-4 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-bold"
              >
                Save JD Template
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
