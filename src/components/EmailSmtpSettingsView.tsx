import React, { useState } from 'react';
import { useHR } from '../context/HRContext';
import { SmtpSecurityType, SMTPSettings, PayslipEmailLog } from '../types';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';
import { readJsonResponseSafe } from '../utils/apiAuthFetch';
import { isValidWebhookUrl, sendEmailViaWebhook } from '../utils/webhookEmailClient';
import { 
  Mail, 
  Server, 
  ShieldCheck, 
  Eye, 
  EyeOff, 
  Save, 
  Send, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  Clock, 
  Trash2, 
  Search, 
  Key, 
  AtSign, 
  Hash, 
  Globe, 
  Info,
  Check,
  AlertTriangle,
  ExternalLink
} from 'lucide-react';

export const EmailSmtpSettingsView: React.FC = () => {
  const { 
    company, 
    currentUser, 
    smtpSettings, 
    updateSmtpSettings, 
    emailAuditLogs, 
    clearEmailAuditLogs 
  } = useHR();

  // Local form state
  const [formData, setFormData] = useState<SMTPSettings>(() => ({
    host: smtpSettings?.host || '',
    port: smtpSettings?.port ?? 587,
    security: smtpSettings?.security || 'TLS / STARTTLS',
    senderEmail: smtpSettings?.senderEmail || '',
    username: smtpSettings?.username || smtpSettings?.senderEmail || '',
    passwordOrApiKey: smtpSettings?.passwordOrApiKey || '',
    senderName: smtpSettings?.senderName || '',
    provider: smtpSettings?.provider || 'custom',
    webhookUrl: smtpSettings?.webhookUrl || '',
    webhookSecret: smtpSettings?.webhookSecret || ''
  }));

  const [isDirty, setIsDirty] = useState(false);
  const [serverSmtpStatus, setServerSmtpStatus] = useState<{
    envConfigured: boolean;
    host: string;
    port: number;
    user: string;
    fromEmail: string;
  } | null>(null);

  const [serverSmtpError, setServerSmtpError] = useState<string | null>(null);

  const isWebhookMode = formData.provider === 'webhook';
  const isGmailHost =
    !isWebhookMode &&
    (formData.host.toLowerCase().includes('gmail.com') ||
      formData.host.toLowerCase().includes('googlemail.com'));
  const isOffice365Host =
    !isWebhookMode &&
    (formData.host.toLowerCase().includes('office365.com') ||
      formData.host.toLowerCase().includes('outlook.com'));
  const activeProviderLabel = isWebhookMode
    ? 'Google Apps Script Webhook'
    : isGmailHost
    ? 'Gmail'
    : isOffice365Host
    ? 'Office 365'
    : 'Outgoing';
  const cleanedPasswordLen = (formData.passwordOrApiKey || '').replace(/\s+/g, '').length;
  const gmailPasswordLooksNonApp = isGmailHost && cleanedPasswordLen > 0 && cleanedPasswordLen !== 16;

  // Sync form when Cloud Firestore SMTP settings hydrate or update elsewhere
  React.useEffect(() => {
    if (!isDirty && smtpSettings) {
      setFormData({
        host: smtpSettings.host || '',
        port: smtpSettings.port ?? 587,
        security: smtpSettings.security || 'TLS / STARTTLS',
        senderEmail: smtpSettings.senderEmail || '',
        username: smtpSettings.username || smtpSettings.senderEmail || '',
        passwordOrApiKey: smtpSettings.passwordOrApiKey || '',
        senderName: smtpSettings.senderName || '',
        provider: smtpSettings.provider || 'custom',
        webhookUrl: smtpSettings.webhookUrl || '',
        webhookSecret: smtpSettings.webhookSecret || ''
      });
    }
  }, [smtpSettings, isDirty, company?.name]);

  // Read-only check whether the published server already has SMTP_PASS configured
  React.useEffect(() => {
    let cancelled = false;
    fetch('/api/payroll/smtp-status')
      .then(async res => {
        const { data, errorMessage, isStaticHost } = await readJsonResponseSafe<any>(
          res,
          'SMTP Status API'
        );
        if (cancelled) return;
        if (res.ok && data && typeof data.envConfigured === 'boolean') {
          setServerSmtpStatus(data);
          setServerSmtpError(null);
        } else if (isStaticHost) {
          setServerSmtpError(
            'This hosting URL serves static frontend files without the Node/Express email backend. SMTP email sending requires the full-stack app server (node dist/server.cjs).'
          );
        } else if (res.status === 401 || res.status === 403) {
          setServerSmtpError(
            data?.error ||
              'Sign in with an HR or Admin account to check server SMTP secret status and send test emails.'
          );
        } else if (errorMessage) {
          setServerSmtpError(errorMessage);
        } else if (data?.error) {
          setServerSmtpError(data.error);
        }
      })
      .catch(err => {
        if (!cancelled) {
          setServerSmtpError(
            `Unable to reach SMTP backend (/api/payroll/smtp-status): ${err?.message || 'Network error'}`
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Password visibility toggle
  const [showPassword, setShowPassword] = useState(false);

  // Test Email state
  const [testRecipient, setTestRecipient] = useState(currentUser?.email || '');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success?: boolean;
    message?: string;
    details?: string;
  } | null>(null);

  // Save notification toast state
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  // Audit Log search & filter
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Delivered' | 'Failed' | 'Sent'>('all');

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateSmtpSettings(formData);
    setIsDirty(false);
    setSaveSuccessMsg('Outgoing SMTP email settings saved successfully!');
    setTimeout(() => setSaveSuccessMsg(null), 4000);
  };

  const updateField = <K extends keyof SMTPSettings>(key: K, value: SMTPSettings[K]) => {
    setIsDirty(true);
    setFormData(prev => ({ ...prev, [key]: value }));
  };

  const handleApplyGmailPreset = () => {
    setIsDirty(true);
    setFormData(prev => ({
      ...prev,
      host: 'smtp.gmail.com',
      port: 587,
      security: 'TLS / STARTTLS',
      senderEmail: '',
      username: '',
      provider: 'gmail'
    }));
    setSaveSuccessMsg('Applied Gmail SMTP preset (smtp.gmail.com:587, TLS / STARTTLS). Enter your Gmail address and 16-character App Password below.');
    setTimeout(() => setSaveSuccessMsg(null), 4000);
  };

  const handleApplyOffice365Preset = () => {
    setIsDirty(true);
    setFormData(prev => ({
      ...prev,
      host: 'smtp.office365.com',
      port: 587,
      security: 'TLS / STARTTLS',
      provider: 'office365'
    }));
    setSaveSuccessMsg('Applied Microsoft Office 365 default presets (Host: smtp.office365.com, Port: 587, Security: TLS / STARTTLS).');
    setTimeout(() => setSaveSuccessMsg(null), 3500);
  };

  const handleApplyWebhookPreset = () => {
    setIsDirty(true);
    setFormData(prev => ({
      ...prev,
      provider: 'webhook',
      senderEmail: prev.senderEmail || '',
      username: prev.username || ''
    }));
    setSaveSuccessMsg('Switched to Google Apps Script Webhook mode (works on static published apps with no App Password needed).');
    setTimeout(() => setSaveSuccessMsg(null), 4000);
  };

  const handleSendTestEmail = async () => {
    if (!testRecipient || !testRecipient.includes('@')) {
      setTestResult({
        success: false,
        message: 'Invalid Recipient',
        details: 'Please provide a valid recipient email address for testing.'
      });
      return;
    }

    if (isWebhookMode) {
      if (!isValidWebhookUrl(formData.webhookUrl)) {
        setTestResult({
          success: false,
          message: 'Webhook URL Required',
          details: 'Paste your deployed Google Apps Script Web App URL (starting with https://script.google.com/macros/s/...) above.'
        });
        return;
      }

      setIsTesting(true);
      setTestResult(null);
      try {
        const result = await sendEmailViaWebhook({
          webhookUrl: formData.webhookUrl || '',
          webhookSecret: formData.webhookSecret || '',
          to: testRecipient,
          subject: `[VERIFIED] Gmail Webhook Test - ${company?.name || DEFAULT_COMPANY_NAME_EN}`,
          senderName: formData.senderName || `${company?.name || DEFAULT_COMPANY_NAME_EN} - HR & Payroll Department`,
          isTest: true,
          htmlBody: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
              <h2 style="color: #0f172a; border-bottom: 2px solid #8B1D24; padding-bottom: 10px;">Google Apps Script Webhook Verified</h2>
              <p style="color: #334155; font-size: 14px;">Your published app is now connected to <strong>${formData.senderEmail || ''}</strong> via Google Apps Script Webhook.</p>
              <p style="margin-top: 16px; font-size: 12px; color: #10b981; font-weight: bold;">✓ You can now send real monthly PDF payslips directly from the published app.</p>
            </div>
          `
        });

        if (result.success) {
          setTestResult({
            success: true,
            message: 'Webhook Test Email Sent!',
            details: result.message || `Verification email delivered to ${testRecipient}.`
          });
        } else {
          setTestResult({
            success: false,
            message: 'Webhook Delivery Failed',
            details: result.error || 'Check the Apps Script URL, secret token, and deployment settings.'
          });
        }
      } finally {
        setIsTesting(false);
      }
      return;
    }

    if (!formData.passwordOrApiKey && !serverSmtpStatus?.envConfigured) {
      setTestResult({
        success: false,
        message: 'App Password Required',
        details: 'Please enter the 16-character Gmail App Password for  above, or switch to Webhook (Apps Script) mode for static published apps.'
      });
      return;
    }

    setIsTesting(true);
    setTestResult(null);

    try {
      const response = await fetch('/api/payroll/test-smtp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          smtp: formData,
          recipientEmail: testRecipient
        })
      });

      const { data, errorMessage } = await readJsonResponseSafe<any>(
        response,
        '/api/payroll/test-smtp'
      );

      if (errorMessage) {
        setTestResult({
          success: false,
          message: 'Email Backend Unavailable',
          details: errorMessage
        });
        return;
      }

      if (response.ok && data?.success) {
        setTestResult({
          success: true,
          message: 'Connection & Authentication Successful!',
          details: `Verification email delivered to ${testRecipient}. Message ID: ${data.messageId || 'OK'}`
        });
      } else {
        setTestResult({
          success: false,
          message: data?.error || `Connection Failed (HTTP ${response.status})`,
          details:
            data?.details ||
            (isGmailHost
              ? 'For Gmail, ensure 2-Step Verification is enabled and paste the 16-character Google App Password (not your regular Gmail password).'
              : 'Check your SMTP host, port, username, and password/App Password.')
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: 'Network / Server Error',
        details: err.message || 'Unable to communicate with the SMTP test API endpoint.'
      });
    } finally {
      setIsTesting(false);
    }
  };

  // Filtered Audit Logs
  const filteredLogs = emailAuditLogs.filter(log => {
    const matchesSearch = 
      log.employeeName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.employeeEmail?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.empNo?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.month?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || log.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Top Banner / Heading */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-sky-900/30">
            <Mail className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2 text-sky-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <Server className="w-4 h-4" />
              <span>System & Administration Configuration</span>
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight">Payslip Email &amp; Outgoing SMTP Settings</h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Configure Gmail, Office 365, or custom SMTP credentials for official salary statements and HR notifications.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleApplyWebhookPreset}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-sm cursor-pointer border ${
              isWebhookMode
                ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
            }`}
            title="Use Google Apps Script Webhook (recommended for static published apps)"
          >
            <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
            <span>Webhook (Apps Script)</span>
          </button>
          <button
            type="button"
            onClick={handleApplyGmailPreset}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-sm cursor-pointer border ${
              isGmailHost
                ? 'bg-sky-500/25 text-sky-200 border-sky-400/60'
                : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200 border-slate-700'
            }`}
            title="Apply Gmail SMTP preset"
          >
            <Mail className="w-3.5 h-3.5 text-sky-400" />
            <span>Gmail SMTP</span>
          </button>
          <button
            type="button"
            onClick={handleApplyOffice365Preset}
            className="px-3.5 py-2 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-sm cursor-pointer"
            title="Reset to default Office 365 configuration"
          >
            <Globe className="w-3.5 h-3.5 text-sky-400" />
            <span>Office 365 Preset</span>
          </button>
        </div>
      </div>

      {/* Published Delivery Mode Status Banner */}
      {isWebhookMode && (
        <div
          className={`px-4 py-3 rounded-xl text-xs border flex items-center gap-2.5 ${
            isValidWebhookUrl(formData.webhookUrl)
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-amber-950/50 border-amber-500/40 text-amber-200'
          }`}
        >
          {isValidWebhookUrl(formData.webhookUrl) ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span>
            {isValidWebhookUrl(formData.webhookUrl)
              ? 'Google Apps Script Webhook mode is active. Emails send directly over HTTPS on both published and dev apps (no Node backend required).'
              : 'Paste your deployed Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec) and Secret Token below, then click Save Settings.'}
          </span>
        </div>
      )}

      {!isWebhookMode && serverSmtpStatus && (
        <div
          className={`px-4 py-3 rounded-xl text-xs border flex items-center gap-2.5 ${
            serverSmtpStatus.envConfigured
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-amber-950/50 border-amber-500/40 text-amber-200'
          }`}
        >
          {serverSmtpStatus.envConfigured ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <span>
            {serverSmtpStatus.envConfigured ? (
              <>
                Server SMTP secret active: <code className="font-mono text-emerald-300">{serverSmtpStatus.fromEmail}</code> via{' '}
                <code className="font-mono text-emerald-300">{serverSmtpStatus.host}:{serverSmtpStatus.port}</code>. Payslip sending and testing work even if the password box below is left blank.
              </>
            ) : (
              <>
                Server secret <code className="font-mono text-amber-300">SMTP_PASS</code> is not set yet. To enable email delivery on the published app, use <strong>Webhook (Apps Script)</strong> above or set <code className="font-mono text-amber-300">SMTP_HOST</code>, <code className="font-mono text-amber-300">SMTP_USER</code>, and <code className="font-mono text-amber-300">SMTP_PASS</code> in runtime secrets.
              </>
            )}
          </span>
        </div>
      )}

      {!isWebhookMode && !serverSmtpStatus && serverSmtpError && (
        <div className="px-4 py-3 rounded-xl text-xs border bg-rose-950/50 border-rose-500/40 text-rose-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{serverSmtpError}</span>
        </div>
      )}

      {/* Notification Toast Banner */}
      {saveSuccessMsg && (
        <div className="bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 px-4 py-3 rounded-xl text-xs flex items-center justify-between shadow-lg animate-in fade-in duration-200">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{saveSuccessMsg}</span>
          </div>
          <button 
            onClick={() => setSaveSuccessMsg(null)}
            className="text-emerald-400 hover:text-white font-bold ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Settings Form */}
      <form onSubmit={handleSaveSettings} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div>
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-sky-400" />
              <span>{activeProviderLabel} SMTP Server Parameters</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Outgoing mail settings used by the payroll engine to deliver HTML & PDF payslip notifications.
            </p>
          </div>
          <button
            type="submit"
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow"
          >
            <Save className="w-4 h-4" />
            <span>Save Settings</span>
          </button>
        </div>

        {/* Form Inputs Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {isWebhookMode ? (
            <>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center space-x-1.5">
                    <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Google Apps Script Webhook URL</span>
                  </span>
                  <span className="text-[11px] text-slate-500 font-mono">Must start with https://</span>
                </label>
                <input
                  type="url"
                  required
                  value={formData.webhookUrl || ''}
                  onChange={e => updateField('webhookUrl', e.target.value)}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 font-mono focus:outline-none focus:border-emerald-500 transition shadow-inner"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Paste the <strong>Web app URL</strong> from your Apps Script Deploy dialog. Works directly on static published apps with no backend server.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center space-x-1.5">
                    <Key className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Webhook Secret Token</span>
                  </span>
                  <span className="text-[11px] text-amber-400 font-medium">Matches Script Properties</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={formData.webhookSecret || ''}
                    onChange={e => updateField('webhookSecret', e.target.value)}
                    placeholder="Enter your WEBHOOK_SECRET value"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3.5 pr-11 py-2.5 text-sm text-slate-100 font-mono focus:outline-none focus:border-emerald-500 transition shadow-inner"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition p-1"
                    title={showPassword ? 'Hide secret' : 'Show secret'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Stored in HR/Admin-only settings to block unauthorized callers from sending emails via your webhook.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center space-x-1.5">
                    <AtSign className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Sender Gmail Address</span>
                  </span>
                  <span className="text-[11px] text-slate-500">From Apps Script account</span>
                </label>
                <input
                  type="email"
                  value={formData.senderEmail}
                  onChange={e => updateField('senderEmail', e.target.value)}
                  placeholder=""
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 font-mono focus:outline-none focus:border-emerald-500 transition shadow-inner"
                />
              </div>
            </>
          ) : (
            <>
          {/* SMTP Host */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
              <span className="flex items-center space-x-1.5">
                <Server className="w-3.5 h-3.5 text-sky-400" />
                <span>SMTP Host</span>
              </span>
              <span className="text-[11px] text-slate-500 font-mono">Default: smtp.gmail.com</span>
            </label>
            <input
              type="text"
              required
              value={formData.host}
              onChange={e => updateField('host', e.target.value)}
              placeholder="smtp.gmail.com"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 font-mono focus:outline-none focus:border-sky-500 transition shadow-inner"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              For Gmail use <code className="text-emerald-300 font-mono">smtp.gmail.com</code>; for Microsoft 365 use <code className="text-sky-300 font-mono">smtp.office365.com</code>.
            </p>
          </div>

          {/* Port */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
              <span className="flex items-center space-x-1.5">
                <Hash className="w-3.5 h-3.5 text-sky-400" />
                <span>Port</span>
              </span>
              <span className="text-[11px] text-slate-500 font-mono">Default: 587 (or 465)</span>
            </label>
            <input
              type="number"
              required
              value={formData.port}
              onChange={e => updateField('port', parseInt(e.target.value) || 587)}
              placeholder="587"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 font-mono focus:outline-none focus:border-sky-500 transition shadow-inner"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Standard submission port is <strong>587</strong> (with STARTTLS) or <strong>465</strong> (with SSL).
            </p>
          </div>

          {/* Security / Encryption */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center space-x-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
              <span>Security / Encryption</span>
            </label>
            <select
              value={formData.security}
              onChange={e => updateField('security', e.target.value as SmtpSecurityType)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition shadow-inner"
            >
              <option value="TLS / STARTTLS">TLS / STARTTLS (Recommended for Gmail &amp; Office 365)</option>
              <option value="SSL">SSL (Implicit TLS)</option>
              <option value="None">None (Plaintext / Internal Relay)</option>
            </select>
            <p className="text-[11px] text-slate-400 mt-1">
              Gmail and Microsoft 365 require TLS 1.2+ encryption over STARTTLS.
            </p>
          </div>

          {/* Sender Email Address */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
              <span className="flex items-center space-x-1.5">
                <AtSign className="w-3.5 h-3.5 text-sky-400" />
                <span>Sender Email Address</span>
              </span>
              <span className="text-[11px] text-slate-500">e.g., hr@company.com</span>
            </label>
            <input
              type="email"
              required
              value={formData.senderEmail}
              onChange={e => updateField('senderEmail', e.target.value)}
              placeholder=""
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 font-mono focus:outline-none focus:border-sky-500 transition shadow-inner"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              The "From" address that employees will see when receiving payslips.
            </p>
          </div>

          {/* Username / Account Email */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
              <span className="flex items-center space-x-1.5">
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                <span>Username / Account Email</span>
              </span>
              <span className="text-[11px] text-slate-500">For Authentication</span>
            </label>
            <input
              type="text"
              required
              value={formData.username}
              onChange={e => updateField('username', e.target.value)}
              placeholder=""
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 font-mono focus:outline-none focus:border-sky-500 transition shadow-inner"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Full Gmail address (<code className="text-emerald-300 font-mono"></code>) or SMTP login username.
            </p>
          </div>

          {/* Password / App Password with Show/Hide Toggle */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center justify-between">
              <span className="flex items-center space-x-1.5">
                <Key className="w-3.5 h-3.5 text-sky-400" />
                <span>Password / App Password</span>
              </span>
              <span className="text-[11px] text-amber-400 font-medium">
                {serverSmtpStatus?.envConfigured ? 'Optional (Server Secret Set)' : 'Masked Input'}
              </span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required={!serverSmtpStatus?.envConfigured}
                value={formData.passwordOrApiKey}
                onChange={e => updateField('passwordOrApiKey', e.target.value)}
                placeholder={
                  serverSmtpStatus?.envConfigured
                    ? 'Leave blank to use published SMTP_PASS secret'
                    : 'Enter 16-character Gmail App Password'
                }
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-3.5 pr-11 py-2.5 text-sm text-slate-100 font-mono focus:outline-none focus:border-sky-500 transition shadow-inner"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition p-1"
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              For Gmail, generate a 16-character <strong>App Password</strong> after enabling 2-Step Verification (spaces are removed automatically).
            </p>
            {gmailPasswordLooksNonApp && (
              <p className="text-[11px] text-amber-300 mt-1.5 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Entered password is {cleanedPasswordLen} characters. Google App Passwords are exactly <strong>16 letters</strong> — a regular Gmail password will be rejected by <code className="font-mono">smtp.gmail.com</code>.
                </span>
              </p>
            )}
          </div>

            </>
          )}

          {/* Sender Display Name */}
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Sender Display Name
            </label>
            <input
              type="text"
              value={formData.senderName || ''}
              onChange={e => updateField('senderName', e.target.value)}
              placeholder={`${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} - HR & Payroll Department`}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-sky-500 transition shadow-inner"
            />
          </div>
        </div>

        {/* Action Controls: Save & Guidance */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-800">
          <div className="text-xs text-slate-400 flex items-center space-x-2">
            <Info className="w-4 h-4 text-sky-400 shrink-0" />
            <span>Credentials are securely handled by the application server and stored in your environment.</span>
          </div>

          <div className="flex items-center space-x-3 w-full sm:w-auto justify-end">
            <button
              type="submit"
              className="w-full sm:w-auto bg-amber-500 hover:bg-amber-400 text-slate-950 px-6 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-lg shadow-amber-500/10 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Save Settings</span>
            </button>
          </div>
        </div>
      </form>

      {/* Test Connection & Sample Email Verification Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <Send className="w-4 h-4 text-sky-400" />
              <span>Validate Connection & Send Test Email</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Validates your {activeProviderLabel} SMTP handshake and sends a sample verification message to confirm deliverability.
            </p>
          </div>

          <span className="text-[11px] px-2.5 py-1 bg-slate-800 text-slate-300 rounded-lg font-mono">
            Auth Port: {formData.port} ({formData.security})
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Test Recipient Email (Defaults to Logged-in User)
            </label>
            <div className="relative">
              <AtSign className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={testRecipient}
                onChange={e => setTestRecipient(e.target.value)}
                placeholder="recipient@company.com"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3.5 py-2 text-sm text-slate-100 font-mono focus:outline-none focus:border-sky-500 transition"
              />
            </div>
          </div>

          <div className="sm:self-end">
            <button
              type="button"
              disabled={isTesting}
              onClick={handleSendTestEmail}
              className="w-full sm:w-auto bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white px-5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-lg shadow-sky-600/20 cursor-pointer"
            >
              {isTesting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Connecting & Testing...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Send Test Email</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Test Connection Results Alert Box */}
        {testResult && (
          <div className={`p-4 rounded-xl text-xs border ${
            testResult.success 
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200' 
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}>
            <div className="flex items-start space-x-3">
              {testResult.success ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="font-bold text-sm">
                  {testResult.message}
                </div>
                {testResult.details && (
                  <div className="text-xs opacity-90 leading-relaxed font-sans">
                    {testResult.details}
                  </div>
                )}
                {!testResult.success && testResult.details?.includes('5.7.139') && (
                  <div className="mt-2 p-2.5 bg-slate-950 rounded-lg border border-rose-500/30 text-[11px] text-slate-300">
                    <strong className="text-amber-300">Office 365 Fix Tip:</strong> In Microsoft 365 Admin Center &gt; Active Users &gt; Select User &gt; Mail &gt; Manage email apps &gt; Ensure <strong>"Authenticated SMTP"</strong> is checked.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Gmail Quick Configuration Instructions */}
      <div className="bg-slate-900/60 border border-slate-800/80 rounded-2xl p-5 space-y-3 text-xs">
        <h4 className="font-bold text-white flex items-center space-x-2">
          <Info className="w-4 h-4 text-emerald-400" />
          <span>Gmail Setup Instructions</span>
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11.5px] text-slate-300">
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <span className="font-bold text-emerald-400 block mb-1">1. Server &amp; Port</span>
            <span>Host is <code className="text-emerald-300">smtp.gmail.com</code>, Port is <code className="text-emerald-300">587</code>, with <code className="text-emerald-300">TLS / STARTTLS</code> (or Port 465 with SSL).</span>
          </div>
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <span className="font-bold text-amber-400 block mb-1">2. 2-Step &amp; App Password</span>
            <span>Sign in to your Google account, turn on <strong>2-Step Verification</strong>, then generate a 16-character <strong>App Password</strong> under Google Account &gt; Security &gt; App Passwords.</span>
          </div>
          <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800">
            <span className="font-bold text-sky-400 block mb-1">3. Published App Secret</span>
            <span>For the published app, save that App Password as <code className="text-sky-300">SMTP_PASS</code> in your runtime secrets (along with <code className="text-sky-300">SMTP_HOST</code> and <code className="text-sky-300">SMTP_USER</code>), or enter it in the field above and click Save.</span>
          </div>
        </div>
      </div>

      {/* Email Audit Log Section */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <Clock className="w-4 h-4 text-sky-400" />
              <span>Email Delivery Audit Log</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Tracks all outgoing payslip email notifications with timestamp, recipient, payment date, and delivery status.
            </p>
          </div>

          <div className="flex items-center space-x-2 flex-wrap gap-2">
            {emailAuditLogs.length > 0 && (
              <button
                type="button"
                onClick={clearEmailAuditLogs}
                className="px-3 py-1.5 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 rounded-xl text-xs font-semibold transition flex items-center space-x-1"
                title="Clear all email audit records"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear Logs</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search recipient name, ID, or month..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500 transition"
            />
          </div>

          <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
            <span className="text-slate-400">Filter Status:</span>
            {(['all', 'Delivered', 'Sent', 'Failed'] as const).map(status => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition ${
                  statusFilter === status
                    ? 'bg-sky-600 text-white font-bold'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {status === 'all' ? 'All' : status}
              </button>
            ))}
          </div>
        </div>

        {/* Audit Log Table */}
        <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-slate-400 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Recipient</th>
                  <th className="py-3 px-4">Employee ID</th>
                  <th className="py-3 px-4">Period</th>
                  <th className="py-3 px-4">Net Salary</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Delivery Notes / Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 font-sans">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-8 text-slate-500">
                      {emailAuditLogs.length === 0
                        ? 'No payslip emails dispatched yet. Send a test email or dispatch payslips from Payroll.'
                        : 'No logs match your filter criteria.'}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map(log => (
                    <tr key={log.id} className="hover:bg-slate-900/60 transition">
                      <td className="py-3 px-4 text-slate-400 font-mono text-[11px] whitespace-nowrap">
                        {log.sentAt}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-200">{log.employeeName}</div>
                        <div className="text-[11px] text-sky-400 font-mono">{log.employeeEmail}</div>
                      </td>
                      <td className="py-3 px-4 text-amber-400 font-mono font-semibold">
                        {log.empNo}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                        {log.month} {log.year}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-emerald-400 whitespace-nowrap">
                        QAR {Number(log.netPay || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          log.status === 'Delivered'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : log.status === 'Failed'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                        }`}>
                          {log.status === 'Delivered' ? (
                            <Check className="w-3 h-3 mr-0.5" />
                          ) : log.status === 'Failed' ? (
                            <AlertTriangle className="w-3 h-3 mr-0.5" />
                          ) : (
                            <Clock className="w-3 h-3 mr-0.5" />
                          )}
                          <span>{log.status}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-400 text-[11px] max-w-xs truncate" title={log.errorMessage || log.deliveredBy || log.wpsReference || 'Success'}>
                        {log.status === 'Failed' ? (
                          <span className="text-rose-400 font-medium">{log.errorMessage || 'SMTP Transmission Failed'}</span>
                        ) : (
                          <span className="text-slate-400">{log.deliveredBy || log.wpsReference || 'Dispatched via SMTP'}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
