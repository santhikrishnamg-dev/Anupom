import React, { useState } from 'react';
import { Download, Share, PlusSquare, X, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'navbar' | 'menu-item' | 'banner';
  onAction?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'navbar',
  onAction,
}) => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    shouldShowOneTimeIOSHint,
    install,
    dismissIOSHint,
  } = usePWAInstall();

  const [showIOSModal, setShowIOSModal] = useState(false);

  if (isInstalled) return null;

  const handleCloseOneTimeHint = () => {
    dismissIOSHint();
    setShowIOSModal(false);
  };

  const renderIOSInstructionsModal = (isOneTimeBanner: boolean) => (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4 safe-area-bottom"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-pwa-install-title"
    >
      <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-cyan-500/40 shadow-2xl p-5 text-slate-100 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-white p-1 shrink-0">
              <img src="/pwa-192x192.png" alt="Anupom HR" className="w-full h-full object-contain" />
            </div>
            <div>
              <h3 id="ios-pwa-install-title" className="text-sm font-bold text-white">
                Install Anupom HR
              </h3>
              <p className="text-[11px] text-cyan-300">Add to iPhone / iPad Home Screen</p>
            </div>
          </div>
          <button
            type="button"
            onClick={isOneTimeBanner ? handleCloseOneTimeHint : () => setShowIOSModal(false)}
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition cursor-pointer"
            aria-label="Close install instructions"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <ol className="space-y-2.5 text-xs text-slate-200 bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
          <li className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 font-bold flex items-center justify-center shrink-0">1</span>
            <span className="flex items-center gap-1.5 flex-wrap">
              Tap the <strong className="text-white inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 text-cyan-300" /> Share</strong> button in Safari&apos;s toolbar.
            </span>
          </li>
          <li className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 font-bold flex items-center justify-center shrink-0">2</span>
            <span className="flex items-center gap-1.5 flex-wrap">
              Scroll down and tap <strong className="text-white inline-flex items-center gap-1"><PlusSquare className="w-3.5 h-3.5 text-cyan-300" /> Add to Home Screen</strong>.
            </span>
          </li>
        </ol>

        <button
          type="button"
          onClick={isOneTimeBanner ? handleCloseOneTimeHint : () => setShowIOSModal(false)}
          className="w-full min-h-[44px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  );

  // Automatic one-time iOS Safari prompt banner
  const oneTimeIOSOverlay =
    variant === 'banner' && isIOS && shouldShowOneTimeIOSHint ? (
      <div className="w-full rounded-xl bg-cyan-950/50 border border-cyan-500/40 p-3 text-xs text-slate-100 flex items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={() => setShowIOSModal(true)}
          className="flex items-center gap-2.5 text-left min-h-[44px] flex-1 min-w-0 cursor-pointer"
        >
          <Smartphone className="w-4 h-4 text-cyan-300 shrink-0" />
          <div className="min-w-0">
            <p className="font-bold text-white truncate">Install Anupom HR on iOS</p>
            <p className="text-[11px] text-cyan-200 truncate">
              Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={handleCloseOneTimeHint}
          className="min-w-[44px] min-h-[44px] rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/70 flex items-center justify-center shrink-0 cursor-pointer"
          aria-label="Dismiss iOS install hint"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    ) : null;

  if (isInstallable) {
    if (variant === 'menu-item') {
      return (
        <button
          type="button"
          onClick={async () => {
            await install();
            onAction?.();
          }}
          className="w-full min-h-[44px] text-left px-3 py-2 rounded-xl text-xs font-semibold text-cyan-300 hover:bg-cyan-500/15 border border-cyan-500/30 flex items-center gap-2 transition cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>Install App</span>
        </button>
      );
    }

    if (variant === 'banner') {
      return (
        <button
          type="button"
          onClick={install}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <Download className="w-4 h-4 text-cyan-300 shrink-0" />
          <span>Install App on This Device</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={install}
        className="min-h-[44px] px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer shrink-0"
        title="Install Anupom HR App"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    if (variant === 'menu-item') {
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setShowIOSModal(true);
              onAction?.();
            }}
            className="w-full min-h-[44px] text-left px-3 py-2 rounded-xl text-xs font-semibold text-cyan-300 hover:bg-cyan-500/15 border border-cyan-500/30 flex items-center gap-2 transition cursor-pointer"
          >
            <Share className="w-4 h-4 shrink-0" />
            <span>Install on iOS</span>
          </button>
          {showIOSModal && renderIOSInstructionsModal(false)}
        </>
      );
    }

    if (variant === 'banner') {
      return (
        <>
          {oneTimeIOSOverlay}
          {showIOSModal && renderIOSInstructionsModal(shouldShowOneTimeIOSHint)}
        </>
      );
    }

    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSModal(true)}
          className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0"
          title="Install on iPhone / iPad via Safari"
        >
          <Share className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Install on iOS</span>
        </button>
        {showIOSModal && renderIOSInstructionsModal(false)}
      </>
    );
  }

  return null;
};
