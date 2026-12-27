import React, { useMemo } from 'react';
import { Clock, CalendarDays, Lock, AlertTriangle, Info } from 'lucide-react';
import type { Employee } from '../../types';
import { getCachedPayrollSettings } from '../../services/manpowerOperationsService';
import { roundQAR } from '../../utils/qatarDateMoney';

export interface WpsCompensationSectionProps {
  value: Partial<Employee>;
  onChange: (patch: Partial<Employee>) => void;
  canViewSalaryFields: boolean;
  /** 'add' defaults unset payType to Hourly; 'edit' treats unset payType as Monthly to match payrollCalculator.ts */
  mode: 'add' | 'edit';
  /** Optional edit-mode salary effective date (for monthly CTC/Payroll history) */
  salaryEffectiveDate?: string;
  onSalaryEffectiveDateChange?: (dateISO: string) => void;
  /** Input name suffix to prevent browser autofill collisions */
  fieldPrefix?: string;
}

function calcGross(emp: Partial<Employee>, overrides: Partial<Employee> = {}): number {
  const merged = { ...emp, ...overrides };
  return roundQAR(
    (Number(merged.basicSalary) || 0) +
    (Number(merged.housingAllowance) || 0) +
    (Number(merged.foodAllowance) || 0) +
    (Number(merged.transportAllowance) || 0) +
    (Number(merged.otAllowance) || 0) +
    (Number(merged.otherAllowance) || 0)
  );
}

