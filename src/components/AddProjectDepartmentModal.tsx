import React, { useState } from 'react';
import { Briefcase, Building2, Plus, X, CheckCircle2, Sparkles } from 'lucide-react';
import { useHR } from '../context/HRContext';
import { getQatarTodayISO } from '../utils/qatarDateMoney';

interface AddProjectDepartmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTab?: 'project' | 'department';
  onCreated?: (type: 'project' | 'department', createdName: string) => void;
}

export const AddProjectDepartmentModal: React.FC<AddProjectDepartmentModalProps> = ({
  isOpen,
  onClose,
  defaultTab = 'project',
  onCreated
}) => {
  const { addProject, addDepartment } = useHR();

  const [tab, setTab] = useState<'project' | 'department'>(defaultTab);

  // Project state
  const [projName, setProjName] = useState('');
  const [projCode, setProjCode] = useState('');
  const [projDivision, setProjDivision] = useState('');
  const [projClient, setProjClient] = useState('');
  const [projLocation, setProjLocation] = useState('');
  const [projStatus, setProjStatus] = useState<'Active' | 'Upcoming' | 'Completed'>('Active');
  const [projStartDate, setProjStartDate] = useState(() => `${getQatarTodayISO().slice(0, 7)}-01`);

  // Department state
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');

  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !projCode.trim()) return;

    const todayIso = getQatarTodayISO();
    addProject({
      name: projName.trim(),
      code: projCode.trim().toUpperCase(),
      division: projDivision.trim() || 'Civil & Infrastructure',
      client: projClient.trim() || 'Internal Client',
      location: projLocation.trim() || 'Doha Site',
      status: projStatus,
      startDate: projStartDate || `${todayIso.slice(0, 7)}-01`,
      createdAt: todayIso
    });

    const createdName = projName.trim();
    setSuccessMessage(`✓ Project "${createdName}" (${projCode.trim().toUpperCase()}) created successfully!`);
    
    if (onCreated) {
      onCreated('project', createdName);
    }

    setTimeout(() => {
      setSuccessMessage(null);
      setProjName('');
      setProjCode('');
      setProjClient('');
      setProjLocation('');
      onClose();
    }, 900);
  };

  const handleCreateDepartment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim() || !deptCode.trim()) return;

    addDepartment({
      name: deptName.trim(),
      code: deptCode.trim().toUpperCase()
    });

    const createdName = deptName.trim();
    setSuccessMessage(`✓ Department "${createdName}" [${deptCode.trim().toUpperCase()}] created successfully!`);

    if (onCreated) {
      onCreated('department', createdName);
    }

    setTimeout(() => {
      setSuccessMessage(null);
      setDeptName('');
      setDeptCode('');
      onClose();
    }, 900);
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-5 shadow-2xl relative my-8">
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div>
          <div className="flex items-center space-x-2">
            <span className="p-2 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-xl">
              <Sparkles className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">Master Data Registry</h2>
              <p className="text-xs text-slate-400">Add a new Project or Department to the company structure</p>
            </div>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
          <button
            type="button"
            onClick={() => { setTab('project'); setSuccessMessage(null); }}
            className={`flex-1 py-2 rounded-lg font-bold flex items-center justify-center space-x-2 transition ${
              tab === 'project'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            <span>Add Project</span>
          </button>
          <button
            type="button"
            onClick={() => { setTab('department'); setSuccessMessage(null); }}
            className={`flex-1 py-2 rounded-lg font-bold flex items-center justify-center space-x-2 transition ${
              tab === 'department'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>Add Department</span>
          </button>
        </div>

        {/* Success Alert */}
        {successMessage && (
          <div className="bg-emerald-950/80 border border-emerald-500/50 p-3 rounded-xl text-emerald-300 text-xs font-semibold flex items-center space-x-2 animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* PROJECT FORM */}
        {tab === 'project' && (
          <form onSubmit={handleCreateProject} className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Project Name *</label>
              <input
                type="text"
                placeholder="e.g. Ras Laffan Tank Farm Fireproofing"
                value={projName}
                onChange={e => setProjName(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                required
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Project Code *</label>
              <input
                type="text"
                placeholder="e.g. RLIC-2026"
                value={projCode}
                onChange={e => setProjCode(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-amber-300 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Client / Main Contractor</label>
                <input
                  type="text"
                  placeholder="e.g. QatarEnergy / Technip"
                  value={projClient}
                  onChange={e => setProjClient(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Site Location</label>
                <input
                  type="text"
                  placeholder="e.g. Ras Laffan City"
                  value={projLocation}
                  onChange={e => setProjLocation(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Project Status</label>
                <select
                  value={projStatus}
                  onChange={e => setProjStatus(e.target.value as any)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                >
                  <option value="Active">Active Site Operation</option>
                  <option value="Upcoming">Upcoming / Tendering</option>
                  <option value="Completed">Completed / Handed Over</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Start / Effective Date</label>
                <input
                  type="date"
                  value={projStartDate}
                  onChange={e => setProjStartDate(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl shadow transition flex items-center space-x-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Save Project</span>
              </button>
            </div>
          </form>
        )}

        {/* DEPARTMENT FORM */}
        {tab === 'department' && (
          <form onSubmit={handleCreateDepartment} className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Department Name *</label>
              <input
                type="text"
                placeholder="e.g. QHSSE & Compliance"
                value={deptName}
                onChange={e => setDeptName(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                required
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Cost Center Code *</label>
              <input
                type="text"
                placeholder="e.g. QHSSE-01"
                value={deptCode}
                onChange={e => setDeptCode(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2.5 text-amber-300 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                required
              />
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl shadow transition flex items-center space-x-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Save Department</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
