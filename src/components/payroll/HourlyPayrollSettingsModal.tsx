import React, { useState } from 'react';
import { Sliders, X, Save, RotateCcw } from 'lucide-react';
import type { PayrollSettings } from '../../types/operationsTypes';
import { DEFAULT_PAYROLL_SETTINGS } from '../../utils/hourlyPayrollEngine';

interface HourlyPayrollSettingsModalProps {
  settings: PayrollSettings;
  actorName: string;
  onSave: (next: PayrollSettings) => Promise<void>;
  onClose: () => void;
}

export const HourlyPayrollSettingsModal: React.FC<HourlyPayrollSettingsModalProps> = ({
  settings,
  actorName,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState<PayrollSettings>({
    ...DEFAULT_PAYROLL_SETTINGS,
    ...settings,
    id: 'default',
  });
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        ...form,
        id: 'default',
        normalOtMultiplier: Math.max(1, Number(form.normalOtMultiplier) || 1.25),
        nightOtMultiplier: Math.max(1, Number(form.nightOtMultiplier) || 1.5),
        fridayOtMultiplier: Math.max(1, Number(form.fridayOtMultiplier) || 1.5),
        holidayOtMultiplier: Math.max(1, Number(form.holidayOtMultiplier) || 1.5),
        minWageBasicQAR: Math.max(0, Number(form.minWageBasicQAR) || 0),
        minWageHousingQAR: Math.max(0, Number(form.minWageHousingQAR) || 0),
        minWageFoodQAR: Math.max(0, Number(form.minWageFoodQAR) || 0),
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setForm({
      ...DEFAULT_PAYROLL_SETTINGS,
      id: 'default',
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl p-6 space-y-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Hourly Payroll Settings</h3>
              <p className="text-[11px] text-slate-400">
                Overtime multipliers & Qatar minimum wage flagging threshold.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-sm">
          <div>
            <div className="text-xs font-semibold text-amber-300 uppercase tracking-wider mb-2">
              Hourly OT Multipliers (applied to employee hourly rate)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Normal OT (×)</span>
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  value={form.normalOtMultiplier}
                  onChange={e =>
                    setForm(p => ({ ...p, normalOtMultiplier: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Night OT (×)</span>
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  value={form.nightOtMultiplier}
                  onChange={e =>
                    setForm(p => ({ ...p, nightOtMultiplier: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Friday OT (×)</span>
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  value={form.fridayOtMultiplier}
                  onChange={e =>
                    setForm(p => ({ ...p, fridayOtMultiplier: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Holiday OT (×)</span>
                <input
                  type="number"
                  step="0.01"
                  min={1}
                  value={form.holidayOtMultiplier}
                  onChange={e =>
                    setForm(p => ({ ...p, holidayOtMultiplier: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
            </div>
          </div>

          <div className="border-t border-slate-800 pt-3">
            <div className="text-xs font-semibold text-cyan-300 uppercase tracking-wider mb-1">
              Minimum Wage Flag Threshold (QAR / Full Month)
            </div>
            <p className="text-[11px] text-slate-400 mb-2">
              Employees below this threshold are flagged for review only — pay is never modified automatically. Housing & food are added only if not already provided on the employee record.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Basic (QAR)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.minWageBasicQAR}
                  onChange={e =>
                    setForm(p => ({ ...p, minWageBasicQAR: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Housing if not provided</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.minWageHousingQAR}
                  onChange={e =>
                    setForm(p => ({ ...p, minWageHousingQAR: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Food if not provided</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.minWageFoodQAR}
                  onChange={e =>
                    setForm(p => ({ ...p, minWageFoodQAR: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-slate-800">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Qatar Defaults
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
