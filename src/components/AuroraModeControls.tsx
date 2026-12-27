import React from 'react';
import { Sun, Moon, Monitor, Check, Sparkles } from 'lucide-react';
import { useHR } from '../context/HRContext';
import { AURORA_THEME_ID, AuroraGlassMode } from '../utils/auroraThemeController';

const AURORA_MODE_ENTRIES: Array<{
  mode: AuroraGlassMode;
  label: string;
  subLabel: string;
  swatches: [string, string, string];
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    mode: 'light',
    label: 'Aurora Glass · Light',
    subLabel: 'Luminous daylight frosted glass',
    swatches: ['#EEF2FF', '#FFFFFF', '#4338CA'],
    icon: Sun,
  },
  {
    mode: 'dark',
    label: 'Aurora Glass · Dark',
    subLabel: 'Deep obsidian-indigo aurora glass',
    swatches: ['#0B0A1F', '#1C1A40', '#A5B4FC'],
    icon: Moon,
  },
  {
    mode: 'auto',
    label: 'Aurora Glass · Auto',
    subLabel: 'Follows OS Light / Dark setting',
    swatches: ['#0F1530', '#F4F7FB', '#A5B4FC'],
    icon: Monitor,
  },
];

/**
 * Small Sun / Moon / Auto mode toggle placed in the top bar.
 * Cycles Light -> Dark -> Auto when Aurora Glass is active, or activates Aurora Glass in the next mode.
 */
export const AuroraTopBarModeToggle: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { themePalette, auroraMode, resolvedAuroraMode, setThemePalette, setAuroraMode } = useHR();
  const isAuroraActive = themePalette === AURORA_THEME_ID;

  const handleCycle = () => {
    if (!isAuroraActive) {
      setThemePalette(AURORA_THEME_ID);
      setAuroraMode('dark');
      return;
    }
    const order: AuroraGlassMode[] = ['light', 'dark', 'auto'];
    const next = order[(order.indexOf(auroraMode) + 1) % order.length];
    setAuroraMode(next);
  };

  const ActiveIcon =
    !isAuroraActive
      ? Moon
      : auroraMode === 'auto'
        ? Monitor
        : resolvedAuroraMode === 'dark'
          ? Moon
          : Sun;

  const label = !isAuroraActive
    ? 'Aurora'
    : auroraMode === 'auto'
      ? `Auto (${resolvedAuroraMode === 'dark' ? 'Dark' : 'Light'})`
      : auroraMode === 'dark'
        ? 'Dark'
        : 'Light';

  return (
    <button
      type="button"
      onClick={handleCycle}
      className={`erp-header-glass-btn px-2 py-1.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700/60 transition flex items-center gap-1.5 text-[11px] font-semibold shadow-sm min-h-[36px] shrink-0 cursor-pointer ${
        isAuroraActive ? 'text-indigo-200 border-indigo-400/40' : 'text-slate-200'
      } ${className}`}
      title={
        isAuroraActive
          ? `Aurora Glass Mode: ${label} — Click to switch Light / Dark / Auto`
          : 'Switch to Aurora Glass Dark / Light / Auto'
      }
      aria-label={`Aurora Glass appearance mode: ${label}. Click to cycle Light, Dark, and Auto.`}
    >
      <ActiveIcon className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden xl:inline whitespace-nowrap">{label}</span>
    </button>
  );
};

/**
 * Entries shown right next to "Ocean Breeze" inside the existing theme switcher popover.
 */
export const AuroraThemeMenuSection: React.FC<{ onSelectClose?: () => void }> = ({ onSelectClose }) => {
  const {
    themePalette,
    auroraMode,
    resolvedAuroraMode,
    reduceEffects,
    setThemePalette,
    setAuroraMode,
    setReduceEffects,
  } = useHR();

  const isAuroraActive = themePalette === AURORA_THEME_ID;

  return (
    <div className="space-y-1 pb-1.5 mb-1 border-b border-slate-800/70">
      {AURORA_MODE_ENTRIES.map((entry) => {
        const Icon = entry.icon;
        const isSelected = isAuroraActive && auroraMode === entry.mode;
        return (
          <button
            key={entry.mode}
            type="button"
            onClick={() => {
              setThemePalette(AURORA_THEME_ID);
              setAuroraMode(entry.mode);
              onSelectClose?.();
            }}
            className={`w-full text-start px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition group cursor-pointer ${
              isSelected
                ? 'bg-cyan-500/15 border border-cyan-500/40 text-white font-semibold'
                : 'hover:bg-slate-800/80 text-slate-300 border border-transparent'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex -space-x-1 shrink-0 p-0.5 bg-slate-950/80 rounded-md border border-slate-800">
                {entry.swatches.map((hex, idx) => (
                  <span
                    key={idx}
                    className="w-3 h-3 rounded-full border border-slate-900"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div className="truncate min-w-0">
                <div className="flex items-center gap-1.5">
                  <Icon className="w-3 h-3 shrink-0 text-indigo-300" />
                  <span className="text-xs truncate">{entry.label}</span>
                  {entry.mode === 'auto' && isSelected && (
                    <span className="text-[9px] px-1 rounded border border-indigo-400/40 text-indigo-200 font-mono shrink-0">
                      {resolvedAuroraMode === 'dark' ? 'Dark' : 'Light'}
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-400 truncate">{entry.subLabel}</p>
              </div>
            </div>
            {isSelected && <Check className="w-4 h-4 text-cyan-400 shrink-0 ms-1.5" />}
          </button>
        );
      })}

      <button
        type="button"
        role="switch"
        aria-checked={reduceEffects}
        onClick={() => setReduceEffects(!reduceEffects)}
        className="w-full px-2.5 py-1.5 rounded-lg text-[11px] flex items-center justify-between text-slate-300 hover:bg-slate-800/70 border border-transparent transition cursor-pointer"
        title="Disable background aurora drift, blur, and sweeps for lower GPU usage"
      >
        <span className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
          <span>Reduce effects (Low GPU)</span>
        </span>
        <span
          className={`inline-flex items-center w-8 h-4 rounded-full p-0.5 transition-colors ${
            reduceEffects ? 'bg-indigo-500 justify-end' : 'bg-slate-700 justify-start'
          }`}
        >
          <span className="w-3 h-3 rounded-full bg-white block shadow-sm" />
        </span>
      </button>
    </div>
  );
};
