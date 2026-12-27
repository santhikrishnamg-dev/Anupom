import React, { useMemo, useState, useEffect, useRef, useTransition, Suspense } from 'react';
import {
  FileText,
  PlusCircle,
  Inbox,
  BarChart3,
  Settings,
  Bell,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import { useHR } from '../../../context/HRContext';
import { canUserActOnApprovalStep, getMRFRoleCapabilities } from '../../../utils/manpowerRequisitionService';
import { RequisitionListView } from './RequisitionListView';
import { lazyWithRetry } from '../../../utils/moduleLoaders';

const loadMrfForm = () => import('./ManpowerRequisitionFormView').then(m => ({ default: m.ManpowerRequisitionFormView }));
const loadMrfInbox = () => import('./RequisitionApprovalInboxView').then(m => ({ default: m.RequisitionApprovalInboxView }));
const loadMrfDetail = () => import('./RequisitionDetailView').then(m => ({ default: m.RequisitionDetailView }));
const loadMrfDashboard = () => import('./RequisitionDashboardView').then(m => ({ default: m.RequisitionDashboardView }));
const loadMrfAdmin = () => import('./RequisitionAdminSettingsView').then(m => ({ default: m.RequisitionAdminSettingsView }));

const ManpowerRequisitionFormView = lazyWithRetry('mrf-form', loadMrfForm);
const RequisitionApprovalInboxView = lazyWithRetry('mrf-inbox', loadMrfInbox);
const RequisitionDetailView = lazyWithRetry('mrf-detail', loadMrfDetail);
const RequisitionDashboardView = lazyWithRetry('mrf-dashboard', loadMrfDashboard);
const RequisitionAdminSettingsView = lazyWithRetry('mrf-admin', loadMrfAdmin);

type MrfScreen = 'list' | 'form' | 'inbox' | 'detail' | 'dashboard' | 'admin';

export const ManpowerRequisitionHub: React.FC = () => {
  const {
    manpowerRequisitions,
    requisitionApprovals,
    mrfNotifications,
    markMrfNotificationsRead,
    currentRole,
    currentUser,
  } = useHR();

  const caps = getMRFRoleCapabilities(currentRole, currentUser);
  const canCreateDraft = caps.isAdmin || caps.isHR || caps.isHOD || caps.isDepartmentUser;
  const readerId = currentUser?.id || currentRole || 'system';
  const [screen, setScreen] = useState<MrfScreen>('list');
  const [, startScreenTransition] = useTransition();
  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [detailReqId, setDetailReqId] = useState<string | null>(null);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const notifPanelRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<{ msg: string; isError?: boolean } | null>(null);

  useEffect(() => {
    if (!showNotifPanel) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (notifPanelRef.current && !notifPanelRef.current.contains(event.target as Node)) {
        setShowNotifPanel(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowNotifPanel(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside, true);
    document.addEventListener('touchstart', handleClickOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showNotifPanel]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadMrfForm().catch(() => {});
      loadMrfDetail().catch(() => {});
      loadMrfInbox().catch(() => {});
      loadMrfDashboard().catch(() => {});
      loadMrfAdmin().catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, []);

  const triggerNotice = (msg: string, isError?: boolean) => {
    setNotice({ msg, isError });
    setTimeout(() => setNotice(null), 6000);
  };

  const myPendingApprovalsCount = useMemo(() => {
    return manpowerRequisitions.filter(req => {
      const step = requisitionApprovals.find(s => s.requisitionId === req.id && s.status === 'Pending');
      if (!step) return false;
      return canUserActOnApprovalStep(step, req, currentRole, currentUser);
    }).length;
  }, [manpowerRequisitions, requisitionApprovals, currentRole, currentUser]);

  const unreadNotifs = useMemo(
    () => mrfNotifications.filter(n => !(n.readByUserIds || []).includes(readerId)),
    [mrfNotifications, readerId]
  );

  const handleOpenNew = () => {
    loadMrfForm().catch(() => {});
    setEditingReqId(null);
    startScreenTransition(() => setScreen('form'));
  };

  const handleOpenEdit = (reqId: string) => {
    loadMrfForm().catch(() => {});
    setEditingReqId(reqId);
    startScreenTransition(() => setScreen('form'));
  };

  const handleOpenDetail = (reqId: string) => {
    loadMrfDetail().catch(() => {});
    setDetailReqId(reqId);
    startScreenTransition(() => setScreen('detail'));
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between text-xs ${
            notice.isError
              ? 'bg-rose-950/70 border-rose-500/40 text-rose-200'
              : 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.isError ? <AlertCircle className="w-4 h-4 text-rose-400" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
            <span className="font-medium">{notice.msg}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="opacity-75 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sub-Module Navigation Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => startScreenTransition(() => setScreen('list'))}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              screen === 'list' || screen === 'detail'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Requisitions
            <span className="font-mono text-[11px] opacity-80">({manpowerRequisitions.length})</span>
          </button>

          {canCreateDraft && (
            <button
              type="button"
              onMouseEnter={() => { loadMrfForm().catch(() => {}); }}
              onClick={handleOpenNew}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                screen === 'form'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" />
              {editingReqId ? 'Edit Requisition' : 'New MRF'}
            </button>
          )}

          <button
            type="button"
            onMouseEnter={() => { loadMrfInbox().catch(() => {}); }}
            onClick={() => startScreenTransition(() => setScreen('inbox'))}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              screen === 'inbox'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            Approval Inbox
            {myPendingApprovalsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                {myPendingApprovalsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onMouseEnter={() => { loadMrfDashboard().catch(() => {}); }}
            onClick={() => startScreenTransition(() => setScreen('dashboard'))}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              screen === 'dashboard'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            MRF Analytics &amp; SLA
          </button>

          {caps.canConfigureMatrixAndTemplates && (
            <button
              type="button"
              onMouseEnter={() => { loadMrfAdmin().catch(() => {}); }}
              onClick={() => startScreenTransition(() => setScreen('admin'))}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                screen === 'admin'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              Matrix &amp; JD Templates
            </button>
          )}
        </div>

        {/* In-App Notifications Trigger */}
        <div className="relative" ref={notifPanelRef}>
          <button
            type="button"
            onClick={() => setShowNotifPanel(v => !v)}
            className="px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-200 inline-flex items-center gap-1.5"
          >
            <Bell className="w-3.5 h-3.5 text-amber-400" />
            Alerts
            {unreadNotifs.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold">
                {unreadNotifs.length}
              </span>
            )}
          </button>

          {showNotifPanel && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 z-40 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-3 space-y-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-bold text-white">MRF Workflow Notifications</span>
                {unreadNotifs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => markMrfNotificationsRead()}
                    className="text-[11px] text-amber-300 hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto space-y-1.5">
                {mrfNotifications.length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center">No notifications.</div>
                ) : (
                  mrfNotifications.slice(0, 15).map(n => {
                    const isRead = (n.readByUserIds || []).includes(readerId);
                    return (
                      <div
                        key={n.id}
                        onClick={() => {
                          markMrfNotificationsRead([n.id]);
                          handleOpenDetail(n.requisitionId);
                          setShowNotifPanel(false);
                        }}
                        className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                          isRead
                            ? 'bg-slate-950/60 border-slate-800 text-slate-400'
                            : 'bg-amber-950/30 border-amber-500/30 text-slate-200'
                        }`}
                      >
                        <div className="font-bold text-white">{n.title}</div>
                        <div className="text-[11px] mt-0.5">{n.message}</div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Screen Content */}
      {screen === 'list' && (
        <RequisitionListView
          onCreateNew={handleOpenNew}
          onEdit={handleOpenEdit}
          onViewDetail={handleOpenDetail}
          onNotice={triggerNotice}
        />
      )}

      {screen === 'form' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading MRF Form...</div>}>
          <ManpowerRequisitionFormView
            editingReqId={editingReqId}
            onCancel={() => startScreenTransition(() => setScreen('list'))}
            onSavedOrSubmitted={(reqId, msg) => {
              triggerNotice(msg);
              setDetailReqId(reqId);
              startScreenTransition(() => setScreen('detail'));
            }}
          />
        </Suspense>
      )}

      {screen === 'inbox' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading Approval Inbox...</div>}>
          <RequisitionApprovalInboxView
            onViewDetail={handleOpenDetail}
            onNotice={triggerNotice}
          />
        </Suspense>
      )}

      {screen === 'detail' && detailReqId && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading Requisition Details...</div>}>
          <RequisitionDetailView
            requisitionId={detailReqId}
            onBack={() => startScreenTransition(() => setScreen('list'))}
            onEditDraft={handleOpenEdit}
            onNotice={triggerNotice}
          />
        </Suspense>
      )}

      {screen === 'dashboard' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading MRF Analytics...</div>}>
          <RequisitionDashboardView />
        </Suspense>
      )}

      {screen === 'admin' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading MRF Settings...</div>}>
          <RequisitionAdminSettingsView onNotice={triggerNotice} />
        </Suspense>
      )}
    </div>
  );
};
