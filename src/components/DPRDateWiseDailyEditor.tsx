import React, { useState, useMemo } from 'react';
import { DailyProgressReportRecord } from '../types';
import { 
  Calendar, 
  ChevronLeft, 
  ChevronRight, 
  Users, 
  CloudSun, 
  Layers, 
  Package, 
  FileText, 
  CheckCircle2, 
  Copy, 
  Sparkles, 
  Save, 
  Plus, 
  Clock,
  TrendingUp,
  MapPin,
  Building2,
  ShieldCheck,
  AlertTriangle
} from 'lucide-react';

interface DPRDateWiseDailyEditorProps {
  activeDPR: DailyProgressReportRecord;
  selectedDay: number;
  onSelectDay: (day: number) => void;
  onUpdateDailyValue: (type: 'material' | 'activity', itemId: string, day: number, value: number) => void;
  onUpdateAttendance: (day: number, workersCount?: number, staffCount?: number) => void;
  onUpdateWeatherRemark: (day: number, weather?: string, note?: string) => void;
}

export const DPRDateWiseDailyEditor: React.FC<DPRDateWiseDailyEditorProps> = ({
  activeDPR,
  selectedDay,
  onSelectDay,
  onUpdateDailyValue,
  onUpdateAttendance,
  onUpdateWeatherRemark
}) => {
  const daysArray = useMemo(() => Array.from({ length: 31 }, (_, i) => i + 1), []);

  const currentWorkers = activeDPR.dailyAttendanceWorkers?.[selectedDay] ?? '';
  const currentStaff = activeDPR.dailyAttendanceStaff?.[selectedDay] ?? '';
  const currentWeather = activeDPR.weatherRemarks?.[selectedDay] ?? '';
  const currentNote = activeDPR.dailyWorkNotes?.[selectedDay] ?? '';

  // Calculate day summary metrics
  const daySummary = useMemo(() => {
    let dayScopeTotal = 0;
    let dayMaterialsTotal = 0;
    let activeActivitiesCount = 0;
    let activeMaterialsCount = 0;

    activeDPR.activities.forEach(a => {
      const v = a.dailyProgress[selectedDay] || 0;
      if (v > 0) {
        dayScopeTotal += v;
        activeActivitiesCount++;
      }
    });

    activeDPR.materials.forEach(m => {
      const v = m.dailyConsumption[selectedDay] || 0;
      if (v > 0) {
        dayMaterialsTotal += v;
        activeMaterialsCount++;
      }
    });

    return {
      dayScopeTotal: Math.round(dayScopeTotal * 100) / 100,
      dayMaterialsTotal: Math.round(dayMaterialsTotal * 100) / 100,
      activeActivitiesCount,
      activeMaterialsCount
    };
  }, [activeDPR, selectedDay]);

  const handlePrevDay = () => {
    if (selectedDay > 1) onSelectDay(selectedDay - 1);
  };

  const handleNextDay = () => {
    if (selectedDay < 31) onSelectDay(selectedDay + 1);
  };

  const handleCopyPrevDayManpower = () => {
    if (selectedDay > 1) {
      const prevWorkers = activeDPR.dailyAttendanceWorkers?.[selectedDay - 1];
      const prevStaff = activeDPR.dailyAttendanceStaff?.[selectedDay - 1];
      const prevWeather = activeDPR.weatherRemarks?.[selectedDay - 1];
      if (prevWorkers !== undefined || prevStaff !== undefined) {
        onUpdateAttendance(selectedDay, prevWorkers, prevStaff);
      }
      if (prevWeather !== undefined) {
        onUpdateWeatherRemark(selectedDay, prevWeather, currentNote);
      }
    }
  };

  const weatherPresets = [
    'Sunny 41°C',
    'Clear 42°C',
    'Hot & Humid 44°C',
    'Windy / Dust 39°C',
    'Partly Cloudy 38°C'
  ];

  return (
    <div className="space-y-6">

      {/* 31-Day Interactive Navigation Ribbon */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-5 h-5 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Select Site Day for Date-Wise Logging
            </h3>
            <span className="text-xs text-slate-500 font-medium">({activeDPR.month})</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrevDay}
              disabled={selectedDay <= 1}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 font-semibold text-xs rounded-lg flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev Day
            </button>
            <span className="px-3 py-1 bg-blue-50 text-blue-800 font-black text-xs rounded-lg border border-blue-200">
              Day {String(selectedDay).padStart(2, '0')} of 31
            </span>
            <button
              onClick={handleNextDay}
              disabled={selectedDay >= 31}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-700 font-semibold text-xs rounded-lg flex items-center gap-1 transition-colors"
            >
              Next Day
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Day Pills Bar (1..31) with activity indicators */}
        <div className="grid grid-cols-8 sm:grid-cols-16 md:grid-cols-31 gap-1.5 pt-1 overflow-x-auto">
          {daysArray.map(day => {
            const isSelected = day === selectedDay;
            // Check if day has any logged data
            const hasAct = activeDPR.activities.some(a => (a.dailyProgress[day] || 0) > 0);
            const hasMat = activeDPR.materials.some(m => (m.dailyConsumption[day] || 0) > 0);
            const hasData = hasAct || hasMat || (activeDPR.dailyAttendanceWorkers?.[day] || 0) > 0;

            return (
              <button
                key={day}
                onClick={() => onSelectDay(day)}
                className={`h-11 rounded-xl flex flex-col items-center justify-center relative transition-all ${
                  isSelected
                    ? 'bg-blue-600 text-white font-black shadow-md ring-2 ring-blue-400/40 scale-105 z-10'
                    : hasData
                    ? 'bg-blue-50/80 hover:bg-blue-100 text-slate-900 font-bold border border-blue-200/80'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-500 font-medium border border-slate-200/60'
                }`}
              >
                <span className="text-[11px] leading-none">{String(day).padStart(2, '0')}</span>
                {hasData && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1 ${
                      isSelected ? 'bg-amber-300' : 'bg-blue-600'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Control Panel */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-xl space-y-6">
        
        {/* Day Header & Metadata */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 bg-amber-400 text-slate-950 font-black text-xs rounded-md uppercase">
                Day {String(selectedDay).padStart(2, '0')} Log
              </span>
              <span className="text-slate-400 text-xs">
                {activeDPR.projectName} • {activeDPR.location || 'Ras Laffan'}
              </span>
            </div>
            <h2 className="text-xl font-black text-white mt-1">
              Daily Site Log & Progress Entry
            </h2>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {selectedDay > 1 && (
              <button
                onClick={handleCopyPrevDayManpower}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors border border-slate-700"
              >
                <Copy className="w-3.5 h-3.5 text-blue-400" />
                Copy Day {selectedDay - 1} Manpower & Weather
              </button>
            )}
            <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-800/80 rounded-lg border border-slate-700/60 text-xs">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="text-slate-300">Live Auto-Saved</span>
            </div>
          </div>
        </div>

        {/* Day Manpower & Weather Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          
          {/* Site Workers Input */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-4 space-y-2">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Users className="w-4 h-4 text-blue-400" />
                Site Workers on Duty
              </span>
              <span className="text-[10px] text-slate-400 font-normal">Heads</span>
            </label>
            <input
              type="number"
              min="0"
              placeholder="e.g. 48"
              value={currentWorkers}
              onChange={(e) => {
                const val = e.target.value === '' ? undefined : parseInt(e.target.value, 10);
                onUpdateAttendance(selectedDay, val, typeof currentStaff === 'number' ? currentStaff : undefined);
              }}
              className="w-full px-3.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-bold text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-slate-400">Applicators, masons, painters & helpers</p>
          </div>

          {/* Site Staff Input */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-4 space-y-2">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-400" />
                Site Engineers & Staff
              </span>
              <span className="text-[10px] text-slate-400 font-normal">Heads</span>
            </label>
            <input
              type="number"
              min="0"
              placeholder="e.g. 6"
              value={currentStaff}
              onChange={(e) => {
                const val = e.target.value === '' ? undefined : parseInt(e.target.value, 10);
                onUpdateAttendance(selectedDay, typeof currentWorkers === 'number' ? currentWorkers : undefined, val);
              }}
              className="w-full px-3.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-bold text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <p className="text-[11px] text-slate-400">Site engineers, QA/QC, safety officers & foreman</p>
          </div>

          {/* Weather & Temperature */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-4 space-y-2">
            <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <CloudSun className="w-4 h-4 text-amber-400" />
                Weather / Temp Condition
              </span>
            </label>
            <input
              type="text"
              placeholder="e.g. Sunny 42°C"
              value={currentWeather}
              onChange={(e) => onUpdateWeatherRemark(selectedDay, e.target.value, currentNote)}
              className="w-full px-3.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white font-semibold text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <div className="flex gap-1 overflow-x-auto pt-0.5">
              {weatherPresets.slice(0, 3).map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onUpdateWeatherRemark(selectedDay, preset, currentNote)}
                  className="px-2 py-0.5 bg-slate-700/60 hover:bg-slate-700 text-[10px] rounded text-slate-300 whitespace-nowrap"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

        </div>

        {/* Daily Work Notes / Location Remarks */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-4 space-y-2">
          <label className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-indigo-400" />
              Day {selectedDay} Site Notes, Sector & Specific Work Locations
            </span>
          </label>
          <input
            type="text"
            placeholder="e.g. Sector 4 Pipe Rack Level 1 & 2 structural steel coating, touch-up on welded joints"
            value={currentNote}
            onChange={(e) => onUpdateWeatherRemark(selectedDay, currentWeather, e.target.value)}
            className="w-full px-3.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

      </div>

      {/* SECTION 1: ACTIVITIES PROGRESS FOR DAY */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 bg-emerald-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <Layers className="w-5 h-5 text-emerald-400" />
              Activities Executed on Day {String(selectedDay).padStart(2, '0')}
            </h3>
            <p className="text-xs text-emerald-200/80 mt-0.5">
              Enter progress achieved today. Real-time updates sync directly to the monthly matrix.
            </p>
          </div>
          <div className="px-3 py-1 bg-emerald-800 rounded-lg text-xs font-bold text-emerald-100 self-start sm:self-auto">
            Day Total: {daySummary.dayScopeTotal.toLocaleString()} SQM
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12 text-center">S/N</th>
                <th className="px-4 py-3 min-w-[220px]">Activity Scope Description</th>
                <th className="px-3 py-3 w-20 text-center">Unit</th>
                <th className="px-3 py-3 w-28 text-right bg-emerald-50 text-emerald-950 font-bold">
                  Day {selectedDay} Quantity
                </th>
                <th className="px-3 py-3 w-28 text-right">This Month Total</th>
                <th className="px-3 py-3 w-28 text-right">Cumulative Done</th>
                <th className="px-3 py-3 w-28 text-right">Balance Scope</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {activeDPR.activities.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-6 text-center text-slate-500 italic">
                    No activities defined.
                  </td>
                </tr>
              ) : (
                activeDPR.activities.map((act, idx) => {
                  const dayVal = act.dailyProgress[selectedDay] || 0;
                  const monthTotal = Object.values(act.dailyProgress || {}).reduce<number>((sum, v) => sum + (typeof v === 'number' ? v : (Number(v) || 0)), 0);
                  const cumTotal = Math.round(((act.untilPrevMonth || 0) + monthTotal) * 100) / 100;
                  const balance = act.targetTotal ? Math.max(0, Math.round((act.targetTotal - cumTotal) * 100) / 100) : '-';

                  return (
                    <tr key={act.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 text-center text-slate-500 font-medium">{idx + 1}</td>
                      <td className="px-4 py-3 font-bold text-slate-900">{act.activity}</td>
                      <td className="px-3 py-3 text-center text-slate-500 font-mono">{act.unit}</td>
                      <td className="px-3 py-2 text-right bg-emerald-50/40">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={dayVal === 0 ? '' : dayVal}
                          placeholder="0"
                          onChange={(e) => {
                            const parsed = parseFloat(e.target.value) || 0;
                            onUpdateDailyValue('activity', act.id, selectedDay, parsed);
                          }}
                          className="w-28 px-3 py-1.5 text-right font-black text-emerald-900 bg-white border border-emerald-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-slate-700">
                        {monthTotal.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-slate-900">
                        {cumTotal.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-amber-700">
                        {balance.toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* SECTION 2: MATERIALS CONSUMPTION FOR DAY */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 bg-indigo-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold flex items-center gap-2">
              <Package className="w-5 h-5 text-indigo-400" />
              Materials Consumed on Day {String(selectedDay).padStart(2, '0')}
            </h3>
            <p className="text-xs text-indigo-200/80 mt-0.5">
              Enter daily consumption quantity. Closing stock recalculates instantly.
            </p>
          </div>
          <div className="px-3 py-1 bg-indigo-900 rounded-lg text-xs font-bold text-indigo-100 self-start sm:self-auto">
            Day Total: {daySummary.dayMaterialsTotal.toLocaleString()} Units
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 w-12 text-center">S/N</th>
                <th className="px-4 py-3 min-w-[220px]">Material Description</th>
                <th className="px-3 py-3 w-20 text-center">Unit</th>
                <th className="px-3 py-3 w-28 text-right bg-indigo-50 text-indigo-950 font-bold">
                  Day {selectedDay} Consumed
                </th>
                <th className="px-3 py-3 w-28 text-right">Opening Stock</th>
                <th className="px-3 py-3 w-28 text-right">Received</th>
                <th className="px-3 py-3 w-28 text-right text-rose-700 font-bold">Month Consumed</th>
                <th className="px-3 py-3 w-28 text-right text-emerald-700 font-bold">Closing Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {activeDPR.materials.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-6 text-center text-slate-500 italic">
                    No materials defined.
                  </td>
                </tr>
              ) : (
                activeDPR.materials.map((mat, idx) => {
                  const dayVal = mat.dailyConsumption[selectedDay] || 0;
                  const monthTotal = Object.values(mat.dailyConsumption || {}).reduce<number>((sum, v) => sum + (typeof v === 'number' ? v : (Number(v) || 0)), 0);
                  const closing = mat.closingStock !== undefined ? mat.closingStock : (mat.openingStock + mat.received - monthTotal);

                  return (
                    <tr key={mat.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 text-center text-slate-500 font-medium">{idx + 1}</td>
                      <td className="px-4 py-3 font-bold text-slate-900">{mat.material}</td>
                      <td className="px-3 py-3 text-center text-slate-500 font-mono">{mat.unit}</td>
                      <td className="px-3 py-2 text-right bg-indigo-50/40">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={dayVal === 0 ? '' : dayVal}
                          placeholder="0"
                          onChange={(e) => {
                            const parsed = parseFloat(e.target.value) || 0;
                            onUpdateDailyValue('material', mat.id, selectedDay, parsed);
                          }}
                          className="w-28 px-3 py-1.5 text-right font-black text-indigo-900 bg-white border border-indigo-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                        />
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-slate-700">
                        {mat.openingStock.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold text-emerald-700">
                        {mat.received.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-rose-700">
                        {monthTotal.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-right font-black text-emerald-700">
                        {closing.toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