export const WpsCompensationSection: React.FC<WpsCompensationSectionProps> = ({
  value,
  onChange,
  canViewSalaryFields,
  mode,
  salaryEffectiveDate,
  onSalaryEffectiveDateChange,
  fieldPrefix = 'emp',
}) => {
  const resolvedPayType: 'Hourly' | 'Monthly' =
    value.payType === 'Hourly'
      ? 'Hourly'
      : value.payType === 'Monthly'
        ? 'Monthly'
        : mode === 'add'
          ? 'Hourly'
          : 'Monthly';

  const isHourly = resolvedPayType === 'Hourly';

  const payrollSettings = useMemo(() => {
    try {
      return getCachedPayrollSettings();
    } catch {
      return {
        normalOtMultiplier: 1.25,
        nightOtMultiplier: 1.5,
        fridayOtMultiplier: 1.5,
        holidayOtMultiplier: 1.5,
        minWageBasicQAR: 1000,
        minWageHousingQAR: 500,
        minWageFoodQAR: 300,
      };
    }
  }, []);

  const hourlyRateNum = Number(value.salaryHourlyRate) || 0;
  const grossMonthly = calcGross(value);

  const handleAllowanceChange = (
    field:
      | 'basicSalary'
      | 'housingAllowance'
      | 'foodAllowance'
      | 'transportAllowance'
      | 'otAllowance'
      | 'otherAllowance',
    raw: string
  ) => {
    const parsed = raw === '' ? (undefined as unknown as number) : (parseFloat(raw) || 0);
    const patch: Partial<Employee> = { [field]: parsed };
    patch.grossSalary = calcGross(value, patch);
    onChange(patch);
  };

  return (
    <>
      {/* Header */}
      <div className="md:col-span-3 font-bold text-emerald-400 text-[11px] uppercase border-b border-slate-800 pb-1 mt-2 flex flex-wrap items-center justify-between gap-2">
        <span>WPS Compensation &amp; All Allowances (Qatar Central Bank)</span>
        {!canViewSalaryFields && (
          <span className="text-[10px] text-amber-400 font-mono font-normal flex items-center space-x-1">
            <Lock className="w-3 h-3" />
            <span>Confidential (Super Admin, GM, HR / HR Manager, Management)</span>
          </span>
        )}
      </div>

      {canViewSalaryFields ? (
        <>
          {/* Payment Structure Selector: 1. Hourly Payment | 2. Monthly Payment */}
          <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onChange({ payType: 'Hourly' })}
              className={`text-left rounded-xl border p-3 transition-all flex items-start gap-3 ${
                isHourly
                  ? 'bg-emerald-500/12 border-emerald-400/70 shadow-sm shadow-emerald-950/50'
                  : 'bg-slate-900/60 border-slate-700/80 hover:border-slate-600'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                  isHourly
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-bold ${isHourly ? 'text-emerald-300' : 'text-slate-200'}`}>
                    1. Hourly Payment
                  </span>
                  {isHourly && (
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded px-1.5 py-0.5">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                  Monthly payroll is calculated from this employee&apos;s hourly rate multiplied by approved monthly site working hours.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChange({ payType: 'Monthly' })}
              className={`text-left rounded-xl border p-3 transition-all flex items-start gap-3 ${
                !isHourly
                  ? 'bg-cyan-500/12 border-cyan-400/70 shadow-sm shadow-cyan-950/50'
                  : 'bg-slate-900/60 border-slate-700/80 hover:border-slate-600'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                  !isHourly
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                    : 'bg-slate-800 border-slate-700 text-slate-400'
                }`}
              >
                <CalendarDays className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-bold ${!isHourly ? 'text-cyan-300' : 'text-slate-200'}`}>
                    2. Monthly Payment
                  </span>
                  {!isHourly && (
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-cyan-300 bg-cyan-500/15 border border-cyan-500/30 rounded px-1.5 py-0.5">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                  Standard fixed monthly WPS salary structure with Basic Wage and monthly allowances.
                </p>
              </div>
            </button>
          </div>

          {isHourly ? (
            /* ===================== 1. HOURLY PAYMENT ===================== */
            <div className="md:col-span-3 space-y-3 bg-emerald-950/15 border border-emerald-500/30 rounded-xl p-3.5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-emerald-300 mb-1 font-semibold">
                    Hourly Rate (QAR / hr) *
                  </label>
                  <input
                    type="number"
                    name={`${fieldPrefix}_salary_hourly_rate`}
                    step="0.01"
                    min="0"
                    placeholder="e.g. 10.00"
                    value={value.salaryHourlyRate ?? ''}
                    onChange={e => {
                      const raw = e.target.value;
                      onChange({
                        payType: 'Hourly',
                        salaryHourlyRate: raw === '' ? undefined : parseFloat(raw),
                      });
                    }}
                    className="w-full bg-slate-900 border border-emerald-500/50 rounded-lg px-3 py-2 text-emerald-200 font-mono text-sm focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">
                    Hourly Rate Effective From
                  </label>
                  <input
                    type="date"
                    name={`${fieldPrefix}_salary_hourly_rate_eff`}
                    value={value.salaryHourlyRateEffectiveDate || ''}
                    onChange={e =>
                      onChange({
                        payType: 'Hourly',
                        salaryHourlyRateEffectiveDate: e.target.value,
                      })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-emerald-400"
                  />
                </div>

                <div className="flex flex-col justify-end">
                  <div className="bg-slate-900/90 border border-slate-700/80 rounded-lg px-3 py-2 text-[11px]">
                    <div className="text-slate-400 font-medium">Payroll Calculation Basis</div>
                    <div className="text-emerald-300 font-mono font-bold mt-0.5">
                      {hourlyRateNum > 0
                        ? `QAR ${hourlyRateNum.toFixed(2)}/hr × Site Hours`
                        : 'Set Hourly Rate (> 0)'}
                    </div>
                  </div>
                </div>
              </div>

              {hourlyRateNum <= 0 && (
                <div className="flex items-start gap-2 bg-amber-950/35 border border-amber-500/35 rounded-lg px-3 py-2 text-[11px] text-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    Enter a positive hourly rate so monthly payroll can calculate pay from approved site timesheets without raising a missing-rate exception.
                  </span>
                </div>
              )}

              {/* Live Multiplier Breakdown from Payroll Settings */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                {[
                  { label: 'Normal (1.00×)', mult: 1 },
                  { label: `Normal OT (${payrollSettings.normalOtMultiplier.toFixed(2)}×)`, mult: payrollSettings.normalOtMultiplier },
                  { label: `Night OT (${payrollSettings.nightOtMultiplier.toFixed(2)}×)`, mult: payrollSettings.nightOtMultiplier },
                  { label: `Friday OT (${payrollSettings.fridayOtMultiplier.toFixed(2)}×)`, mult: payrollSettings.fridayOtMultiplier },
                  { label: `Holiday OT (${payrollSettings.holidayOtMultiplier.toFixed(2)}×)`, mult: payrollSettings.holidayOtMultiplier },
                ].map(item => (
                  <div
                    key={item.label}
                    className="bg-slate-900/80 border border-slate-800 rounded-lg px-2.5 py-1.5"
                  >
                    <div className="text-slate-400 text-[10px]">{item.label}</div>
                    <div className="text-slate-100 font-mono font-semibold">
                      {hourlyRateNum > 0 ? `QAR ${roundQAR(hourlyRateNum * item.mult).toFixed(2)}/hr` : '—'}
                    </div>
                  </div>
                ))}
              </div>

              {/* Reference Monthly Figures for Gratuity, Leave Salary & Minimum Wage Benchmark */}
              <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
                <div className="flex items-start gap-1.5 text-[10px] text-slate-400">
                  <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-slate-300">Statutory / WPS Reference (Optional):</strong>{' '}
                    Not paid as fixed monthly salary. Retained only for gratuity, leave salary, and minimum-wage benchmark checks (non-zero Housing/Food indicates provided allowance).
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Reference Basic Wage (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      value={value.basicSalary ?? ''}
                      onChange={e => handleAllowanceChange('basicSalary', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Reference Housing (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      value={value.housingAllowance ?? ''}
                      onChange={e => handleAllowanceChange('housingAllowance', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Reference Food (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      value={value.foodAllowance ?? ''}
                      onChange={e => handleAllowanceChange('foodAllowance', e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* ===================== 2. MONTHLY PAYMENT (EXISTING STRUCTURE) ===================== */
            <>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Basic Wage (QAR)</label>
                <input
                  type="number"
                  value={value.basicSalary ?? ''}
                  onChange={e => handleAllowanceChange('basicSalary', e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Housing Allowance (QAR)</label>
                <input
                  type="number"
                  value={value.housingAllowance ?? ''}
                  onChange={e => handleAllowanceChange('housingAllowance', e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Food Allowance (QAR)</label>
                <input
                  type="number"
                  value={value.foodAllowance ?? ''}
                  onChange={e => handleAllowanceChange('foodAllowance', e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Transport Allowance (QAR)</label>
                <input
                  type="number"
                  value={value.transportAllowance ?? ''}
                  onChange={e => handleAllowanceChange('transportAllowance', e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Overtime (OT) Allowance (QAR)</label>
                <input
                  type="number"
                  value={value.otAllowance ?? ''}
                  onChange={e => handleAllowanceChange('otAllowance', e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Other Allowances (QAR)</label>
                <input
                  type="number"
                  value={value.otherAllowance ?? ''}
                  onChange={e => handleAllowanceChange('otherAllowance', e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              {mode === 'edit' && onSalaryEffectiveDateChange && (
                <div className="md:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-emerald-950/25 border border-emerald-500/25 rounded-lg px-3 py-2">
                  <div className="text-[11px] text-emerald-300">
                    <span className="font-semibold">Salary Effective From:</span>{' '}
                    <span className="text-slate-400">CTC Report updates automatically. Payroll applies from this changed month onward; previous months remain unchanged.</span>
                  </div>
                  <input
                    type="date"
                    value={salaryEffectiveDate || ''}
                    onChange={e => onSalaryEffectiveDateChange(e.target.value)}
                    className="bg-slate-900 border border-emerald-500/40 rounded-lg px-2.5 py-1 text-emerald-200 font-mono text-xs focus:outline-none shrink-0"
                  />
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <div className="md:col-span-3 p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl text-xs flex items-center space-x-3 text-slate-400">
          <Lock className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <span className="font-semibold text-slate-200 block">Salary &amp; Wage Compensation is Confidential</span>
            <p className="text-[11px] mt-0.5">
              Wage and allowance data is strictly protected. Only Super Admin, General Manager, HR Admin, and Finance/Payroll Officer can view or modify compensation parameters.
            </p>
          </div>
        </div>
      )}

      {/* Bank & WPS IBAN (Always shown in both modes) */}
      <div>
        <label className="block text-slate-400 mb-1 font-medium">Bank Name</label>
        <input
          type="text"
          name={`${fieldPrefix}_bank`}
          value={value.bankName ?? ''}
          onChange={e => onChange({ bankName: e.target.value })}
          autoComplete={mode === 'add' ? 'off' : undefined}
          className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
        />
      </div>

      <div className="md:col-span-2">
        <label className="block text-slate-400 mb-1 font-medium">WPS IBAN Number</label>
        <input
          type="text"
          name={`${fieldPrefix}_iban`}
          value={value.iban || ''}
          onChange={e => onChange({ iban: e.target.value })}
          autoComplete={mode === 'add' ? 'off' : undefined}
          className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
        />
      </div>

      {/* Compensation Summary Banner */}
      {canViewSalaryFields && (
        <div
          className={`md:col-span-3 bg-slate-950 p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
            isHourly ? 'border-emerald-500/40' : 'border-emerald-500/30'
          }`}
        >
          {isHourly ? (
            <>
              <div>
                <span className="text-emerald-400 font-bold block">Hourly Payroll Rate (Site Working Hours Basis):</span>
                <span className="text-[11px] text-slate-400">
                  Monthly pay = Approved site working hours × hourly rate (+ OT multipliers). Ref monthly WPS wage: QAR {grossMonthly.toFixed(2)}.
                </span>
              </div>
              <span className="text-base font-bold font-mono text-emerald-300">
                {hourlyRateNum > 0 ? `QAR ${hourlyRateNum.toFixed(2)} / hr` : 'QAR 0.00 / hr'}
              </span>
            </>
          ) : (
            <>
              <span className="text-emerald-400 font-bold">Total Gross Monthly Compensation:</span>
              <span className="text-base font-bold font-mono text-emerald-300">
                QAR {grossMonthly.toFixed(2)}
              </span>
            </>
          )}
        </div>
      )}
    </>
  );
};
