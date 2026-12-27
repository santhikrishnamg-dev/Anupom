import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, ExternalLink, FolderOpen, Wallet, X, Download } from 'lucide-react';
import { useHR } from '../context/HRContext';
import { getPendingDCFApprovalsForUser } from '../utils/dcfNotifications';
import {
  consumeSharedInboxPayloads,
  getNotificationPermission,
  ReceivedSharePayload,
  registerFileLaunchConsumer,
  showServiceWorkerAlert,
  syncAppBadge,
} from '../utils/pwaPhase7';

interface PWAShareAndFileBridgeProps {
  onNavigateTab: (tab: string) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const PWAShareAndFileBridge: React.FC<PWAShareAndFileBridgeProps> = ({
  onNavigateTab,
}) => {
  const {
    isAuthenticated,
    currentUser,
    currentRole,
    employees,
    getExpiringDocuments,
    leaveRequests,
    separationRequests,
    approvalWorkflowConfigs,
    company,
    assets,
    itemIssuances,
    canUserViewModule,
    fleetAlertsSummary,
  } = useHR();

  const [incomingPayload, setIncomingPayload] = useState<ReceivedSharePayload | null>(null);
  const lastAlertTotalRef = useRef<number | null>(null);

  const actionableAlertCount = useMemo(() => {
    if (!isAuthenticated || !currentUser) return 0;

    const expiringDocsCount = getExpiringDocuments(60).filter((doc) => {
      const emp = employees.find((e) => e.id === doc.employeeId || (e.empNo && e.empNo === doc.empNo));
      if (!emp) return true;
      const status = (emp.status || '').toLowerCase().trim();
      return status !== 'inactive' && status !== 'terminated' && status !== 'resigned' && status !== 'separated' && status !== 'left' && emp.is_active !== false;
    }).length;

    const pendingLeavesCount = leaveRequests.filter((r) => {
      if (currentRole === 'Super Admin') return r.status.startsWith('Pending');
      if (currentRole === 'General Manager') return r.status === 'Pending GM';
      if (currentRole === 'HR Admin') return r.status === 'Pending HR';
      if (currentRole === 'Project Manager' || currentRole === 'Department Manager') {
        return r.status === 'Pending Project Manager' || r.status === 'Pending Manager';
      }
      if (currentRole === 'Project Engineer') return r.status === 'Pending Project Engineer';
      return false;
    }).length;

    const pendingDCFCount = getPendingDCFApprovalsForUser(separationRequests, {
      currentUser,
      currentRole,
      configs: approvalWorkflowConfigs,
      tenantId: company?.tenantId,
      assets,
      itemIssuances,
    }).length;

    const fleetAlertsCount = canUserViewModule('vehicles')
      ? fleetAlertsSummary?.totalActionableAlerts || 0
      : 0;

    return expiringDocsCount + pendingLeavesCount + pendingDCFCount + fleetAlertsCount;
  }, [
    isAuthenticated,
    currentUser,
    currentRole,
    employees,
    getExpiringDocuments,
    leaveRequests,
    separationRequests,
    approvalWorkflowConfigs,
    company?.tenantId,
    assets,
    itemIssuances,
    canUserViewModule,
    fleetAlertsSummary,
  ]);

  // Sync installed PWA App Badge count with pending alerts
  useEffect(() => {
    if (!isAuthenticated) {
      lastAlertTotalRef.current = null;
      syncAppBadge(0);
      return;
    }

    syncAppBadge(actionableAlertCount);

    // If user explicitly granted Notification permission earlier, notify on newly arriving alerts
    if (
      lastAlertTotalRef.current !== null &&
      actionableAlertCount > lastAlertTotalRef.current &&
      getNotificationPermission() === 'granted'
    ) {
      const diff = actionableAlertCount - lastAlertTotalRef.current;
      showServiceWorkerAlert({
        title: 'Anupom HR — Action Required',
        body: `${diff} new HR / approval alert${diff > 1 ? 's' : ''} awaiting review (${actionableAlertCount} total).`,
        url: '/?tab=dashboard',
        tag: 'anupom-hr-new-alert',
      });
    }
    lastAlertTotalRef.current = actionableAlertCount;
  }, [isAuthenticated, actionableAlertCount]);

  // Consume Web Share Target payloads and File Handling launches
  useEffect(() => {
    if (!isAuthenticated) return;

    consumeSharedInboxPayloads().then((payloads) => {
      if (payloads.length > 0) {
        setIncomingPayload(payloads[payloads.length - 1]);
      }
    });

    const unregisterFileConsumer = registerFileLaunchConsumer((payload) => {
      setIncomingPayload(payload);
    });

    return unregisterFileConsumer;
  }, [isAuthenticated]);

  if (!isAuthenticated || !incomingPayload) return null;

  const handleSaveLocally = (file: File) => {
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 safe-area-bottom"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-share-inbox-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-cyan-500/40 shadow-2xl p-5 text-slate-100 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <h3 id="pwa-share-inbox-title" className="text-sm font-bold text-white truncate">
                {incomingPayload.source === 'file-handler'
                  ? 'File Opened in Anupom HR'
                  : 'Shared Content Received'}
              </h3>
              <p className="text-[11px] text-cyan-300">
                Choose a destination module to continue
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIncomingPayload(null)}
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition cursor-pointer"
            aria-label="Close shared intake modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {(incomingPayload.title || incomingPayload.text || incomingPayload.url) && (
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-1 text-xs">
            {incomingPayload.title && (
              <p className="font-bold text-white break-words">{incomingPayload.title}</p>
            )}
            {incomingPayload.text && (
              <p className="text-slate-300 break-words">{incomingPayload.text}</p>
            )}
            {incomingPayload.url && (
              <a
                href={incomingPayload.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-cyan-300 hover:underline break-all"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>{incomingPayload.url}</span>
              </a>
            )}
          </div>
        )}

        {incomingPayload.files.length > 0 && (
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {incomingPayload.files.map((item, idx) => (
              <div
                key={`${item.name}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-100 truncate">{item.name}</p>
                  <p className="text-[10px] text-slate-400">
                    {item.type || 'Document'} • {formatBytes(item.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSaveLocally(item.file)}
                  className="min-h-[44px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                  title="Download file copy"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onNavigateTab('documents');
              setIncomingPayload(null);
            }}
            className="min-h-[44px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <FolderOpen className="w-4 h-4 shrink-0" />
            <span>Open Document Vault</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigateTab('finance-petty-cash');
              setIncomingPayload(null);
            }}
            className="min-h-[44px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Wallet className="w-4 h-4 text-amber-300 shrink-0" />
            <span>Open Petty Cash</span>
          </button>
        </div>
      </div>
    </div>
  );
};
