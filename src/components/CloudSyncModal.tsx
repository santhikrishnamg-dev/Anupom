import React, { useState } from 'react';
import { useHR } from '../context/HRContext';
import { 
  Database, 
  Cloud, 
  Upload, 
  Download, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  ShieldCheck, 
  Layers, 
  Users, 
  Briefcase, 
  Building2, 
  Clock,
  Check,
  Server
} from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';

interface CloudSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({ isOpen, onClose }) => {
  const { 
    employees, 
    projects, 
    departments, 
    pettyCashStatements, 
    leaveRequests,
    firebaseConnected, 
    firebaseSyncing, 
    lastFirebaseSyncAt,
    cloudSyncStatusMessage,
    uploadSystemDataToCloud,
    downloadSystemDataFromCloud
  } = useHR();

  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const handleUpload = async () => {
    setIsProcessing(true);
    setNotification(null);
    try {
      const res = await uploadSystemDataToCloud();
      if (res.success) {
        setNotification({
          type: 'success',
          message: `Success! Linked and uploaded ${res.count || employees.length} employees, ${projects.length} projects, and all system records to Cloud Database (${firebaseConfig.projectId}). All logins irrespective of system will now load this exact dataset.`
        });
      } else {
        setNotification({ type: 'error', message: res.message });
      }
    } catch (e: any) {
      setNotification({ type: 'error', message: e?.message || 'Upload failed' });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = async () => {
    setIsProcessing(true);
    setNotification(null);
    try {
      const res = await downloadSystemDataFromCloud();
      if (res.success) {
        setNotification({
          type: 'success',
          message: `Success! Pulled and synchronized latest cloud data (${res.count} employees loaded into this system).`
        });
      } else {
        setNotification({ type: 'error', message: res.message });
      }
    } catch (e: any) {
      setNotification({ type: 'error', message: e?.message || 'Download failed' });
    } finally {
      setIsProcessing(false);
    }
  };

  const activeEmployees = employees.filter(e => e.status === 'Active').length;
  const exitEmployees = employees.filter(e => e.status === 'Resigned' || e.status === 'Terminated' || e.status === 'Inactive').length;

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl bg-slate-900 border border-cyan-500/30 rounded-2xl shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-cyan-950/70 border border-cyan-500/30 text-cyan-400">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center space-x-2">
                <span>Centralized Cloud Database Synchronization</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                  {firebaseConfig.projectId}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Single Source of Truth • Universal Real-Time Link Across All Systems & Logins
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          
          {/* Status Banner */}
          <div className={`p-4 rounded-xl border flex items-start space-x-3.5 ${
            firebaseConnected 
              ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-200' 
              : 'bg-amber-950/30 border-amber-500/30 text-amber-200'
          }`}>
            {firebaseConnected ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="text-xs space-y-1">
              <div className="font-bold text-white flex items-center space-x-2">
                <span>{firebaseConnected ? 'Cloud Database Connected & Active' : 'Connecting to Cloud Database'}</span>
                <span className="text-[11px] text-slate-400">
                  (Project: {firebaseConfig.projectId} • DB: {firebaseConfig.firestoreDatabaseId || '(default)'})
                </span>
              </div>
              <p className="text-slate-300">
                {cloudSyncStatusMessage || (firebaseConnected 
                  ? 'All changes synchronize automatically via Firestore live websockets. Any user logging in on any computer or mobile device accesses this centralized database.'
                  : 'Waiting for cloud connection... Local storage caching active.')}
              </p>
              {lastFirebaseSyncAt && (
                <div className="text-[11px] font-mono text-cyan-300 pt-1 flex items-center space-x-1">
                  <Clock className="w-3 h-3" />
                  <span>Last Cloud Sync: {new Date(lastFirebaseSyncAt).toLocaleString()}</span>
                </div>
              )}
            </div>
          </div>

          {/* Current System Data Summary */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
            <h4 className="text-xs font-semibold text-slate-300 mb-3 flex items-center space-x-2">
              <Server className="w-4 h-4 text-cyan-400" />
              <span>Current System Data Snapshot (Ready for All Logins)</span>
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5">
                <div className="text-[10px] text-slate-400 font-medium">Total Employees</div>
                <div className="text-lg font-bold text-white font-mono mt-0.5">{employees.length}</div>
                <div className="text-[9px] text-emerald-400">{activeEmployees} Active • {exitEmployees} Exit</div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5">
                <div className="text-[10px] text-slate-400 font-medium">Company Projects</div>
                <div className="text-lg font-bold text-cyan-400 font-mono mt-0.5">{projects.length}</div>
                <div className="text-[9px] text-slate-400">Active Contracts</div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5">
                <div className="text-[10px] text-slate-400 font-medium">Departments</div>
                <div className="text-lg font-bold text-amber-400 font-mono mt-0.5">{departments.length}</div>
                <div className="text-[9px] text-slate-400">Organizational Units</div>
              </div>
              <div className="bg-slate-900/90 border border-slate-800 rounded-lg p-2.5">
                <div className="text-[10px] text-slate-400 font-medium">Petty Cash Vouchers</div>
                <div className="text-lg font-bold text-purple-400 font-mono mt-0.5">{pettyCashStatements.length}</div>
                <div className="text-[9px] text-slate-400">Monthly Ledgers</div>
              </div>
            </div>
          </div>

          {/* Action Notifications */}
          {notification && (
            <div className={`p-3.5 rounded-xl text-xs flex items-start space-x-2.5 border ${
              notification.type === 'success' 
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300' 
                : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
            }`}>
              {notification.type === 'success' ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{notification.message}</span>
            </div>
          )}

          {/* Main Sync Actions */}
          <div className="space-y-3 pt-1">
            {/* Action 1: Upload / Link This System's Data */}
            <div className="p-4 rounded-xl border border-cyan-500/30 bg-gradient-to-r from-cyan-950/30 to-blue-950/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="font-bold text-sm text-white flex items-center space-x-1.5">
                  <Upload className="w-4 h-4 text-cyan-400" />
                  <span>Link & Upload This System's Data to Cloud for All Logins</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed max-w-md">
                  Uploads the current exact <strong>{employees.length} employees</strong>, <strong>{projects.length} projects</strong>, payroll, and vouchers from this system to the central cloud database so every device, browser, and login loads this exact dataset.
                </p>
              </div>
              <button
                onClick={handleUpload}
                disabled={isProcessing || firebaseSyncing}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center justify-center space-x-2 shadow-lg shadow-cyan-600/30 transition disabled:opacity-50 shrink-0 cursor-pointer"
              >
                {isProcessing || firebaseSyncing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Uploading to Cloud...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>Link & Upload to Cloud</span>
                  </>
                )}
              </button>
            </div>

            {/* Action 2: Download / Pull Cloud Data */}
            <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="font-bold text-sm text-slate-200 flex items-center space-x-1.5">
                  <Download className="w-4 h-4 text-emerald-400" />
                  <span>Pull / Download Latest Cloud Data to This System</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed max-w-md">
                  Fetches the latest live records from the Cloud Database ({firebaseConfig.projectId}) and applies them to this device.
                </p>
              </div>
              <button
                onClick={handleDownload}
                disabled={isProcessing || firebaseSyncing}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs flex items-center justify-center space-x-2 transition disabled:opacity-50 shrink-0 cursor-pointer"
              >
                {isProcessing || firebaseSyncing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Downloading...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Pull Latest Cloud Data</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Security & Multi-System Note */}
          <div className="p-3 bg-slate-950 border border-slate-800/80 rounded-xl text-[11px] text-slate-400 flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              Real-time synchronization ensures all <strong>Super Admin, HR, Manager, and Employee logins</strong> see consistent, synchronized information irrespective of machine or location.
            </span>
          </div>

        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-800 flex items-center justify-between bg-slate-950/60 text-xs">
          <div className="text-slate-400 flex items-center space-x-2">
            <span>Project: <code className="text-cyan-400 font-mono">{firebaseConfig.projectId}</code></span>
            <span>•</span>
            <span>Database: <code className="text-cyan-400 font-mono">{firebaseConfig.firestoreDatabaseId || '(default)'}</code></span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
