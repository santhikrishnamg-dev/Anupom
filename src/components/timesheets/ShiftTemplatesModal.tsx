import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Clock, Edit3, Plus, Trash2, X } from 'lucide-react';
import type { CompanyProject } from '../../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  ShiftTemplateRecord,
  ShiftTemplateScopeType,
} from '../../types/operationsTypes';
import { deleteShiftTemplate, saveShiftTemplate } from '../../services/manpowerOperationsService';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface ShiftTemplatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  templates: ShiftTemplateRecord[];
  clients: ClientRecord[];
  sites: ClientSiteRecord[];
  projects: CompanyProject[];
  actorName: string;
  onTemplatesChanged: (next: ShiftTemplateRecord[]) => void;
}

export const ShiftTemplatesModal: React.FC<ShiftTemplatesModalProps> = ({
  isOpen,
  onClose,
  templates,
  clients,
  sites,
  projects,
  actorName,
  onTemplatesChanged,
}) => {
  const [editing, setEditing] = useState<ShiftTemplateRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [form, setForm] = useState({
    name: '',
    scopeType: 'Site' as ShiftTemplateScopeType,
    scopeId: '',
    location: '',
    timeIn: '07:00',
    timeOut: '17:00',
    breakHours: 1,
    weeklyOffDay: 5,
    effectiveFrom: new Date().toISOString().slice(0, 10),
    effectiveTo: '',
    isActive: true,
    notes: '',
  });

  const knownLocations = useMemo(() => {
    const set = new Set<string>();
    for (const s of sites) {
      if (s.location?.trim()) set.add(s.location.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sites]);

  if (!isOpen) return null;

  const resetForm = () => {
    setEditing(null);
    setForm({
      name: '',
      scopeType: 'Site',
      scopeId: '',
      location: '',
      timeIn: '07:00',
      timeOut: '17:00',
      breakHours: 1,
      weeklyOffDay: 5,
      effectiveFrom: new Date().toISOString().slice(0, 10),
      effectiveTo: '',
      isActive: true,
      notes: '',
    });
  };

  const startEdit = (tpl: ShiftTemplateRecord) => {
    setEditing(tpl);
    setFeedback(null);
    setForm({
      name: tpl.name,
      scopeType: tpl.scopeType,
      scopeId: tpl.scopeId || '',
      location: tpl.location || '',
      timeIn: tpl.timeIn,
      timeOut: tpl.timeOut,
      breakHours: tpl.breakHours,
      weeklyOffDay: tpl.weeklyOffDay,
      effectiveFrom: tpl.effectiveFrom,
      effectiveTo: tpl.effectiveTo || '',
      isActive: tpl.isActive,
      notes: tpl.notes || '',
    });
  };

  const resolveScopeName = (): string | undefined => {
    if (form.scopeType === 'Client') return clients.find(c => c.id === form.scopeId)?.name;
    if (form.scopeType === 'Project') return projects.find(p => p.id === form.scopeId)?.name;
    if (form.scopeType === 'Site') return sites.find(s => s.id === form.scopeId)?.name;
    return form.location.trim() || undefined;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!form.name.trim()) {
      setFeedback({ kind: 'error', text: 'Template name is required.' });
      return;
    }
    if (form.scopeType === 'Location' && !form.location.trim()) {
      setFeedback({ kind: 'error', text: 'Enter a location name.' });
      return;
    }
    if (form.scopeType !== 'Location' && !form.scopeId) {
      setFeedback({ kind: 'error', text: `Select a ${form.scopeType} to assign this template.` });
      return;
    }
    if (form.effectiveTo && form.effectiveTo < form.effectiveFrom) {
      setFeedback({ kind: 'error', text: 'Effective To date cannot be before Effective From.' });
      return;
    }

    const now = new Date().toISOString();
    const record: ShiftTemplateRecord = {
      id: editing?.id || `shft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: form.name.trim(),
      scopeType: form.scopeType,
      scopeId: form.scopeType === 'Location' ? undefined : form.scopeId,
      scopeName: resolveScopeName(),
      location: form.scopeType === 'Location' ? form.location.trim() : undefined,
      timeIn: form.timeIn.slice(0, 5),
      timeOut: form.timeOut.slice(0, 5),
      breakHours: Math.max(0, Math.min(12, Number(form.breakHours || 0))),
      weeklyOffDay: Math.max(0, Math.min(6, Math.trunc(Number(form.weeklyOffDay)))),
      effectiveFrom: form.effectiveFrom,
      effectiveTo: form.effectiveTo || undefined,
      isActive: form.isActive,
      notes: form.notes.trim() || undefined,
      createdAt: editing?.createdAt || now,
      createdBy: editing?.createdBy || actorName,
      updatedAt: now,
      updatedBy: actorName,
    };

    setSaving(true);
    try {
      const next = await saveShiftTemplate(record);
      onTemplatesChanged(next);
      setFeedback({
        kind: 'success',
        text: `${editing ? 'Updated' : 'Saved'} shift template "${record.name}".`,
      });
      resetForm();
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        text: err?.message || 'Not synced — shift template was not saved.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tpl: ShiftTemplateRecord) => {
    setFeedback(null);
    setSaving(true);
    try {
      const next = await deleteShiftTemplate(tpl.id);
      onTemplatesChanged(next);
      if (editing?.id === tpl.id) resetForm();
      setFeedback({ kind: 'success', text: `Deleted template "${tpl.name}".` });
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        text: err?.message || 'Not synced — failed to delete template.',
      });
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Shift Templates</h3>
              <p className="text-[11px] text-slate-400">
                Priority: <strong className="text-amber-300">Site &gt; Project &gt; Client &gt; Location &gt; Company Default</strong>
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          {feedback && (
            <div
              className={`lg:col-span-12 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border ${
                feedback.kind === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {feedback.kind === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSave} className="lg:col-span-5 bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-white text-xs">{editing ? 'Edit Template' : 'New Shift Template'}</h4>
              {editing && (
                <button type="button" onClick={resetForm} className="text-[11px] text-cyan-400 hover:underline cursor-pointer">
                  + New
                </button>
              )}
            </div>
            <label className="block space-y-1">
              <span className="text-slate-400">Template Name *</span>
              <input
                required
                value={form.name}
                onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Standard Day Shift"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-slate-400">Assign By *</span>
                <select
                  value={form.scopeType}
                  onChange={e => setForm(p => ({ ...p, scopeType: e.target.value as ShiftTemplateScopeType, scopeId: '', location: '' }))}
                  className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="Site">Site (Highest)</option>
                  <option value="Project">Project</option>
                  <option value="Client">Client</option>
                  <option value="Location">Location</option>
                </select>
              </label>
              {form.scopeType === 'Location' ? (
                <label className="space-y-1">
                  <span className="text-slate-400">Location *</span>
                  <input
                    list="shift-tpl-locations"
                    required
                    value={form.location}
                    onChange={e => setForm(p => ({ ...p, location: e.target.value }))}
                    placeholder="e.g. Lusail"
                    className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                  />
                  <datalist id="shift-tpl-locations">
                    {knownLocations.map(l => <option key={l} value={l} />)}
                  </datalist>
                </label>
              ) : (
                <label className="space-y-1">
                  <span className="text-slate-400">{form.scopeType} *</span>
                  <select
                    required
                    value={form.scopeId}
                    onChange={e => setForm(p => ({ ...p, scopeId: e.target.value }))}
                    className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                  >
                    <option value="">Select {form.scopeType}...</option>
                    {form.scopeType === 'Site' &&
                      sites.map(s => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
                    {form.scopeType === 'Project' &&
                      projects.map(p => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
                    {form.scopeType === 'Client' &&
                      clients.map(c => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-slate-400">Time In *</span>
                <input
                  required
                  type="time"
                  value={form.timeIn}
                  onChange={e => setForm(p => ({ ...p, timeIn: e.target.value }))}
                  className="w-full px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Time Out *</span>
                <input
                  required
                  type="time"
                  value={form.timeOut}
                  onChange={e => setForm(p => ({ ...p, timeOut: e.target.value }))}
                  className="w-full px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Break (h)</span>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={12}
                  value={form.breakHours}
                  onChange={e => setForm(p => ({ ...p, breakHours: Number(e.target.value) }))}
                  className="w-full px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-slate-400">Weekly Off Day</span>
                <select
                  value={form.weeklyOffDay}
                  onChange={e => setForm(p => ({ ...p, weeklyOffDay: Number(e.target.value) }))}
                  className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  {DAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </label>
              <label className="flex items-end gap-2 pb-2 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={e => setForm(p => ({ ...p, isActive: e.target.checked }))}
                />
                <span>Active</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-slate-400">Effective From *</span>
                <input
                  required
                  type="date"
                  value={form.effectiveFrom}
                  onChange={e => setForm(p => ({ ...p, effectiveFrom: e.target.value }))}
                  className="w-full px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Effective To</span>
                <input
                  type="date"
                  value={form.effectiveTo}
                  onChange={e => setForm(p => ({ ...p, effectiveTo: e.target.value }))}
                  className="w-full px-2 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Saving...' : editing ? 'Update Shift Template' : 'Save Shift Template'}
            </button>
          </form>

          {/* List */}
          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Configured Templates ({templates.length})
              </span>
            </div>
            {templates.length === 0 ? (
              <div className="border border-dashed border-slate-700 rounded-xl p-8 text-center text-slate-400">
                No shift templates yet. When none match, Company Default (08:00–17:00, Friday off) is used.
              </div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {templates.map(tpl => (
                  <div
                    key={tpl.id}
                    className={`p-3 rounded-xl border flex items-start justify-between gap-3 ${
                      tpl.isActive ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-950/30 border-slate-800/50 opacity-60'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white">{tpl.name}</span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          {tpl.scopeType}: {tpl.scopeName || tpl.location || tpl.scopeId}
                        </span>
                        {!tpl.isActive && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-400">Inactive</span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-300 font-mono">
                        {tpl.timeIn} – {tpl.timeOut} · Break {tpl.breakHours.toFixed(2)}h · Off: {DAY_NAMES[tpl.weeklyOffDay] || 'Friday'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Effective: {tpl.effectiveFrom} → {tpl.effectiveTo || 'Open'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(tpl)}
                        className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300 cursor-pointer"
                        title="Edit template"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(tpl)}
                        disabled={saving}
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                        title="Delete template"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
