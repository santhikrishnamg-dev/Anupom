import React, { useState, useEffect } from 'react';
import { 
  X, 
  Mail, 
  Send, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  Calendar, 
  FileText, 
  RefreshCw, 
  SlidersHorizontal,
  History,
  Check,
  Paperclip,
  Users,
  ShieldCheck,
  Eye,
  EyeOff,
  Settings,
  Sparkles,
  Copy,
  ExternalLink,
  HelpCircle,
  Server
} from 'lucide-react';
import { openExternalLinkSafely } from '../utils/printIframe';
import { Employee, CompanyProfile, PayslipEmailLog, MonthlyEmailScheduleSettings, SMTPSettings } from '../types';
import { useHR } from '../context/HRContext';
import { PayslipRecordData, generatePayslipEmailContent, generateIndividualPayslipHTML, generateDirectPayslipPDFBase64, getMonthDays } from '../utils/payslipGenerator';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';
import { readJsonResponseSafe } from '../utils/apiAuthFetch';
import { isValidWebhookUrl, sendEmailViaWebhook } from '../utils/webhookEmailClient';

interface PayslipEmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  records?: PayslipRecordData[];
  allRecords?: PayslipRecordData[];
  selectedRecords?: PayslipRecordData[];
  initialSelectedIds?: string[];
  company: CompanyProfile;
  month: string;
  year: number;
  onEmailSent?: (logs: PayslipEmailLog[]) => void;
  onSuccessNotification?: (msg: string) => void;
}

