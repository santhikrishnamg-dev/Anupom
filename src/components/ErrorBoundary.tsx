import React, { Component } from 'react';
import { RefreshCw, RotateCcw, Copy, Check, ShieldAlert, Download, Play } from 'lucide-react';
import { attemptGuardedChunkReload, isDynamicImportError } from '../utils/moduleLoaders';

interface Props {
  children: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
  copied: boolean;
  exported: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      copied: false,
      exported: false
    };
  }

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      error
    };
  }

  public componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    if (isDynamicImportError(error) && attemptGuardedChunkReload()) {
      return;
    }
    console.error('Anupom HRMIS Uncaught Application Error:', error, errorInfo);
    this.setState({
      error,
      errorInfo
    });
  }

  private handleCopyError = () => {
    const errorDetails = `=== ANUPOM HRMIS SYSTEM CRASH REPORT ===
Timestamp: ${new Date().toISOString()}
Error: ${this.state.error?.toString()}
Stack:
${this.state.error?.stack || 'No stack trace'}

Component Stack:
${this.state.errorInfo?.componentStack || 'No component stack'}
`;
    navigator.clipboard?.writeText(errorDetails);
    this.setState({ copied: true });
    setTimeout(() => this.setState({ copied: false }), 2500);
  };

  private handleExportBackup = () => {
    try {
      const backupData: Record<string, any> = {
        exportedAt: new Date().toISOString(),
        system: 'ANUPOM HRMIS',
        errorContext: this.state.error?.message,
        storageItems: {}
      };

      if (typeof localStorage !== 'undefined') {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.startsWith('anupom_') || key.includes('auth'))) {
            try {
              backupData.storageItems[key] = JSON.parse(localStorage.getItem(key) || 'null');
            } catch {
              backupData.storageItems[key] = localStorage.getItem(key);
            }
          }
        }
      }

      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ANUPOM_HRMIS_EMERGENCY_BACKUP_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      this.setState({ exported: true });
      setTimeout(() => this.setState({ exported: false }), 2500);
    } catch (e) {
      console.error('Failed generating emergency data backup:', e);
    }
  };

  private handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  private handleResetCache = () => {
    if (confirm('Clear local app cache and reload? Your cloud database data is preserved.')) {
      try {
        localStorage.clear();
      } catch (_) {}
      window.location.reload();
    }
  };

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] bg-slate-950 text-slate-100 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl space-y-6">
            <div className="flex items-center space-x-3 border-b border-slate-800 pb-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white tracking-tight">
                  Application Runtime Error Detected
                </h1>
                <p className="text-xs text-rose-300">
                  Anupom HRMIS captured an unexpected error before it could crash the browser.
                </p>
              </div>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2 font-mono text-xs">
              <div className="text-rose-400 font-bold break-words">
                {this.state.error?.name || 'Error'}: {this.state.error?.message || 'Unknown runtime error'}
              </div>
              {this.state.errorInfo?.componentStack && (
                <pre className="text-[11px] text-slate-400 max-h-48 overflow-y-auto whitespace-pre-wrap p-2 bg-slate-900/60 rounded border border-slate-800">
                  {this.state.errorInfo.componentStack.trim()}
                </pre>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={this.handleCopyError}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center space-x-2 transition cursor-pointer"
                >
                  {this.state.copied ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span className="text-emerald-300">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-slate-400" />
                      <span>Copy Report</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={this.handleExportBackup}
                  className="px-3.5 py-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-500/40 text-xs font-semibold flex items-center space-x-2 transition cursor-pointer"
                  title="Export all accessible local data as a JSON backup file"
                >
                  {this.state.exported ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span>Backup Downloaded!</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4 text-emerald-400" />
                      <span>Export Data Backup</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="px-3.5 py-2 rounded-xl bg-cyan-950/60 hover:bg-cyan-900/70 text-cyan-300 border border-cyan-500/40 text-xs font-semibold transition flex items-center space-x-1.5 cursor-pointer"
                  title="Retry rendering the application component tree"
                >
                  <Play className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Retry</span>
                </button>

                <button
                  type="button"
                  onClick={this.handleResetCache}
                  className="px-3.5 py-2 rounded-xl bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-500/40 text-xs font-semibold transition flex items-center space-x-1.5 cursor-pointer"
                  title="Wipes local storage cache to clear QuotaExceededError"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Cache</span>
                </button>

                <button
                  type="button"
                  onClick={this.handleReload}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-cyan-950/50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Reload App</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
