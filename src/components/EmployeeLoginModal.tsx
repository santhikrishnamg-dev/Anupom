import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useHR } from '../context/HRContext';
import { UserRole, Employee } from '../types';
import { CompanyLogo } from './CompanyLogo';
import { 
  Lock, 
  User, 
  Key, 
  ShieldCheck, 
  LogIn, 
  X, 
  CheckCircle2, 
  AlertTriangle, 
  Sparkles, 
  Info, 
  Eye, 
  EyeOff, 
  ArrowRight,
  Shield,
  HelpCircle,
  Users,
  Building2,
  Check,
  Search,
  RefreshCw,
  AtSign,
  UserPlus,
  Clock,
  Calendar,
  MapPin,
  Navigation,
  Compass,
  Globe
} from 'lucide-react';
import { AssignUserLoginModal } from './AssignUserLoginModal';
import { captureBrowserLocation, resolveQatarSite } from '../utils/geolocationUtils';
import { EmployeeLoginLocationRecord } from '../types';
import { DEFAULT_LOGIN_LOCATION_SETTINGS } from '../data/loginLocationSeedData';

interface EmployeeLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialTab?: 'signin' | 'quickRoles' | 'guide' | 'allUsers';
}

export const EmployeeLoginModal: React.FC<EmployeeLoginModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialTab
}) => {
  const { 
    company,
    employees, 
    currentUser, 
    currentRole, 
    authenticateUser, 
    loginAsEmployee, 
    logout, 
    setCurrentRole
  } = useHR();

  const [loginLocationSettings, updateLoginLocationSettings] = useState(DEFAULT_LOGIN_LOCATION_SETTINGS);

  // Always default to 'signin' tab so user logs in strictly with Username and Password
  const [activeTab, setActiveTab] = useState<'signin' | 'quickRoles' | 'guide' | 'allUsers'>(
    initialTab || 'signin'
  );
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [superAdminSearch, setSuperAdminSearch] = useState('');
  const [superAdminDeptFilter, setSuperAdminDeptFilter] = useState('All');
  const [assignTargetEmp, setAssignTargetEmp] = useState<Employee | null>(null);
  const [guideSelectedEmpId, setGuideSelectedEmpId] = useState<string>('');
  const [geoStatusText, setGeoStatusText] = useState<string>('');

  // Live ticking current date and time
  const [liveDateTime, setLiveDateTime] = useState<Date>(() => new Date());

  useEffect(() => {
    if (!isOpen) return;
    const timer = setInterval(() => {
      setLiveDateTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, [isOpen]);

  const formattedLiveDate = liveDateTime.toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  const formattedLiveTime = liveDateTime.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  useEffect(() => {
    if (isOpen) {
      if (initialTab) {
        setActiveTab(initialTab);
      } else {
        setActiveTab('signin');
      }
      setErrorMessage(null);
      setSuccessMessage(null);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  // 8 Sample Representative Employees for Quick Role Switch
  const roleProfiles: { role: UserRole; title: string; defaultEmpNo: string; desc: string; badgeColor: string }[] = [
    {
      role: 'Super Admin',
      title: 'Full System & Fast-Track Multi-Stage Overrides',
      defaultEmpNo: '',
      desc: 'Complete control over workforce directory, payroll locks, settings, and fast-track approvals.',
      badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/40'
    },
    {
      role: 'General Manager',
      title: 'Final Executive Approval (Worker & Staff Leaves)',
      defaultEmpNo: '',
      desc: 'Executive final signatory for leave requests, EOSB settlements, and high-value purchase orders.',
      badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40'
    },
    {
      role: 'HR Admin',
      title: 'HR Manager - Article 79 Compliance & Clearance',
      defaultEmpNo: '',
      desc: 'Manages employee records, contracts, document renewals, official warning letters & leave workflows.',
      badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/40'
    },
    {
      role: 'Finance/Payroll Officer',
      title: 'Payroll, WPS & Gratuity Audits',
      defaultEmpNo: '',
      desc: 'Processes monthly salary sheets, WPS SIF files, loans & advance recoveries, and gratuity calculations.',
      badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
    },
    {
      role: 'Project Manager',
      title: 'PM Review: Staff Leaves & Forwarded Worker Leaves',
      defaultEmpNo: '',
      desc: 'Reviews site staff leave applications and forwards worker leaves to GM after engineer review.',
      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40'
    },
    {
      role: 'Project Engineer',
      title: 'Site Review: Worker Leaves Review & Forwarding',
      defaultEmpNo: '',
      desc: 'Performs on-site manpower checks and forwards site worker leave requests to Project Manager.',
      badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
    },
    {
      role: 'Department Manager',
      title: 'Team Leave Approvals & Schedules',
      defaultEmpNo: '',
      desc: 'Departmental authority for approving team member leaves and reviewing attendance.',
      badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/40'
    },
    {
      role: 'Employee',
      title: 'Self-Service: Submit Worker & Staff Applications',
      defaultEmpNo: '',
      desc: 'Self-service portal for applying leaves, checking payslips, attendance records, and ID card.',
      badgeColor: 'bg-slate-500/20 text-slate-300 border-slate-500/40'
    }
  ];

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsLoading(true);

    let locationData: Partial<EmployeeLoginLocationRecord> | undefined;
    if (loginLocationSettings.autoRecordLocationOnLogin) {
      setGeoStatusText('Detecting GPS & Qatar project site for attendance security...');
      try {
        const geo = await captureBrowserLocation();
        locationData = {
          latitude: geo.latitude,
          longitude: geo.longitude,
          accuracyMeters: geo.accuracy,
          siteName: geo.siteName,
          addressDescription: geo.addressDescription,
          deviceType: geo.deviceType,
          browserInfo: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 60) : 'Browser Gateway',
          status: geo.status,
          mapUrl: geo.mapUrl
        };
      } catch (locErr) {
        console.warn('Geolocation capture skipped or failed:', locErr);
      }
    }

    const result = await authenticateUser(identifier, password, false);
    setIsLoading(false);
    setGeoStatusText('');

    if (result.success) {
      const locNotice = locationData?.siteName && loginLocationSettings.autoRecordLocationOnLogin
        ? ` • 📍 Recorded at ${locationData.siteName}`
        : '';
      setSuccessMessage(`${result.message}${locNotice}`);
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 700);
    } else {
      setErrorMessage(result.message);
    }
  };

  const handleQuickRoleSelect = async (roleItem: typeof roleProfiles[0]) => {
    // Find matching employee or fallback
    const matched = employees.find(e => e.role === roleItem.role) || 
                    employees.find(e => e.empNo === roleItem.defaultEmpNo) || 
                    employees[0];
    
    if (matched) {
      let locationData: Partial<EmployeeLoginLocationRecord> | undefined;
      if (loginLocationSettings.autoRecordLocationOnLogin) {
        try {
          const geo = await captureBrowserLocation();
          locationData = {
            latitude: geo.latitude,
            longitude: geo.longitude,
            accuracyMeters: geo.accuracy,
            siteName: geo.siteName,
            addressDescription: geo.addressDescription,
            deviceType: geo.deviceType,
            status: geo.status,
            mapUrl: geo.mapUrl
          };
        } catch (_) {}
      }

      loginAsEmployee(matched.id);
      setCurrentRole(roleItem.role);
      const locSuffix = locationData?.siteName ? ` (📍 ${locationData.siteName})` : '';
      setSuccessMessage(`Switched session to ${matched.name} (${roleItem.role})${locSuffix}`);
      setTimeout(() => {
        if (onSuccess) onSuccess();
        onClose();
      }, 550);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[120] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div 
        className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="p-6 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3.5">
            <CompanyLogo className="w-10 h-10" size={40} />
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="font-bold text-white text-base">Employee Login Portal</h2>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-bold">
                  Username & Password Authentication
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">{company?.name?.trim() || 'Anupom Trading & Contracting Company'} (Doha, Qatar)</p>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <div className="hidden sm:flex items-center space-x-2 bg-slate-950/80 border border-cyan-500/30 px-3 py-1 rounded-full text-[11px] font-mono text-cyan-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-bold text-white">{formattedLiveDate}</span>
              <span className="text-slate-500">|</span>
              <span className="text-cyan-400 font-bold">{formattedLiveTime}</span>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* TABS NAVIGATION */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-6 pt-2 overflow-x-auto">
          <button
            onClick={() => { setActiveTab('signin'); setErrorMessage(null); }}
            className={`pb-2.5 px-4 font-bold text-xs flex items-center space-x-2 border-b-2 transition shrink-0 ${
              activeTab === 'signin'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <LogIn className="w-4 h-4 text-amber-400" />
            <span>Sign In with Username & Password</span>
          </button>

          <button
            onClick={() => { setActiveTab('guide'); setErrorMessage(null); }}
            className={`pb-2.5 px-4 font-bold text-xs flex items-center space-x-2 border-b-2 transition shrink-0 ${
              activeTab === 'guide'
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Key className="w-4 h-4 text-cyan-400" />
            <span>How to Assign Username & Password</span>
          </button>

          <button
            onClick={() => { setActiveTab('allUsers'); setErrorMessage(null); }}
            className={`pb-2.5 px-4 font-bold text-xs flex items-center space-x-2 border-b-2 transition shrink-0 ${
              activeTab === 'allUsers'
                ? 'border-purple-400 text-purple-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4 text-purple-400" />
            <span>Admin Directory Switcher ({employees.length})</span>
          </button>

          <button
            onClick={() => { setActiveTab('quickRoles'); setErrorMessage(null); }}
            className={`pb-2.5 px-4 font-bold text-xs flex items-center space-x-2 border-b-2 transition shrink-0 ${
              activeTab === 'quickRoles'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>8-Tier Role Presets</span>
          </button>
        </div>

        {/* CURRENT SESSION INFO PILL */}
        <div className="bg-slate-950/40 px-6 py-2.5 border-b border-slate-800/80 flex items-center justify-between text-xs">
          <div className="flex items-center space-x-2">
            <span className="text-slate-400">Current Session:</span>
            <span className="font-bold text-white">{currentUser.name}</span>
            <span className="font-mono text-cyan-400 text-[11px]">(@{currentUser.username || currentUser.empNo})</span>
            <span className="bg-slate-800 text-slate-300 px-2 py-0.5 rounded text-[10px] font-semibold border border-slate-700">
              Role: {currentRole}
            </span>
          </div>

          <button
            onClick={() => {
              onClose();
              logout();
            }}
            className="text-xs text-red-400 hover:text-red-300 hover:underline font-medium"
          >
            Sign Out (Lock Application)
          </button>
        </div>

        {/* BODY CONTENT */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          
          {/* TAB 1: SIGN IN FORM */}
          {activeTab === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4 max-w-lg mx-auto py-2">
              
              {/* Live Current Date & Time Banner */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 p-3 px-4 bg-slate-950/90 border border-slate-800 rounded-2xl shadow-inner text-xs">
                <div className="flex items-center space-x-2 text-slate-200 font-semibold">
                  <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{formattedLiveDate}</span>
                </div>
                <div className="flex items-center space-x-2 text-amber-300 font-mono font-bold bg-amber-950/70 border border-amber-500/40 px-3 py-1 rounded-xl shadow-sm">
                  <Clock className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                  <span className="tracking-wider">{formattedLiveTime}</span>
                  <span className="text-[10px] text-slate-400 font-sans font-normal">AST (GMT+3)</span>
                </div>
              </div>

              {errorMessage && (
                <div className="p-3 bg-red-950/60 border border-red-500/50 rounded-xl text-red-200 text-xs flex items-start space-x-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Authentication Failed</p>
                    <p className="text-[11px] text-red-300 mt-0.5">{errorMessage}</p>
                  </div>
                </div>
              )}

              {successMessage && (
                <div className="p-3 bg-emerald-950/60 border border-emerald-500/50 rounded-xl text-emerald-200 text-xs flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-semibold">{successMessage}</span>
                </div>
              )}

              {/* Username Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-200">
                    User Name
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono">
                    (or Employee ID / Email)
                  </span>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <AtSign className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={e => setIdentifier(e.target.value)}
                    placeholder="Enter assigned username, email, or employee ID"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-4 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50 font-mono"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Enter your assigned username, work email, or employee ID configured in User Access Control.
                </p>
              </div>

              {/* Password Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-slate-200">
                    Password
                  </label>
                  <span className="text-[11px] text-amber-400 font-mono">
                    Default: Employee2026
                  </span>
                </div>
                <div className="relative">
                  <Key className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="Enter 12-char password (e.g. Employee2026)"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-10 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/50 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-200"
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="text-[11px] text-slate-400">
                  <span>Enter your assigned account password to switch into that user session.</span>
                </div>
              </div>

              {/* Auto Option to Record Employee Location When They Login With Their User ID */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <div className={`p-1.5 rounded-lg ${loginLocationSettings.autoRecordLocationOnLogin ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40' : 'bg-slate-800 text-slate-500'}`}>
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-white">Auto-Record Employee Location</span>
                        <span className={`text-[10px] font-mono px-2 py-0.2 rounded-full border ${
                          loginLocationSettings.autoRecordLocationOnLogin 
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' 
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}>
                          {loginLocationSettings.autoRecordLocationOnLogin ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>
                      <p className="text-[10.5px] text-slate-400">
                        Automatically captures Qatar project site & GPS coordinates when logging in with User ID.
                      </p>
                    </div>
                  </div>

                  <label className="relative inline-flex items-center cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={loginLocationSettings.autoRecordLocationOnLogin}
                      onChange={(e) => updateLoginLocationSettings(prev => ({ ...prev, autoRecordLocationOnLogin: e.target.checked }))}
                      className="sr-only peer" 
                    />
                    <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-cyan-500"></div>
                  </label>
                </div>

                {geoStatusText && (
                  <div className="flex items-center space-x-2 text-[11px] text-cyan-300 bg-cyan-950/40 border border-cyan-500/30 px-2.5 py-1.5 rounded-lg animate-pulse">
                    <Compass className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                    <span>{geoStatusText}</span>
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 px-4 rounded-xl text-xs transition flex items-center justify-center space-x-2 shadow-lg hover:shadow-amber-500/20 disabled:opacity-50 mt-4"
              >
                {isLoading ? (
                  <span>Verifying Username & Password...</span>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Sign In with Username & Password</span>
                  </>
                )}
              </button>

              {/* ADMIN ACTION: QUICK ASSIGN CREDENTIALS SHORTCUT */}
              {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                <div className="p-3 bg-purple-950/40 rounded-xl border border-purple-500/40 text-xs flex items-center justify-between mt-3">
                  <div className="flex items-center space-x-2">
                    <Key className="w-4 h-4 text-purple-400 shrink-0" />
                    <div>
                      <p className="font-bold text-purple-200">How to assign a Username & Password?</p>
                      <p className="text-[11px] text-slate-400">Select any employee to configure their credentials.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const firstStaff = employees.find(e => e.empNo === '1005') || employees[0];
                      setAssignTargetEmp(firstStaff);
                    }}
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg font-bold text-xs shadow flex items-center space-x-1 shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Assign Now</span>
                  </button>
                </div>
              )}

            </form>
          )}

          {/* TAB 2: DETAILED ASSIGNMENT GUIDE */}
          {activeTab === 'guide' && (
            <div className="space-y-4 text-xs text-slate-300">
              
              <div className="p-4 bg-gradient-to-r from-cyan-950/40 via-purple-950/40 to-slate-900 border border-cyan-500/40 rounded-xl space-y-2">
                <div className="flex items-center space-x-2 text-cyan-300 font-bold text-sm">
                  <Key className="w-5 h-5 text-cyan-400" />
                  <span>How to Assign Username & Password to Any Employee</span>
                </div>
                <p className="text-slate-300 text-xs leading-relaxed">
                  As an Administrator (Super Admin or HR Admin), you can assign a unique <strong>User Name</strong> and <strong>Password</strong> to every staff member or site worker in 3 simple steps:
                </p>
              </div>

              {/* Direct Interactive Assignment Launcher */}
              <div className="p-4 bg-purple-950/40 border border-purple-500/40 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-white text-xs">Direct Credential Assignment Tool</p>
                    <p className="text-[11px] text-slate-300">Select any employee below to immediately open their Credential Assignment dialog:</p>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <select
                    value={guideSelectedEmpId}
                    onChange={(e) => setGuideSelectedEmpId(e.target.value)}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="">-- Choose Employee to Assign Login --</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} (Emp ID: {emp.empNo} | Username: @{emp.username || emp.empNo} | {emp.role})
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    disabled={!guideSelectedEmpId}
                    onClick={() => {
                      const emp = employees.find(e => e.id === guideSelectedEmpId);
                      if (emp) setAssignTargetEmp(emp);
                    }}
                    className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50 text-white rounded-xl font-bold text-xs transition flex items-center space-x-1.5 shadow"
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>Assign Login</span>
                  </button>
                </div>
              </div>

              {/* Step 1 */}
              <div className="p-3.5 bg-slate-950/60 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex items-center space-x-2 text-cyan-300 font-bold">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 flex items-center justify-center text-xs">1</span>
                  <span>Open Workforce Directory</span>
                </div>
                <p className="text-slate-400 text-xs pl-7">
                  Click on <strong>Workforce Directory</strong> in the navigation sidebar or menu. Every employee in the company roster is listed with their designation, department, and current login status.
                </p>
              </div>

              {/* Step 2 */}
              <div className="p-3.5 bg-slate-950/60 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex items-center space-x-2 text-amber-300 font-bold">
                  <span className="w-5 h-5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center justify-center text-xs">2</span>
                  <span>Click "Login" or "Assign" on the Employee Row</span>
                </div>
                <p className="text-slate-400 text-xs pl-7">
                  On the right side of the employee’s row, click the purple <strong>Login</strong> button (or click their Role badge). Alternatively, open their Profile slideover and click <strong>User Login & System Access</strong>.
                </p>
              </div>

              {/* Step 3 */}
              <div className="p-3.5 bg-slate-950/60 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex items-center space-x-2 text-emerald-300 font-bold">
                  <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center text-xs">3</span>
                  <span>Assign User Name and Password</span>
                </div>
                <div className="pl-7 space-y-1 text-slate-400 text-xs">
                  <p>In the <strong>Assign User Login Modal</strong>:</p>
                  <ul className="list-disc list-inside space-y-1.5 pl-1">
                    <li><strong>User Employees (App-Issued):</strong> Login ID and password are issued directly from this app. Workers and staff log in immediately with their in-app credentials without requiring separate Cloud Firestore accounts.</li>
                    <li><strong>Super Admin &amp; Managers (Cloud Firestore):</strong> Management logins authenticate strictly against Cloud Firestore (<code>users/{'{uid}'}</code>). Accounts are synchronized with Firestore on save.</li>
                    <li><strong>User Name:</strong> Type any custom username (e.g. <code>nadia</code>, <code>imran.s</code>) or click one of the quick suggestions (Emp ID, First name, etc.).</li>
                    <li><strong>Password:</strong> Enter a secure password (e.g. <code className="text-amber-400 font-mono">Employee2026</code> or generated PIN).</li>
                    <li><strong>Module Visibility:</strong> Tick the ERP modules visible to each System Role. Salary is confidential and visible strictly to Super Admin, General Manager, HR Admin, and Finance/Payroll Officer.</li>
                  </ul>
                </div>
              </div>

              {/* Step 4 */}
              <div className="p-3.5 bg-slate-950/60 rounded-xl border border-slate-800 space-y-1.5">
                <div className="flex items-center space-x-2 text-purple-300 font-bold">
                  <span className="w-5 h-5 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300 flex items-center justify-center text-xs">4</span>
                  <span>Click "Save & Assign Credentials" & Share with Employee</span>
                </div>
                <p className="text-slate-400 text-xs pl-7">
                  Click <strong>Save & Assign Credentials</strong>. You can copy the generated login credential memo or print a Credential Slip to provide to the employee. The employee can now immediately sign in with their assigned User Name and Password!
                </p>
              </div>

            </div>
          )}

          {/* TAB 3: SUPER ADMIN DIRECT USER SWITCHER */}
          {activeTab === 'allUsers' && (
            <div className="space-y-3.5">
              <div className="p-3 bg-purple-950/30 border border-purple-500/30 rounded-xl flex items-start space-x-3">
                <div className="w-8 h-8 rounded-lg bg-purple-500/20 text-purple-300 border border-purple-500/40 flex items-center justify-center shrink-0 mt-0.5">
                  <Users className="w-4 h-4" />
                </div>
                <div className="text-xs">
                  <p className="font-bold text-purple-200">Super Admin Direct Identity Switcher</p>
                  <p className="text-slate-400 text-[11px] mt-0.5">
                    Click <strong>Assign</strong> to configure an employee's Username & Password, or click <strong>Switch</strong> to test their authenticated view directly.
                  </p>
                </div>
              </div>

              {successMessage && (
                <div className="p-2.5 bg-emerald-950/60 border border-emerald-500/50 rounded-xl text-emerald-200 text-xs flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-semibold">{successMessage}</span>
                </div>
              )}

              {/* Search & Department Filters */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={superAdminSearch}
                    onChange={e => setSuperAdminSearch(e.target.value)}
                    placeholder="Search by name, Username (@...), Emp ID, or designation..."
                    className="w-full bg-slate-800/90 border border-slate-700 rounded-xl pl-9 pr-4 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>

                <select
                  value={superAdminDeptFilter}
                  onChange={e => setSuperAdminDeptFilter(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/50 shrink-0"
                >
                  <option value="All">All Departments ({employees.length})</option>
                  {Array.from(new Set(employees.map(e => {
                    if (typeof e.department === 'object' && e.department !== null) {
                      return (e.department as any).name || (e.department as any).code || 'Site Operations';
                    }
                    return String(e.department || '');
                  }).filter(Boolean))).map(d => (
                    <option key={String(d)} value={String(d)}>{String(d)}</option>
                  ))}
                </select>
              </div>

              {/* Employees Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                {employees
                  .filter(emp => {
                    const matchesSearch = !superAdminSearch || 
                      emp.name.toLowerCase().includes(superAdminSearch.toLowerCase()) ||
                      (emp.username && emp.username.toLowerCase().includes(superAdminSearch.toLowerCase())) ||
                      emp.empNo.toLowerCase().includes(superAdminSearch.toLowerCase()) ||
                      (emp.qid && emp.qid.includes(superAdminSearch)) ||
                      (emp.designation && emp.designation.toLowerCase().includes(superAdminSearch.toLowerCase())) ||
                      emp.role.toLowerCase().includes(superAdminSearch.toLowerCase());
                    const matchesDept = superAdminDeptFilter === 'All' || emp.department === superAdminDeptFilter;
                    return matchesSearch && matchesDept;
                  })
                  .map(emp => {
                    const isCurrent = currentUser.id === emp.id;
                    return (
                      <div
                        key={emp.id}
                        className={`p-3 rounded-xl border transition flex items-center justify-between ${
                          isCurrent 
                            ? 'bg-purple-950/40 border-purple-500/60 ring-1 ring-purple-500/40' 
                            : 'bg-slate-950/50 border-slate-800 hover:border-slate-700 hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center space-x-2.5 min-w-0 pr-2">
                          {emp.photoUrl ? (
                            <img
                              src={emp.photoUrl}
                              alt={emp.name}
                              className="w-9 h-9 rounded-full object-cover border border-purple-500/30 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-slate-800 text-purple-300 font-bold text-xs flex items-center justify-center border border-slate-700 shrink-0">
                              {emp.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="truncate">
                            <div className="flex items-center space-x-1.5">
                              <p className="font-bold text-white text-xs truncate">{emp.name}</p>
                              {isCurrent && (
                                <span className="text-[9px] bg-purple-500/30 text-purple-200 border border-purple-500/40 px-1 py-0.2 rounded shrink-0">
                                  Current
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-cyan-300 font-mono">
                              @{emp.username || emp.empNo} • ID: {emp.empNo}
                            </p>
                            <div className="flex items-center space-x-1 mt-0.5">
                              <span className="text-[10px] text-slate-300 truncate">{emp.designation || 'Staff'}</span>
                              <span className="text-[10px] text-slate-500">•</span>
                              <span className="text-[10px] text-purple-300 font-semibold">{emp.role}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center space-x-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setAssignTargetEmp(emp)}
                            className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-purple-900/40 text-purple-300 hover:text-white border border-slate-700 hover:border-purple-500/40 transition text-xs font-semibold flex items-center space-x-1"
                            title="Assign User Login Access, Username & Password"
                          >
                            <Key className="w-3 h-3 text-purple-400" />
                            <span>Assign</span>
                          </button>

                          {currentRole === 'Super Admin' && (
                            <button
                              onClick={() => {
                                loginAsEmployee(emp.id);
                                setSuccessMessage(`Switched session to ${emp.name} (${emp.role})`);
                                setTimeout(() => {
                                  if (onSuccess) onSuccess();
                                  onClose();
                                }, 450);
                              }}
                              disabled={isCurrent}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0 flex items-center space-x-1 ${
                                isCurrent
                                  ? 'bg-slate-800 text-slate-500 cursor-default border border-slate-700'
                                  : 'bg-purple-600 hover:bg-purple-500 text-white shadow'
                              }`}
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>{isCurrent ? 'Active' : 'Switch'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* TAB 4: 8-TIER QUICK ROLE SWITCHER */}
          {activeTab === 'quickRoles' && (
            <div className="space-y-3">
              <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 text-xs text-slate-300">
                <p className="font-bold text-amber-300 mb-0.5">Role-Based Access Control (RBAC) Switcher</p>
                <p className="text-[11px] text-slate-400">
                  Switch between any of the 8 Qatar Labour Law system roles to test permissions, approval workflows, and module restrictions.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {roleProfiles.map(item => {
                  const isCurrent = currentRole === item.role;
                  const matchingEmp = employees.find(e => e.role === item.role);

                  return (
                    <div
                      key={item.role}
                      onClick={() => handleQuickRoleSelect(item)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition flex flex-col justify-between ${
                        isCurrent
                          ? 'bg-amber-500/10 border-amber-500/50 shadow-md ring-1 ring-amber-500/30'
                          : 'bg-slate-950/40 border-slate-800 hover:bg-slate-800/60 hover:border-slate-700'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${item.badgeColor}`}>
                            {item.role}
                          </span>
                          {isCurrent && (
                            <span className="text-amber-400 text-[10px] font-bold flex items-center space-x-1">
                              <Check className="w-3 h-3" />
                              <span>Active</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-white">{item.title}</p>
                        <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{item.desc}</p>
                      </div>

                      <div className="mt-3 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                        <span className="text-slate-400 font-mono">
                          User: {matchingEmp ? matchingEmp.name : `Emp ${item.defaultEmpNo}`}
                        </span>
                        <span className="text-amber-400 hover:underline font-bold flex items-center space-x-1">
                          <span>Switch →</span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        </div>

        {/* FOOTER */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-400">
            Protected by Qatar Labour Law No. 14 of 2004 Access Governance
          </span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold transition"
          >
            Close
          </button>
        </div>

      </div>

      {/* Assign User Login & Credentials Modal - Available to Super Admin, Admin & HR Admin */}
      {assignTargetEmp && (currentRole === 'Super Admin' || currentRole === 'Admin' || currentRole === 'HR Admin') && (
        <AssignUserLoginModal
          isOpen={true}
          onClose={() => setAssignTargetEmp(null)}
          employee={assignTargetEmp}
          onSuccess={(msg) => setSuccessMessage(msg)}
        />
      )}

    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