export const PayslipEmailModal: React.FC<PayslipEmailModalProps> = ({
  isOpen,
  onClose,
  records,
  selectedRecords,
  allRecords,
  initialSelectedIds,
  company,
  month,
  year,
  onEmailSent,
  onSuccessNotification
}) => {
  if (!isOpen) return null;

  // Active Tab inside Email Hub
  const [activeTab, setActiveTab] = useState<'batch_send' | 'schedule_settings' | 'history_logs' | 'smtp_config'>('batch_send');

  // Normalize list of records safely
  const normalizedAllRecords: PayslipRecordData[] = allRecords || records || [];
  const normalizedSelectedRecords: PayslipRecordData[] = selectedRecords || (
    initialSelectedIds && initialSelectedIds.length > 0
      ? normalizedAllRecords.filter(r => initialSelectedIds.includes(r.emp.id))
      : []
  );

  const { 
    smtpSettings: globalSmtpSettings, 
    updateSmtpSettings, 
    emailAuditLogs: globalAuditLogs, 
    addEmailAuditLog,
    clearEmailAuditLogs,
    currentUser
  } = useHR();

  // SMTP Settings synchronized with Central System Settings
  const [smtpSettings, setSmtpSettings] = useState<SMTPSettings>(() => {
    return globalSmtpSettings || {
      host: '',
      port: 587,
      security: 'TLS / STARTTLS',
      senderEmail: '',
      username: '',
      passwordOrApiKey: '',
      senderName: '',
      provider: 'custom',
      useDirectMailClient: false
    };
  });

  const [envSmtpConfigured, setEnvSmtpConfigured] = useState(false);

  useEffect(() => {
    if (globalSmtpSettings) {
      setSmtpSettings(globalSmtpSettings);
    }
  }, [globalSmtpSettings]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/payroll/smtp-status')
      .then(async res => {
        const { data } = await readJsonResponseSafe<any>(res, 'SMTP Status API');
        if (!cancelled && res.ok && data && typeof data.envConfigured === 'boolean') {
          setEnvSmtpConfigured(data.envConfigured);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const [showPassword, setShowPassword] = useState(false);
  const [testRecipient, setTestRecipient] = useState(currentUser?.email || '');
  const [testEmailStatus, setTestEmailStatus] = useState<string | null>(null);
  const [isTestingSMTP, setIsTestingSMTP] = useState(false);

  // Recipient selection mode: 'selected' or 'all'
  const [targetScope, setTargetScope] = useState<'selected' | 'all'>(
    normalizedSelectedRecords.length > 0 ? 'selected' : 'all'
  );

  // List of active records to process
  const baseRecords = (targetScope === 'selected' && normalizedSelectedRecords.length > 0)
    ? normalizedSelectedRecords
    : normalizedAllRecords;

  // Track customized email addresses for employees during session
  const [customEmails, setCustomEmails] = useState<Record<string, string>>({});

  const getEffectiveEmail = (emp: Employee): string => {
    if (customEmails[emp.id]) return customEmails[emp.id];
    if (emp.email && emp.email.includes('@')) return emp.email;
    const cleanName = emp.name.toLowerCase().replace(/[^a-z0-9]/g, '.');
    return `${cleanName}@anupomtrading.local`;
  };

  // Selected checkbox IDs for granular unchecking within the modal
  const [checkedEmpIds, setCheckedEmpIds] = useState<Set<string>>(() => {
    return new Set(baseRecords.map(r => r.emp.id));
  });

  useEffect(() => {
    setCheckedEmpIds(new Set(baseRecords.map(r => r.emp.id)));
  }, [targetScope, normalizedSelectedRecords.length, normalizedAllRecords.length]);

  const toggleEmpCheck = (id: string) => {
    const next = new Set(checkedEmpIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setCheckedEmpIds(next);
  };

  const toggleSelectAll = () => {
    if (checkedEmpIds.size === baseRecords.length) {
      setCheckedEmpIds(new Set());
    } else {
      setCheckedEmpIds(new Set(baseRecords.map(r => r.emp.id)));
    }
  };

  // Email Configuration State
  const compTitle = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const [emailSubject, setEmailSubject] = useState(
    `Your Payslip for ${month}, ${year} - ${compTitle}`
  );
  const [ccPayroll, setCcPayroll] = useState(true);
  const [attachPdfDoc, setAttachPdfDoc] = useState(true);
  const [customNote, setCustomNote] = useState(
    'Please find attached your official monthly salary statement for Qatar WPS compliance.'
  );

  // Sending progress states
  const [isSending, setIsSending] = useState(false);
  const [sendProgress, setSendProgress] = useState<{ current: number; total: number; currentName: string }>({
    current: 0,
    total: 0,
    currentName: ''
  });
  const [sendSuccessMsg, setSendSuccessMsg] = useState<string | null>(null);

  // Schedule Automation Settings (Stored in LocalStorage)
  const [scheduleSettings, setScheduleSettings] = useState<MonthlyEmailScheduleSettings>(() => {
    try {
      const saved = localStorage.getItem('ATC_MONTHLY_PAYSLIP_SCHEDULE');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed.adminEmail || !parsed.adminEmail.includes('@')) {
          parsed.adminEmail = '';
        }
        if (!parsed.ccEmail || !parsed.ccEmail.includes('@')) {
          parsed.ccEmail = '';
        }
        return parsed;
      }
    } catch (e) {
      // ignore
    }
    return {
      autoSendEnabled: true,
      dayOfMonth: 28,
      time: '09:00',
      notifyAdminOnCompletion: true,
      adminEmail: '',
      ccEmail: '',
      attachDocument: true,
      activeStatus: 'Active Schedule'
    };
  });

  // Delivery logs history (synced with cloud-backed globalAuditLogs)
  const [deliveryLogs, setDeliveryLogs] = useState<PayslipEmailLog[]>(() => {
    if (Array.isArray(globalAuditLogs) && globalAuditLogs.length > 0) {
      return globalAuditLogs;
    }
    try {
      const saved = localStorage.getItem('ATC_PAYSLIP_EMAIL_LOGS');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    if (Array.isArray(globalAuditLogs)) {
      setDeliveryLogs(globalAuditLogs);
    }
  }, [globalAuditLogs]);

  useEffect(() => {
    const handleMirrorHydrated = (ev: Event) => {
      const keys: string[] | undefined = (ev as CustomEvent)?.detail?.keys;
      if (!keys || keys.includes('ATC_MONTHLY_PAYSLIP_SCHEDULE')) {
        try {
          const saved = localStorage.getItem('ATC_MONTHLY_PAYSLIP_SCHEDULE');
          if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed && typeof parsed === 'object') setScheduleSettings(parsed);
          }
        } catch (_) {}
      }
    };
    window.addEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
    return () => window.removeEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
  }, []);

  // Save schedule settings
  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('ATC_MONTHLY_PAYSLIP_SCHEDULE', JSON.stringify(scheduleSettings));
    setSendSuccessMsg('Monthly automated email schedule settings updated successfully.');
    setTimeout(() => setSendSuccessMsg(null), 3500);
  };

  // Execute Batch Email Dispatch
  const handleStartBatchEmail = async () => {
    const recipientsToProcess = baseRecords.filter(r => checkedEmpIds.has(r.emp.id));
    if (recipientsToProcess.length === 0) return;

    // Check if user has provided password/credentials
    if (!smtpSettings.passwordOrApiKey && !smtpSettings.useDirectMailClient) {
      setActiveTab('smtp_config');
      setTestEmailStatus('⚠️ Please enter your Microsoft 365 Outlook App Password below before sending live emails, or click "Mail Client" for 1-click desktop sending.');
      return;
    }

    setIsSending(true);
    setSendProgress({ current: 0, total: recipientsToProcess.length, currentName: '' });

    const newLogs: PayslipEmailLog[] = [];
    let failureCount = 0;
    let lastErrorMsg = '';

    for (let i = 0; i < recipientsToProcess.length; i++) {
      const record = recipientsToProcess[i];
      const targetEmail = getEffectiveEmail(record.emp);

      setSendProgress({
        current: i + 1,
        total: recipientsToProcess.length,
        currentName: `${record.emp.name} (${record.emp.empNo})`
      });

      try {
        const { subject: defaultSubj, htmlBody } = generatePayslipEmailContent(record, company, month, year);

        let pdfAttachment: { filename: string; content: string; encoding: string; contentType: string } | undefined = undefined;
        if (attachPdfDoc) {
          try {
            const pdfBase64 = generateDirectPayslipPDFBase64(record, company, month, year);
            if (pdfBase64) {
              const cleanEmpName = record.emp.name.replace(/[^a-zA-Z0-9]/g, '_');
              pdfAttachment = {
                filename: `Payslip_${cleanEmpName}_${record.emp.empNo}_${month}_${year}.pdf`,
                content: pdfBase64,
                encoding: 'base64',
                contentType: 'application/pdf'
              };
            }
          } catch (pdfErr) {
            console.error(`Error generating PDF payslip for ${record.emp.name}:`, pdfErr);
          }
        }

        const paymentDate = record.adj.paymentDate || `${year}-${String(month.toLowerCase().startsWith('aug') ? '08' : '09').padStart(2, '0')}-${getMonthDays(month, year)}`;
        const targetSubject = emailSubject || `Your Payslip for ${month}, ${year} - ${compTitle}`;

        const payload = {
          employeeId: record.emp.id,
          empNo: record.emp.empNo,
          employeeName: record.emp.name,
          employeeEmail: targetEmail,
          senderEmail: smtpSettings.senderEmail || '',
          senderName: smtpSettings.senderName || `${compTitle} - HR & Payroll Department`,
          companyName: compTitle,
          month,
          year,
          netPay: record.netPay,
          paymentDate,
          subject: targetSubject,
          cc: ccPayroll ? (smtpSettings.senderEmail || '') : undefined,
          customNote,
          htmlBody,
          attachment: pdfAttachment,
          smtp: smtpSettings
        };

        let deliveredMessageId = 'OK';
        let deliveredByText = `SMTP (${smtpSettings.senderEmail})`;

        if (smtpSettings.provider === 'webhook') {
          const whResult = await sendEmailViaWebhook({
            webhookUrl: smtpSettings.webhookUrl || '',
            webhookSecret: smtpSettings.webhookSecret || '',
            to: targetEmail,
            cc: ccPayroll ? (smtpSettings.senderEmail || '') : undefined,
            subject: targetSubject,
            htmlBody,
            senderName: smtpSettings.senderName || `${compTitle} - HR & Payroll Department`,
            attachment: pdfAttachment || null
          });
          if (!whResult.success) {
            throw new Error(whResult.error || 'Failed to dispatch payslip via Webhook');
          }
          deliveredMessageId = whResult.messageId || 'WEBHOOK_OK';
          deliveredByText = `Apps Script Webhook (${smtpSettings.senderEmail || ''})`;
        } else {
          const res = await fetch('/api/payroll/send-payslip-email', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });

          const { data, errorMessage } = await readJsonResponseSafe<any>(
            res,
            '/api/payroll/send-payslip-email'
          );

          if (errorMessage) {
            throw new Error(errorMessage);
          }

          if (!res.ok || data?.success === false) {
            throw new Error(data?.error || 'Failed to dispatch email via SMTP server');
          }

          deliveredMessageId = data?.log?.id || `LOG-${Date.now()}-${i}`;
          deliveredByText = data?.log?.deliveredBy || `SMTP (${smtpSettings.senderEmail})`;
        }

        const logEntry: PayslipEmailLog = {
          id: deliveredMessageId.startsWith('LOG-') ? deliveredMessageId : `LOG-${Date.now()}-${i}`,
          employeeId: record.emp.id,
          employeeName: record.emp.name,
          employeeEmail: targetEmail,
          empNo: record.emp.empNo,
          month,
          year,
          netPay: record.netPay,
          paymentDate,
          subject: targetSubject,
          status: 'Delivered',
          sentAt: new Date().toLocaleString(),
          wpsReference: `QCB-WPS-${year}-${record.emp.empNo}`,
          deliveredBy: deliveredByText
        };
        newLogs.push(logEntry);
      } catch (e: any) {
        failureCount++;
        lastErrorMsg = e.message || 'SMTP Authentication Failed';
        const paymentDate = record.adj.paymentDate || `${year}-${String(month.toLowerCase().startsWith('aug') ? '08' : '09').padStart(2, '0')}-${getMonthDays(month, year)}`;
        const targetSubject = emailSubject || `Your Payslip for ${month}, ${year} - ${compTitle}`;
        newLogs.push({
          id: `LOG-${Date.now()}-${i}`,
          employeeId: record.emp.id,
          employeeName: record.emp.name,
          employeeEmail: targetEmail,
          empNo: record.emp.empNo,
          month,
          year,
          netPay: record.netPay,
          paymentDate,
          subject: targetSubject,
          status: 'Failed',
          sentAt: new Date().toLocaleString(),
          errorMessage: e.message || 'Delivery Failed'
        });
      }

      await new Promise(res => setTimeout(res, 180));
    }

    const updatedLogs = [...newLogs, ...deliveryLogs];
    setDeliveryLogs(updatedLogs);
    addEmailAuditLog(newLogs);

    if (onEmailSent) {
      onEmailSent(newLogs);
    }

    setIsSending(false);

    if (failureCount === 0) {
      const successText = `✓ Successfully delivered ${recipientsToProcess.length} payslips for ${month} ${year} via Office 365 SMTP!`;
      setSendSuccessMsg(successText);
      if (onSuccessNotification) onSuccessNotification(successText);
    } else if (failureCount < recipientsToProcess.length) {
      const partialText = `⚠️ Dispatched with partial failures: ${recipientsToProcess.length - failureCount} sent, ${failureCount} failed. Check Email Audit Log.`;
      setSendSuccessMsg(partialText);
      if (onSuccessNotification) onSuccessNotification(partialText);
    } else {
      const errText = `❌ Failed to send emails: ${lastErrorMsg}`;
      setSendSuccessMsg(errText);
      if (onSuccessNotification) onSuccessNotification(errText);
    }
  };

  // Preview Email for the first selected recipient
  const previewRecipient = baseRecords.find(r => checkedEmpIds.has(r.emp.id)) || baseRecords[0];
  const previewContent = previewRecipient 
    ? generatePayslipEmailContent(previewRecipient, company, month, year)
    : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full p-6 space-y-5 shadow-2xl relative my-8 text-slate-100">
        
        {/* Modal Header */}
        <div className="flex items-start justify-between border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center space-x-2 text-indigo-400 text-xs font-bold uppercase tracking-wider mb-1">
              <Mail className="w-4 h-4" />
              <span>Monthly Payslip Email Dispatch & Automated Notification Hub</span>
            </div>
            <h2 className="text-lg font-bold text-white flex items-center space-x-2">
              <span>Send Payslips to Employee Email IDs</span>
              <span className="text-xs bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 px-2.5 py-0.5 rounded-full font-mono font-bold">
                {month} {year}
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Deliver official itemized payslips directly to employee inboxes with Qatar WPS details, salary breakdown, and PDF attachments.
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center space-x-2 border-b border-slate-800 pb-2 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('batch_send')}
            className={`px-4 py-2 rounded-xl font-bold transition flex items-center space-x-2 ${
              activeTab === 'batch_send'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200 bg-slate-950'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Instant Dispatch ({checkedEmpIds.size} Selected)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('schedule_settings')}
            className={`px-4 py-2 rounded-xl font-bold transition flex items-center space-x-2 ${
              activeTab === 'schedule_settings'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-400 hover:text-slate-200 bg-slate-950'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Monthly Auto-Schedule</span>
            {scheduleSettings.autoSendEnabled && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history_logs')}
            className={`px-4 py-2 rounded-xl font-bold transition flex items-center space-x-2 ${
              activeTab === 'history_logs'
                ? 'bg-purple-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200 bg-slate-950'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Delivery Logs ({deliveryLogs.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('smtp_config')}
            className={`px-4 py-2 rounded-xl font-bold transition flex items-center space-x-2 ${
              activeTab === 'smtp_config'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200 bg-slate-950'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>Email & SMTP Setup</span>
          </button>
        </div>

        {/* Notification Toast */}
        {sendSuccessMsg && (
          <div className="bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 px-4 py-3 rounded-xl shadow flex items-center justify-between animate-fade-in text-xs">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="font-bold">{sendSuccessMsg}</span>
            </div>
            <button onClick={() => setSendSuccessMsg(null)} className="text-slate-400 hover:text-white">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* TAB 1: BATCH SENDING HUB */}
        {activeTab === 'batch_send' && (
          <div className="space-y-4">
            
            {/* Sending Progress Bar overlay if actively sending */}
            {isSending && (
              <div className="bg-indigo-950/80 border border-indigo-500/40 p-4 rounded-xl space-y-2.5 animate-pulse">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-indigo-300 font-bold flex items-center space-x-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
                    <span>Sending Payslips... {sendProgress.currentName}</span>
                  </span>
                  <span className="font-mono font-bold text-white">
                    {sendProgress.current} / {sendProgress.total} ({Math.round((sendProgress.current / sendProgress.total) * 100)}%)
                  </span>
                </div>
                <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                  <div 
                    className="bg-indigo-500 h-2 transition-all duration-300"
                    style={{ width: `${(sendProgress.current / sendProgress.total) * 100}%` }}
                  ></div>
                </div>
              </div>
            )}

            {/* Scope Switcher & Options */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <label className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider block">Target Recipients</label>
                <div className="flex items-center space-x-1 bg-slate-900 p-1 rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setTargetScope('selected');
                      setCheckedEmpIds(new Set(selectedRecords.length > 0 ? selectedRecords.map(r => r.emp.id) : allRecords.map(r => r.emp.id)));
                    }}
                    className={`flex-1 py-1 text-xs rounded-md font-bold transition ${
                      targetScope === 'selected'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Selected ({selectedRecords.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTargetScope('all');
                      setCheckedEmpIds(new Set(allRecords.map(r => r.emp.id)));
                    }}
                    className={`flex-1 py-1 text-xs rounded-md font-bold transition ${
                      targetScope === 'all'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All Workforce ({allRecords.length})
                  </button>
                </div>
              </div>

              <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <label className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider block">Email Subject</label>
                <input
                  type="text"
                  value={emailSubject}
                  onChange={e => setEmailSubject(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-medium focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <label className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wider block">Dispatch Options</label>
                <div className="space-y-1 text-xs">
                  <label className="flex items-center space-x-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={attachPdfDoc}
                      onChange={e => setAttachPdfDoc(e.target.checked)}
                      className="rounded border-slate-700 text-indigo-600 focus:ring-0"
                    />
                    <span>Attach Official Payslip PDF Document (.pdf)</span>
                  </label>
                  <label className="flex items-center space-x-2 text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ccPayroll}
                      onChange={e => setCcPayroll(e.target.checked)}
                      className="rounded border-slate-700 text-indigo-600 focus:ring-0"
                    />
                    <span>CC HR &amp; Payroll ({smtpSettings.senderEmail || ''})</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Recipient Employee Table with Inline Email Editing */}
            <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    checked={checkedEmpIds.size === baseRecords.length && baseRecords.length > 0}
                    onChange={toggleSelectAll}
                    className="rounded border-slate-700 text-indigo-600 focus:ring-0"
                  />
                  <span className="font-bold text-slate-200">
                    Recipient Workforce List ({checkedEmpIds.size} of {baseRecords.length} Selected)
                  </span>
                </div>

                <span className="text-[11px] text-slate-400">
                  Total Disbursal: <strong className="text-emerald-400 font-mono">QAR {baseRecords.filter(r => checkedEmpIds.has(r.emp.id)).reduce((sum, r) => sum + r.netPay, 0).toFixed(2)}</strong>
                </span>
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/60 text-xs">
                {baseRecords.map(({ emp, netPay }) => {
                  const isChecked = checkedEmpIds.has(emp.id);
                  const effectiveEmail = getEffectiveEmail(emp);

                  return (
                    <div key={emp.id} className={`p-2.5 px-4 flex items-center justify-between hover:bg-slate-900/40 transition ${isChecked ? '' : 'opacity-50'}`}>
                      <div className="flex items-center space-x-3 flex-1 min-w-0 mr-4">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleEmpCheck(emp.id)}
                          className="rounded border-slate-700 text-indigo-600 focus:ring-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-slate-100 truncate">{emp.name}</span>
                            <span className="text-[10px] text-amber-400 font-mono font-semibold">[{emp.empNo}]</span>
                            <span className="text-[10px] text-slate-400">{emp.project}</span>
                          </div>
                          <div className="flex items-center space-x-1 mt-0.5">
                            <span className="text-[10px] text-slate-500">Email:</span>
                            <input
                              type="email"
                              value={effectiveEmail}
                              onChange={e => setCustomEmails({ ...customEmails, [emp.id]: e.target.value })}
                              placeholder="employee@company.com"
                              className="bg-slate-900 border border-slate-800 rounded px-1.5 py-0.5 text-[11px] text-indigo-300 font-mono w-56 focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0">
                        {/* 1-Click Outlook Web Composer */}
                        <button
                          type="button"
                          onClick={() => {
                            const hrEmail = smtpSettings.senderEmail || company?.email || 'hr@company.com';
                            const subj = `${emailSubject} - ${emp.name} (${month} ${year})`;
                            const bodyText = `Dear ${emp.name},\n\nPlease find your official Monthly Salary Statement details for ${month} ${year} from ${company.name}.\n\nEmployee ID: ${emp.empNo}\nNet Disbursed Salary: QAR ${netPay.toFixed(2)}\nQatar WPS Ref: QCB-WPS-${year}-${emp.empNo}\n\nFor any inquiries, contact the HR Department at ${hrEmail}.`;
                            const outlookWebUrl = `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(effectiveEmail)}&cc=${encodeURIComponent(hrEmail)}&subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(bodyText)}`;
                            openExternalLinkSafely(outlookWebUrl, true);
                          }}
                          className="bg-blue-950/60 hover:bg-blue-900/80 text-blue-300 border border-blue-500/40 px-2 py-1 rounded text-[11px] font-semibold flex items-center space-x-1 transition"
                          title="Open directly in Microsoft 365 Outlook Web with pre-filled payslip details"
                        >
                          <Mail className="w-3 h-3 text-blue-400" />
                          <span className="hidden sm:inline">Outlook Web</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const hrEmail = smtpSettings.senderEmail || company?.email || 'hr@company.com';
                            const subj = `${emailSubject} - ${emp.name} (${month} ${year})`;
                            const bodyText = `Dear ${emp.name},\n\nPlease find your official Monthly Salary Statement details for ${month} ${year}.\n\nBasic Wage: QAR ${netPay.toFixed(2)}\nQatar WPS Ref: QCB-WPS-${year}-${emp.empNo}\nCompany: ${company.name}\n\nFor questions, contact the HR Department at ${hrEmail}.`;
                            openExternalLinkSafely(`mailto:${effectiveEmail}?cc=${encodeURIComponent(hrEmail)}&subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(bodyText)}`, false);
                          }}
                          className="bg-slate-900 hover:bg-slate-800 text-indigo-300 border border-slate-700/80 px-2 py-1 rounded text-[11px] font-semibold flex items-center space-x-1"
                          title={`Open ${emp.name}'s payslip in your default email client (Outlook, Gmail, Apple Mail) with CC to ${smtpSettings.senderEmail || company?.email || 'HR'}`}
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span className="hidden sm:inline">Desktop Mail</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const hrEmail = smtpSettings.senderEmail || company?.email || 'hr@company.com';
                            const subj = `${emailSubject} - ${emp.name} (${month} ${year})`;
                            const bodyText = `To: ${effectiveEmail}\nCC: ${hrEmail}\nSubject: ${subj}\n\nDear ${emp.name},\n\nYour Monthly Salary Statement for ${month} ${year} has been disbursed via Qatar WPS.\n\nNet Disbursed Salary: QAR ${netPay.toFixed(2)}\nWPS Reference: QCB-WPS-${year}-${emp.empNo}\nCompany: ${company.name}\nHR Inquiries: ${hrEmail}`;
                            navigator.clipboard.writeText(bodyText);
                            setSendSuccessMsg(`Copied email text for ${emp.name} to clipboard!`);
                            setTimeout(() => setSendSuccessMsg(null), 3000);
                          }}
                          className="bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700/80 px-2 py-1 rounded text-[11px] font-semibold flex items-center space-x-1"
                          title="Copy Email Text to Clipboard"
                        >
                          <Copy className="w-3 h-3" />
                        </button>

                        <div className="text-right pl-2">
                          <span className="text-[10px] text-slate-400 block font-sans">Net Disbursal</span>
                          <span className="font-bold text-emerald-400 font-mono">QAR {netPay.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Email Preview Drawer Accordion */}
            {previewRecipient && (
              <details className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs">
                <summary className="font-bold text-slate-300 cursor-pointer flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Eye className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Preview Email Format for {previewRecipient.emp.name}</span>
                  </div>
                  <span className="text-[10px] text-slate-500">Click to expand preview</span>
                </summary>

                <div className="mt-3 bg-white text-slate-900 p-4 rounded-lg border border-slate-300 text-xs space-y-2">
                  <div className="border-b border-slate-200 pb-2">
                    <div className="text-[11px] text-slate-500 font-semibold">To: <span className="text-slate-900 font-mono">{getEffectiveEmail(previewRecipient.emp)}</span></div>
                    <div className="text-[11px] text-slate-500 font-semibold">Subject: <span className="text-slate-900 font-bold">{emailSubject} - {previewRecipient.emp.name}</span></div>
                    {attachPdfDoc && (
                      <div className="text-[10.5px] text-indigo-600 font-semibold flex items-center space-x-1 mt-1">
                        <Paperclip className="w-3 h-3 text-red-500" />
                        <span>Attachment: Payslip_{previewRecipient.emp.name.replace(/[^a-zA-Z0-9]/g, '_')}_{previewRecipient.emp.empNo}_{month}_{year}.pdf (Official PDF)</span>
                      </div>
                    )}
                  </div>
                  <p className="text-slate-700">Dear <strong>{previewRecipient.emp.name}</strong>,</p>
                  <p className="text-slate-600">
                    Your monthly salary statement for <strong>{month} {year}</strong> has been disbursed via Qatar WPS to {previewRecipient.emp.bankName || 'QNB'}.
                  </p>
                  <div className="bg-emerald-50 border border-emerald-300 p-2.5 rounded text-center">
                    <span className="text-[10px] text-emerald-800 font-bold uppercase block">Net Transferred Salary</span>
                    <span className="text-base font-black text-emerald-700 font-mono">QAR {previewRecipient.netPay.toFixed(2)}</span>
                  </div>
                </div>
              </details>
            )}

            {/* Action Bar */}
            <div className="pt-2 flex items-center justify-between border-t border-slate-800">
              <span className="text-xs text-slate-400">
                Ready to dispatch to <strong className="text-white">{checkedEmpIds.size} employees</strong>
              </span>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSending || checkedEmpIds.size === 0}
                  onClick={handleStartBatchEmail}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl font-bold text-xs transition shadow flex items-center space-x-2"
                >
                  {isSending ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Sending Payslips...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Send Payslips to {checkedEmpIds.size} Employees</span>
                    </>
                  )}
                </button>
              </div>
            </div>

          </div>
        )}

        {/* TAB 2: RECURRING MONTHLY AUTOMATION SETTINGS */}
        {activeTab === 'schedule_settings' && (
          <form onSubmit={handleSaveSchedule} className="space-y-4">
            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-4 text-xs">
              
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="font-bold text-white text-sm flex items-center space-x-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    <span>Monthly Automatic Payslip Email Automation</span>
                  </h3>
                  <p className="text-slate-400 text-xs mt-0.5">
                    Automatically generate and email individual payslip PDFs to all active employees every month.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scheduleSettings.autoSendEnabled}
                    onChange={e => setScheduleSettings({ ...scheduleSettings, autoSendEnabled: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Monthly Schedule Day</label>
                  <select
                    value={scheduleSettings.dayOfMonth ?? 1}
                    onChange={e => setScheduleSettings({ ...scheduleSettings, dayOfMonth: parseInt(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none focus:border-indigo-500"
                  >
                    <option value={25}>25th of every month (Pre-disbursal)</option>
                    <option value={27}>27th of every month (WPS Processing)</option>
                    <option value={28}>28th of every month (Standard Qatar Payroll)</option>
                    <option value={30}>30th of every month (Month End)</option>
                    <option value={1}>1st of following month</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Dispatch Time (AST Qatar)</label>
                  <input
                    type="time"
                    value={scheduleSettings.time || ''}
                    onChange={e => setScheduleSettings({ ...scheduleSettings, time: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Admin Notification Email</label>
                  <input
                    type="email"
                    value={scheduleSettings.adminEmail || ''}
                    onChange={e => setScheduleSettings({ ...scheduleSettings, adminEmail: e.target.value })}
                    placeholder="payroll@company.com"
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">CC / Archive Email</label>
                  <input
                    type="email"
                    value={scheduleSettings.ccEmail || ''}
                    onChange={e => setScheduleSettings({ ...scheduleSettings, ccEmail: e.target.value })}
                    placeholder=""
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Status banner */}
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2">
                  <Clock className="w-4 h-4 text-amber-400" />
                  <span className="text-slate-300">
                    Next Auto-Run Scheduled: <strong className="text-white">{scheduleSettings.dayOfMonth}th of {month} {year} at {scheduleSettings.time} AST</strong>
                  </span>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${scheduleSettings.autoSendEnabled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'}`}>
                  {scheduleSettings.autoSendEnabled ? 'Active Auto-Pilot' : 'Paused'}
                </span>
              </div>
            </div>

            <div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setActiveTab('batch_send')}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
              >
                Back to Sender
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold text-xs shadow flex items-center space-x-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Save Schedule Settings</span>
              </button>
            </div>
          </form>
        )}

        {/* TAB 3: DELIVERY HISTORY & AUDIT LOGS */}
        {activeTab === 'history_logs' && (
          <div className="space-y-3">
            <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-200">Dispatched Payslip Email Logs</span>
                <button
                  onClick={() => {
                    setDeliveryLogs([]);
                    clearEmailAuditLogs();
                    localStorage.removeItem('ATC_PAYSLIP_EMAIL_LOGS');
                  }}
                  className="text-[11px] text-slate-400 hover:text-red-400 font-semibold"
                >
                  Clear Logs
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-800 text-xs">
                {(globalAuditLogs.length > 0 ? globalAuditLogs : deliveryLogs).length === 0 ? (
                  <div className="p-8 text-center text-slate-500">
                    No email dispatches recorded yet for this session.
                  </div>
                ) : (
                  (globalAuditLogs.length > 0 ? globalAuditLogs : deliveryLogs).map(log => (
                    <div key={log.id} className="p-3 px-4 flex items-center justify-between hover:bg-slate-900/50 transition font-mono">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-slate-100 font-sans">{log.employeeName}</span>
                          <span className="text-amber-400 font-semibold">[{log.empNo}]</span>
                          <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold border ${
                            log.status === 'Delivered'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                              : log.status === 'Failed'
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                              : 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                          }`}>
                            {log.status}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Sent to: <span className="text-indigo-300">{log.employeeEmail}</span> • Period: {log.month} {log.year} • {log.sentAt}
                        </div>
                        {log.errorMessage && (
                          <div className="text-[10px] text-rose-400 mt-0.5 font-sans">
                            Error: {log.errorMessage}
                          </div>
                        )}
                      </div>

                      <div className="text-right">
                        <span className="font-bold text-emerald-400">QAR {Number(log.netPay || 0).toFixed(2)}</span>
                        <div className="text-[9px] text-slate-500">{log.wpsReference || log.deliveredBy}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setActiveTab('batch_send')}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
              >
                Return to Email Dispatch
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: EMAIL & SMTP CONFIGURATION */}
        {activeTab === 'smtp_config' && (
          <div className="space-y-4 text-xs">
            
            {/* Guide Banner */}
            <div className="bg-emerald-950/20 border border-emerald-500/40 p-4 rounded-xl space-y-2">
              <div className="flex items-center space-x-2 text-emerald-400 font-bold text-sm">
                <Server className="w-4 h-4" />
                <span>How to Configure Email Payslips (3 Flexible Options)</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                You can dispatch payslips via three different methods depending on your company email infrastructure:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-[11px]">
                <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                  <span className="font-bold text-amber-400 block mb-1">Option 1: One-Click Mail Client</span>
                  <span className="text-slate-400">Click <strong>"Mail Client"</strong> next to any employee to instantly open your Outlook, Gmail, or Apple Mail with all details filled. No setup required!</span>
                </div>
                <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                  <span className="font-bold text-indigo-400 block mb-1">Option 2: Company SMTP Relay</span>
                  <span className="text-slate-400">Enter your Google Workspace or Microsoft 365 SMTP credentials below for automated background batch sending.</span>
                </div>
                <div className="bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                  <span className="font-bold text-emerald-400 block mb-1">Option 3: Copy Email Body</span>
                  <span className="text-slate-400">Click the copy icon to get formatted text and paste it into WhatsApp, email drafts, or Telegram.</span>
                </div>
              </div>
            </div>

            {/* SMTP Settings Form */}
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                updateSmtpSettings(smtpSettings);
                setSendSuccessMsg('✓ Office 365 SMTP and Email Sender settings saved successfully!');
                setTimeout(() => setSendSuccessMsg(null), 3500);
              }} 
              className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="font-bold text-white text-sm flex items-center space-x-2">
                  <Settings className="w-4 h-4 text-emerald-400" />
                  <span>Outgoing Mail Server (SMTP) Settings</span>
                </h3>
                
                {/* Presets */}
                <div className="flex items-center space-x-2 flex-wrap gap-1">
                  <span className="text-[11px] text-slate-400 font-medium">Quick Preset:</span>
                  <button
                    type="button"
                    onClick={() => {
                      const autoConfig: SMTPSettings = {
                        provider: 'gmail',
                        host: 'smtp.gmail.com',
                        port: 587,
                        security: 'TLS / STARTTLS',
                        secure: false,
                        senderName: `${compTitle} - HR & Payroll Department`,
                        senderEmail: '',
                        username: '',
                        passwordOrApiKey: smtpSettings.passwordOrApiKey || '',
                        useDirectMailClient: false
                      };
                      setSmtpSettings(autoConfig);
                      updateSmtpSettings(autoConfig);
                      setSendSuccessMsg('Applied Gmail SMTP preset (smtp.gmail.com:587). Enter your Gmail address and App Password.');
                      setTimeout(() => setSendSuccessMsg(null), 3500);
                    }}
                    className="px-2.5 py-1 rounded-lg text-[10px] font-bold border transition bg-emerald-500/20 text-emerald-300 border-emerald-500/50 hover:bg-emerald-500/30 flex items-center space-x-1 cursor-pointer"
                  >
                    <span>Apply Gmail SMTP Preset</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSmtpSettings({
                      ...smtpSettings,
                      provider: 'office365',
                      host: 'smtp.office365.com',
                      port: 587,
                      secure: false,
                      senderEmail: smtpSettings.senderEmail || '',
                      username: smtpSettings.username || '',
                      senderName: smtpSettings.senderName || `${compTitle} - HR & Payroll Department`
                    })}
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition ${
                      smtpSettings.provider === 'office365' 
                        ? 'bg-blue-500/20 text-blue-300 border-blue-500/50' 
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Microsoft 365 Outlook
                  </button>

                  <button
                    type="button"
                    onClick={() => setSmtpSettings({
                      ...smtpSettings,
                      provider: 'gmail',
                      host: 'smtp.gmail.com',
                      port: 587,
                      secure: false,
                      senderEmail: '',
                      username: '',
                      senderName: smtpSettings.senderName || `${compTitle} - HR & Payroll Department`
                    })}
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition ${
                      smtpSettings.provider === 'gmail' 
                        ? 'bg-red-500/20 text-red-300 border-red-500/50' 
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Gmail / Google Workspace
                  </button>

                  <button
                    type="button"
                    onClick={() => setSmtpSettings({
                      ...smtpSettings,
                      provider: 'custom',
                      host: 'smtp-relay.brevo.com',
                      port: 587,
                      secure: false,
                      senderEmail: smtpSettings.senderEmail || '',
                      username: smtpSettings.username || '',
                      senderName: smtpSettings.senderName || `${compTitle} - HR & Payroll Department`
                    })}
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition ${
                      smtpSettings.host.includes('brevo') 
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50' 
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Brevo (Free 300/day Relay)
                  </button>

                  <button
                    type="button"
                    onClick={() => setSmtpSettings({
                      ...smtpSettings,
                      provider: 'webhook',
                      senderEmail: smtpSettings.senderEmail || '',
                      username: smtpSettings.username || '',
                      senderName: `${compTitle} - HR & Payroll Department`
                    })}
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition ${
                      smtpSettings.provider === 'webhook'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Webhook (Apps Script)
                  </button>

                  <button
                    type="button"
                    onClick={() => setSmtpSettings({
                      ...smtpSettings,
                      provider: 'custom',
                      host: '',
                      port: 587,
                      secure: false,
                      senderEmail: '',
                      username: '',
                      senderName: `${compTitle} - HR & Payroll Department`
                    })}
                    className={`px-2.5 py-1 rounded text-[10px] font-bold border transition ${
                      smtpSettings.provider === 'custom' && !smtpSettings.host.includes('brevo')
                        ? 'bg-purple-500/20 text-purple-300 border-purple-500/50' 
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Corporate SMTP
                  </button>
                </div>
              </div>

              {smtpSettings.provider === 'webhook' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30">
                  <div className="sm:col-span-2">
                    <label className="block text-emerald-200 font-semibold mb-1">Google Apps Script Webhook URL</label>
                    <input
                      type="url"
                      value={smtpSettings.webhookUrl || ''}
                      onChange={e => setSmtpSettings({ ...smtpSettings, webhookUrl: e.target.value })}
                      placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-emerald-200 font-semibold mb-1">Webhook Secret Token</label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={smtpSettings.webhookSecret || ''}
                      onChange={e => setSmtpSettings({ ...smtpSettings, webhookSecret: e.target.value })}
                      placeholder="Matches WEBHOOK_SECRET"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-emerald-200 font-semibold mb-1">Sender Email (Optional)</label>
                    <input
                      type="email"
                      value={smtpSettings.senderEmail || ''}
                      onChange={e => setSmtpSettings({ ...smtpSettings, senderEmail: e.target.value })}
                      placeholder=""
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                    <span>SMTP Host</span>
                    <span className="text-[10px] text-slate-500 font-mono">Default: smtp.gmail.com</span>
                  </label>
                  <input
                    type="text"
                    value={smtpSettings.host || ''}
                    onChange={e => setSmtpSettings({ ...smtpSettings, host: e.target.value })}
                    placeholder="smtp.gmail.com"
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                    <span>SMTP Port</span>
                    <span className="text-[10px] text-slate-500 font-mono">Default: 587</span>
                  </label>
                  <input
                    type="number"
                    value={smtpSettings.port ?? 587}
                    onChange={e => setSmtpSettings({ ...smtpSettings, port: parseInt(e.target.value) || 587 })}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Security / Encryption</label>
                  <select
                    value={smtpSettings.security || (smtpSettings.port === 465 || smtpSettings.secure ? 'SSL' : 'TLS / STARTTLS')}
                    onChange={e => setSmtpSettings({ ...smtpSettings, security: e.target.value as any })}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-emerald-500"
                  >
                    <option value="TLS / STARTTLS">TLS / STARTTLS (Gmail / Port 587 Default)</option>
                    <option value="SSL">SSL (Implicit TLS / Port 465)</option>
                    <option value="None">None (Plaintext)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Sender Email Address</label>
                  <input
                    type="email"
                    value={smtpSettings.senderEmail || ''}
                    onChange={e => setSmtpSettings({ ...smtpSettings, senderEmail: e.target.value })}
                    placeholder=""
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Username / Account Email</label>
                  <input
                    type="text"
                    value={smtpSettings.username || ''}
                    onChange={e => setSmtpSettings({ ...smtpSettings, username: e.target.value })}
                    placeholder=""
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                    <span>Password / App Password</span>
                    <span className="text-[10px] text-amber-400 font-medium">Masked Input</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={smtpSettings.passwordOrApiKey || ''}
                      onChange={e => setSmtpSettings({ ...smtpSettings, passwordOrApiKey: e.target.value })}
                      placeholder="••••••••••••"
                      className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-3 pr-10 py-2 text-slate-100 font-mono focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-slate-300 font-semibold mb-1">Sender Display Name</label>
                  <input
                    type="text"
                    value={smtpSettings.senderName || ''}
                    onChange={e => setSmtpSettings({ ...smtpSettings, senderName: e.target.value })}
                    placeholder={`${compTitle} - HR & Payroll Department`}
                    className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Microsoft 365 & Alternative SMTP Resolution Guide */}
              <div className="bg-slate-900/80 p-3.5 rounded-xl border border-slate-800 space-y-3 text-xs text-slate-300">
                <div className="font-bold text-amber-300 flex items-center justify-between">
                  <div className="flex items-center space-x-1.5">
                    <HelpCircle className="w-4 h-4 text-amber-400" />
                    <span>Microsoft 365 Connection & Security Defaults Guide:</span>
                  </div>
                  <span className="text-[10px] bg-amber-500/10 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-mono">
                    Fix for Error 535 / 5.7.139
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                  {/* Card 1: 1-Click Outlook Web (Zero setup) */}
                  <div className="bg-slate-950 p-2.5 rounded-lg border border-blue-500/30 space-y-1.5 flex flex-col justify-between">
                    <div>
                      <div className="font-bold text-blue-300 flex items-center space-x-1">
                        <Mail className="w-3.5 h-3.5 text-blue-400" />
                        <span>Method 1: Outlook Web (Instant)</span>
                      </div>
                      <p className="text-slate-400 mt-1">
                        Bypasses all tenant security blocks. Click <strong>"Outlook Web"</strong> next to any employee in the dispatch list to send directly from your browser Outlook session.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('batch_send')}
                      className="text-left text-[10px] font-bold text-blue-400 hover:text-blue-300 flex items-center space-x-1 mt-1"
                    >
                      <span>Go to Dispatch List →</span>
                    </button>
                  </div>

                  {/* Card 2: Brevo / Gmail (Automated Relay) */}
                  <div className="bg-slate-950 p-2.5 rounded-lg border border-emerald-500/30 space-y-1.5 flex flex-col justify-between">
                    <div>
                      <div className="font-bold text-emerald-300 flex items-center space-x-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Method 2: Brevo Relay (Free)</span>
                      </div>
                      <p className="text-slate-400 mt-1">
                        Brevo provides 300 free emails/day. Use server <code className="text-emerald-300 font-mono">smtp-relay.brevo.com</code> on port 587. Never gets blocked by corporate policies.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSmtpSettings({
                        ...smtpSettings,
                        provider: 'custom',
                        host: 'smtp-relay.brevo.com',
                        port: 587,
                        secure: false,
                        senderEmail: smtpSettings.senderEmail || '',
                        username: '',
                        passwordOrApiKey: '',
                        senderName: `${compTitle} - HR & Payroll Department`
                      })}
                      className="text-left text-[10px] font-bold text-emerald-400 hover:text-emerald-300 flex items-center space-x-1 mt-1"
                    >
                      <span>⚡ Switch to Brevo Preset</span>
                    </button>
                  </div>

                  {/* Card 3: Microsoft 365 Admin Fix */}
                  <div className="bg-slate-950 p-2.5 rounded-lg border border-purple-500/30 space-y-1.5">
                    <div className="font-bold text-purple-300 flex items-center space-x-1">
                      <Server className="w-3.5 h-3.5 text-purple-400" />
                      <span>Method 3: M365 Admin Fix</span>
                    </div>
                    <p className="text-slate-400 mt-1">
                      If you manage your tenant, enable Authenticated SMTP via PowerShell:
                    </p>
                    <code className="text-[9.5px] bg-slate-900 text-purple-300 p-1 rounded block font-mono break-all select-all">
                      Set-CASMailbox -Identity {smtpSettings.senderEmail || 'user@domain.com'} -SmtpClientAuthenticationDisabled $false
                    </code>
                  </div>
                </div>
              </div>

              {testEmailStatus && (
                <div className={`p-3.5 rounded-xl text-xs flex items-start justify-between ${
                  testEmailStatus.startsWith('✓') 
                    ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300' 
                    : testEmailStatus.startsWith('⚠️')
                    ? 'bg-amber-500/15 border border-amber-500/40 text-amber-300'
                    : 'bg-red-500/15 border border-red-500/40 text-red-300'
                }`}>
                  <div className="space-y-1.5">
                    <span className="leading-relaxed whitespace-pre-line font-medium">{testEmailStatus}</span>
                    {testEmailStatus.includes('5.7.139') || testEmailStatus.includes('security defaults') ? (
                      <div className="pt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('batch_send')}
                          className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded text-[11px] font-bold shadow flex items-center space-x-1"
                        >
                          <Mail className="w-3 h-3" />
                          <span>Use 1-Click Outlook Web Composer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSmtpSettings({
                            ...smtpSettings,
                            provider: 'custom',
                            host: 'smtp-relay.brevo.com',
                            port: 587,
                            secure: false,
                            senderEmail: smtpSettings.senderEmail || '',
                            username: '',
                            passwordOrApiKey: '',
                            senderName: `${compTitle} - HR & Payroll Department`
                          })}
                          className="px-3 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-[11px] font-bold shadow flex items-center space-x-1"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Switch to Free Brevo SMTP Relay</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                  <button type="button" onClick={() => setTestEmailStatus(null)} className="ml-2 mt-0.5 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={isTestingSMTP}
                  onClick={async () => {
                    if (smtpSettings.provider === 'webhook') {
                      if (!isValidWebhookUrl(smtpSettings.webhookUrl)) {
                        setTestEmailStatus('❌ Please enter your deployed https://script.google.com/macros/s/.../exec Webhook URL above before testing.');
                        return;
                      }
                      setIsTestingSMTP(true);
                      setTestEmailStatus(null);
                      try {
                        const target = testRecipient || smtpSettings.senderEmail || '';
                        const result = await sendEmailViaWebhook({
                          webhookUrl: smtpSettings.webhookUrl || '',
                          webhookSecret: smtpSettings.webhookSecret || '',
                          to: target,
                          subject: `[VERIFIED] Gmail Webhook Test - ${compTitle}`,
                          senderName: smtpSettings.senderName || `${compTitle} - HR & Payroll Department`,
                          isTest: true,
                          htmlBody: `<p>Your Google Apps Script webhook is connected to <strong>${compTitle}</strong> payslip delivery.</p>`
                        });
                        setTestEmailStatus(result.success ? `✓ ${result.message}` : `❌ Webhook Test Failed: ${result.error}`);
                      } finally {
                        setIsTestingSMTP(false);
                      }
                      return;
                    }
                    if (!smtpSettings.passwordOrApiKey && !envSmtpConfigured) {
                      setTestEmailStatus('❌ Please enter the 16-character Gmail App Password for  above (or switch to Webhook mode) before testing.');
                      return;
                    }
                    setIsTestingSMTP(true);
                    setTestEmailStatus(null);
                    try {
                      const res = await fetch('/api/payroll/test-smtp', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          smtp: smtpSettings,
                          recipientEmail: testRecipient || smtpSettings.senderEmail || ''
                        })
                      });
                      const { data, errorMessage } = await readJsonResponseSafe<any>(
                        res,
                        '/api/payroll/test-smtp'
                      );
                      if (errorMessage) {
                        setTestEmailStatus(`❌ ${errorMessage}`);
                      } else if (!res.ok || data?.success === false) {
                        setTestEmailStatus(`❌ Test Failed: ${data?.error || 'Unable to connect to SMTP server'}`);
                      } else {
                        setTestEmailStatus(`✓ ${data?.message || 'SMTP Connection Verified!'}`);
                      }
                    } catch (err: any) {
                      setTestEmailStatus(`❌ Connection error: ${err.message || 'Failed to reach server'}`);
                    } finally {
                      setIsTestingSMTP(false);
                    }
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 font-bold rounded-xl flex items-center space-x-1.5 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingSMTP ? 'animate-spin' : ''}`} />
                  <span>{isTestingSMTP ? 'Testing Connection...' : 'Test SMTP Connection & Send Verification'}</span>
                </button>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('batch_send')}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold transition"
                  >
                    Back to Dispatch
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold shadow flex items-center space-x-1.5 transition"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Save SMTP Settings</span>
                  </button>
                </div>
              </div>
            </form>

          </div>
        )}

      </div>
    </div>
  );
};
