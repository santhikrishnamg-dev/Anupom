import React, { useState, useEffect } from 'react';
import { useHR } from '../context/HRContext';
import { CompanyLogo } from './CompanyLogo';
import {
  Lock,
  User,
  ShieldCheck,
  LogIn,
  AlertTriangle,
  Eye,
  EyeOff,
  Shield,
  ArrowRight,
  Clock,
  Calendar
} from 'lucide-react';
import { LiquidBackground } from './LiquidBackground';
import { resetFirebasePasswordByEmail } from '../services/authService';
import { PWAInstallButton } from './PWAInstallButton';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  translateCompanyNameToArabic,
} from '../utils/companyBrandSync';

export const LoginView: React.FC = () => {
  const { authenticateUser, company, employees } = useHR();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockoutTimeLeft, setLockoutTimeLeft] = useState(0);
  const [currentDateTime, setCurrentDateTime] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setCurrentDateTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (lockoutTimeLeft <= 0) return;
    const timer = setInterval(() => {
      setLockoutTimeLeft(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutTimeLeft]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutTimeLeft > 0) {
      setErrorMessage(`Security lockout active. Please wait ${lockoutTimeLeft} seconds before trying again.`);
      return;
    }
    if (!identifier.trim()) {
      setErrorMessage('Please enter your assigned User ID, Employee ID, or Email.');
      return;
    }
    if (!password.trim()) {
      setErrorMessage('Please enter your account password.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setResetNotice(null);

    try {
      const result = await authenticateUser(identifier.trim(), password, rememberMe);
      setIsLoading(false);

      if (!result.success) {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          setLockoutTimeLeft(30);
          setErrorMessage('Too many failed login attempts. Security protocol triggered: 30-second lockout applied.');
        } else {
          setErrorMessage(`${result.message} (Attempt ${nextAttempts} of 5)`);
        }
      } else {
        setFailedAttempts(0);
      }
    } catch (err: any) {
      setIsLoading(false);
      setErrorMessage(err.message || 'Authentication failed. Please verify credentials.');
    }
  };

  const handlePasswordReset = async () => {
    setErrorMessage(null);
    setResetNotice(null);
    setIsResetting(true);
    try {
      const res = await resetFirebasePasswordByEmail(identifier, employees);
      if (res.success) {
        setResetNotice(res.message);
      } else {
        setErrorMessage(res.message);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to send password reset email.');
    } finally {
      setIsResetting(false);
    }
  };

  const formattedDate = currentDateTime.toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  const formattedTime = currentDateTime.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  return (
    <div className="relative min-h-[100dvh] w-full flex items-center justify-center p-3 sm:p-6 overflow-x-hidden overflow-y-auto bg-slate-950 font-sans selection:bg-cyan-500 selection:text-slate-950 safe-area-top safe-area-bottom">
      <LiquidBackground />

      <div className="relative z-10 w-full max-w-md my-auto py-2">
        <div className="mb-3 flex flex-col xs:flex-row sm:flex-row flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-400">
          <div className="flex items-center space-x-1.5 font-medium shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-slate-300">256-Bit SSL/TLS Encrypted</span>
          </div>
          <div className="flex items-center justify-center flex-wrap gap-x-2 gap-y-1 bg-slate-900/90 border border-cyan-500/30 px-3 py-1 rounded-xl sm:rounded-full text-[11px] font-mono text-cyan-300 shadow-lg backdrop-blur-md max-w-full">
            <div className="flex items-center gap-1.5 min-w-0">
              <Calendar className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="font-bold text-white tracking-wide truncate">{formattedDate}</span>
            </div>
            <span className="text-slate-500 hidden sm:inline">|</span>
            <div className="flex items-center gap-1 shrink-0">
              <Clock className="w-3.5 h-3.5 text-cyan-400 animate-pulse shrink-0" />
              <span className="text-cyan-400 font-bold">{formattedTime}</span>
            </div>
          </div>
        </div>

        <div className="liquid-glass border border-slate-700/70 rounded-2xl sm:rounded-3xl p-4 sm:p-8 shadow-2xl backdrop-blur-2xl bg-slate-900/85 space-y-5 sm:space-y-6">
          <div className="text-center space-y-2.5 sm:space-y-3 pb-3 border-b border-slate-800/80">
            <div className="inline-flex p-2 rounded-2xl bg-slate-800/70 border border-slate-700/60 shadow-lg">
              <CompanyLogo className="w-12 h-12 sm:w-14 sm:h-14" size={56} />
            </div>
            <div>
              <h1 className="text-lg sm:text-2xl font-black text-slate-100 tracking-tight break-words">
                {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}
              </h1>
              <p className="text-xs font-semibold text-amber-400/90 mt-0.5" dir="auto">
                {company?.nameArabic?.trim() || (company?.name?.trim() ? translateCompanyNameToArabic(company.name.trim()) : DEFAULT_COMPANY_NAME_AR)} • Doha, Qatar
              </p>
              <div className="mt-2.5 inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-cyan-950/80 border border-cyan-800/80 text-cyan-300">
                <Shield className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>Sign In to Enterprise HRMIS</span>
              </div>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-2xl flex items-start space-x-3 text-xs text-rose-300">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1 font-medium leading-relaxed">{errorMessage}</div>
            </div>
          )}

          {resetNotice && (
            <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex items-start space-x-3 text-xs text-emerald-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="flex-1 font-medium leading-relaxed">{resetNotice}</div>
            </div>
          )}

          {lockoutTimeLeft > 0 && (
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-center space-x-3 text-xs text-amber-300">
              <Clock className="w-4 h-4 text-amber-400 shrink-0 animate-spin" />
              <div className="flex-1 font-semibold">
                Security lockout active: {lockoutTimeLeft}s remaining.
              </div>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                Employee ID / User ID / Work Email <span className="text-rose-400">*</span>
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  autoFocus
                  required
                  disabled={isLoading || lockoutTimeLeft > 0}
                  placeholder="Enter Employee ID, User ID, or Email"
                  value={identifier}
                  onChange={e => {
                    setIdentifier(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  className="w-full bg-slate-950/80 border border-slate-700/80 rounded-xl pl-10 pr-3.5 py-2.5 text-xs sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                Password <span className="text-rose-400">*</span>
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  disabled={isLoading || lockoutTimeLeft > 0}
                  placeholder="Enter your password"
                  value={password}
                  onChange={e => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  className="w-full bg-slate-950/80 border border-slate-700/80 rounded-xl pl-10 pr-10 py-2.5 text-xs sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(prev => !prev)}
                  tabIndex={-1}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-200 transition cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 text-xs">
              <label className="flex items-center space-x-2 text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={e => setRememberMe(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-cyan-500 focus:ring-0"
                />
                <span>Remember me on this device</span>
              </label>
              <button
                type="button"
                disabled={isLoading || isResetting}
                onClick={handlePasswordReset}
                className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 underline-offset-2 hover:underline transition cursor-pointer disabled:opacity-50"
              >
                {isResetting ? 'Sending reset link...' : 'Forgot / Reset Password?'}
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading || lockoutTimeLeft > 0}
              className="w-full min-h-[44px] bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold py-3 px-4 rounded-xl text-sm transition-all duration-200 shadow-lg shadow-cyan-950/50 flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4 ml-1" />
                </>
              )}
            </button>
          </form>

          <PWAInstallButton variant="banner" />

          <div className="pt-2 border-t border-slate-800/60 text-center space-y-1">
            <p className="text-[11px] text-slate-400">
              Qatar Labour Law No. 14 • Ministry of Labour &amp; WPS Standards
            </p>
            <p className="text-[10px] text-slate-500">
              {company?.crNumber?.trim() ? `Commercial Registration (CR) No. ${company.crNumber.trim()} • ` : ''}Protected under Qatar Cybercrime Law No. 14 of 2014
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};