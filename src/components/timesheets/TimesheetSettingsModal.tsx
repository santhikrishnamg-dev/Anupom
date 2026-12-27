import React, { useState } from 'react';
import { Settings, X } from 'lucide-react';
import type { TimesheetSettings } from '../../types/operationsTypes';
import { DEFAULT_TIMESHEET_SETTINGS } from '../../utils/timesheetEngine';

interface TimesheetSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: TimesheetSettings;
  onSave: (next: TimesheetSettings) => Promise<void>;
  actorName: string;
}

export const TimesheetSettingsModal: React.FC<TimesheetSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSave,
  actorName,
}) => {
  const [form, setForm] = useState<TimesheetSettings>({ ...DEFAULT_TIMESHEET_SETTINGS, ...settings });
  const [saving, setSaving] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        ...form,
        id: 'default',
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-amber-400" />
            <h3 className="text-lg font-bold text-white">Timesheet Settings & Multipliers</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-slate-400">Normal Daily Limit (hrs)</span>
            <input
              type="number"
              step="0.25"
              min={1}
              max={16}
              value={form.normalDailyHours}
              onChange={e => setForm(p => ({ ...p, normalDailyHours: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Ramadan Daily Limit (hrs)</span>
            <input
              type="number"
              step="0.25"
              min={1}
              max={12}
              value={form.ramadanDailyHours}
              onChange={e => setForm(p => ({ ...p, ramadanDailyHours: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Ramadan Start Date</span>
            <input
              type="date"
              value={form.ramadanStartDate || ''}
              onChange={e => setForm(p => ({ ...p, ramadanStartDate: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Ramadan End Date</span>
            <input
              type="date"
              value={form.ramadanEndDate || ''}
              onChange={e => setForm(p => ({ ...p, ramadanEndDate: e.target.value }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Night OT Window Start (Hour 0-23)</span>
            <input
              type="number"
              min={0}
              max={23}
              value={form.nightOtStartHour}
              onChange={e => setForm(p => ({ ...p, nightOtStartHour: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Night OT Window End (Hour 0-23)</span>
            <input
              type="number"
              min={0}
              max={23}
              value={form.nightOtEndHour}
              onChange={e => setForm(p => ({ ...p, nightOtEndHour: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Daily Warning Threshold (hrs)</span>
            <input
              type="number"
              step="0.5"
              min={1}
              max={24}
              value={form.dailyWarningHours}
              onChange={e => setForm(p => ({ ...p, dailyWarningHours: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-amber-300 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Default Break (hrs)</span>
            <input
              type="number"
              step="0.25"
              min={0}
              max={4}
              value={form.defaultBreakHours}
              onChange={e => setForm(p => ({ ...p, defaultBreakHours: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Normal OT Multiplier</span>
            <input
              type="number"
              step="0.05"
              min={1}
              value={form.normalOtMultiplier}
              onChange={e => setForm(p => ({ ...p, normalOtMultiplier: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Night OT Multiplier</span>
            <input
              type="number"
              step="0.05"
              min={1}
              value={form.nightOtMultiplier}
              onChange={e => setForm(p => ({ ...p, nightOtMultiplier: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Friday OT Multiplier</span>
            <input
              type="number"
              step="0.05"
              min={1}
              value={form.fridayOtMultiplier}
              onChange={e => setForm(p => ({ ...p, fridayOtMultiplier: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Holiday OT Multiplier</span>
            <input
              type="number"
              step="0.05"
              min={1}
              value={form.holidayOtMultiplier}
              onChange={e => setForm(p => ({ ...p, holidayOtMultiplier: Number(e.target.value) }))}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
};
