import React, { useState } from 'react';
import { useHR } from '../context/HRContext';
import { CompanyLogo } from './CompanyLogo';
import { CompanyBrandingModal } from './CompanyBrandingModal';
import { 
  Building2, 
  Upload, 
  MapPin, 
  Briefcase, 
  CalendarDays, 
  Plus, 
  Trash2, 
  Edit, 
  Check, 
  Sparkles,
  Layers,
  Save,
  Fingerprint,
  Sliders,
  Server,
  Wifi,
  RefreshCw,
  Cpu,
  Info,
  Palette,
  Sun,
  Moon,
  Mail,
  Download,
  RotateCcw,
  Image as ImageIcon,
  AlertCircle,
  CheckCircle,
  ExternalLink,
  ShieldCheck,
  Gauge,
  UserPlus
} from 'lucide-react';
import { compressLogoImage } from '../utils/logoUtils';
import { THEME_OPTIONS, getThemeOption } from '../utils/themePresets';
import { ThemePalette } from '../types';
import { AURORA_THEME_ID, AuroraGlassMode } from '../utils/auroraThemeController';
import { EmailSmtpSettingsView } from './EmailSmtpSettingsView';
import { ApprovalWorkflowSettingsView } from './ApprovalWorkflowSettingsView';
import { ExternalUsersSettingsTab } from './ExternalUsersSettingsTab';
import { isEmployeeActiveStatus } from '../utils/licensingUtils';
import { getQatarTodayISO } from '../utils/qatarDateMoney';
import { inferProjectStartDateIso } from '../utils/careerHistoryUtils';
import {
  DEFAULT_COMPANY_NAME_AR,
  DEFAULT_COMPANY_NAME_EN,
  getCompanySlug,
  translateCompanyNameToArabic,
} from '../utils/companyBrandSync';

interface CompanySettingsViewProps {
  initialTab?: 'profile' | 'departments' | 'projects' | 'locations' | 'designations' | 'branches' | 'holidays' | 'attendance' | 'themes' | 'smtp' | 'workflows' | 'users';
}

export const CompanySettingsView: React.FC<CompanySettingsViewProps> = ({ initialTab = 'profile' }) => {
  const { 
    company, 
    updateCompanyProfile,
    departments, 
    addDepartment, 
    deleteDepartment,
    projects,
    addProject,
    updateProject,
    deleteProject,
    workLocations,
    addWorkLocation,
    deleteWorkLocation,
    designations, 
    addDesignation, 
    deleteDesignation,
    branches, 
    addBranch,
    holidays, 
    addHoliday, 
    deleteHoliday,
    biometricSettings,
    updateBiometricSettings,
    toggleBiometricSync,
    triggerBiometricSync,
    themePalette,
    setThemePalette,
    theme,
    toggleTheme,
    auroraMode,
    resolvedAuroraMode,
    setAuroraMode,
    reduceEffects,
    setReduceEffects,
    employees,
    currentRole,
    currentUser,
    canUserViewModule,
    canUserEditModule
  } = useHR();

  const canEditCompanyProfile = currentRole === 'Super Admin' || canUserEditModule('settings', currentUser, currentRole);
  const canManageExternalUsers = currentRole === 'Super Admin' || currentRole === 'Admin';
  const canAccessSmtp = canUserViewModule('smtp-settings', currentUser, currentRole);

  const handleExportAllData = () => {
    const fullBackup = {
      system: 'ANUPOM HRMIS',
      version: '2.0.0',
      exportedAt: new Date().toISOString(),
      company,
      departments,
      employees,
      projects,
      workLocations,
      designations,
      branches,
      holidays,
      biometricSettings
    };
    const blob = new Blob([JSON.stringify(fullBackup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${getCompanySlug(company?.name)}_HRMIS_BACKUP_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const [activeTab, setActiveTab] = useState<'profile' | 'departments' | 'projects' | 'locations' | 'designations' | 'branches' | 'holidays' | 'attendance' | 'themes' | 'smtp' | 'workflows' | 'users'>(initialTab);
  const [showBrandingModal, setShowBrandingModal] = useState(false);

  React.useEffect(() => {
    if (initialTab === 'users' && !canManageExternalUsers) {
      setActiveTab('profile');
      return;
    }
    if (initialTab === 'smtp' && !canAccessSmtp) {
      setActiveTab('profile');
      return;
    }
    setActiveTab(initialTab);
  }, [initialTab, canManageExternalUsers, canAccessSmtp]);

  // Local forms with dirty tracking so background snapshots never wipe unsaved typing
  const [profileForm, setProfileForm] = useState(company);
  const [isProfileDirty, setIsProfileDirty] = useState(false);
  const isProfileDirtyRef = React.useRef(false);
  isProfileDirtyRef.current = isProfileDirty;
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [arabicManuallyEdited, setArabicManuallyEdited] = useState(false);
  const [logoSuccessMsg, setLogoSuccessMsg] = useState<string | null>(null);
  const [logoErrorMsg, setLogoErrorMsg] = useState<string | null>(null);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState<string | null>(null);
  const [profileErrorMsg, setProfileErrorMsg] = useState<string | null>(null);
  const [bioSyncMsg, setBioSyncMsg] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingSig, setIsUploadingSig] = useState(false);
  const [isUploadingStamp, setIsUploadingStamp] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const sigInputRef = React.useRef<HTMLInputElement>(null);
  const stampInputRef = React.useRef<HTMLInputElement>(null);

  const handleSealImageUpload = async (
    kind: 'signature' | 'stamp',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!canEditCompanyProfile) {
      setProfileErrorMsg('Your current role has view-only access to Company Settings.');
      return;
    }
    if (!file.type.startsWith('image/')) {
      setProfileErrorMsg('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    const setUploading = kind === 'signature' ? setIsUploadingSig : setIsUploadingStamp;
    setUploading(true);
    setProfileErrorMsg(null);
    try {
      const dataUrl = await compressLogoImage(file, kind === 'signature' ? 500 : 360, kind === 'signature' ? 200 : 360);
      const patch =
        kind === 'signature'
          ? { companySignatureDataUrl: dataUrl }
          : { companyStampDataUrl: dataUrl };
      const res = await updateCompanyProfile(patch);
      setProfileForm(prev => ({ ...prev, ...patch }));
      if (res.savedToCloud) {
        setProfileSuccessMsg(`✓ Company ${kind} uploaded and synced.`);
        setTimeout(() => setProfileSuccessMsg(null), 4000);
      } else {
        setProfileErrorMsg(`Not synced — ${res.error || 'Check permissions/connection'}.`);
      }
    } catch (err: any) {
      setProfileErrorMsg(`Failed processing ${kind} image: ${err?.message || 'Unknown error'}`);
    } finally {
      setUploading(false);
      if (kind === 'signature' && sigInputRef.current) sigInputRef.current.value = '';
      if (kind === 'stamp' && stampInputRef.current) stampInputRef.current.value = '';
    }
  };

  // Sync profileForm whenever company updates (from cloud or another tab), unless actively editing
  React.useEffect(() => {
    if (company && !isProfileDirtyRef.current) {
      setProfileForm(company);
      setArabicManuallyEdited(false);
      if (company.logoUrl !== undefined) {
        setUrlInput(company.logoUrl || '');
      }
    }
  }, [company]);

  const handleLogoFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!canEditCompanyProfile) {
      setLogoErrorMsg('Your current role has view-only access to Company Settings.');
      return;
    }

    if (!file.type.startsWith('image/')) {
      setLogoErrorMsg('Please select a valid image file (PNG, JPG, SVG, WebP).');
      return;
    }

    setIsUploadingLogo(true);
    setLogoErrorMsg(null);
    setLogoSuccessMsg(null);

    try {
      // Compress and optimize to crisp web dimensions under 60KB
      const compressedDataUrl = await compressLogoImage(file, 400, 400);

      // Instantly persist and broadcast in real-time across all views and devices
      const res = await updateCompanyProfile({
        logo: compressedDataUrl,
        logoUrl: ''
      });

      setProfileForm(prev => ({
        ...prev,
        logo: compressedDataUrl,
        logoUrl: ''
      }));

      if (res.savedToCloud) {
        setLogoSuccessMsg(`✓ Corporate logo "${file.name}" uploaded and synchronized in real time across Navbar, Reports, and all modules!`);
        setTimeout(() => setLogoSuccessMsg(null), 5000);
      } else {
        setLogoErrorMsg(`Logo updated locally, but Cloud Database sync failed (${res.error || 'Check permissions/connection'}).`);
      }
    } catch (err: any) {
      setLogoErrorMsg(`Failed processing logo image: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsUploadingLogo(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleResetLogo = async () => {
    if (!canEditCompanyProfile) {
      setLogoErrorMsg('Your current role has view-only access to Company Settings.');
      return;
    }
    setLogoErrorMsg(null);
    const res = await updateCompanyProfile({
      logo: '',
      logoUrl: ''
    });
    setProfileForm(prev => ({
      ...prev,
      logo: '',
      logoUrl: ''
    }));
    setUrlInput('');
    if (res.savedToCloud) {
      setLogoSuccessMsg(`✓ Reset to standard official ${company?.name || DEFAULT_COMPANY_NAME_EN} corporate crest across all modules.`);
      setTimeout(() => setLogoSuccessMsg(null), 5000);
    } else {
      setLogoErrorMsg(`Logo reset locally, but Cloud Database sync failed (${res.error || 'Check permissions/connection'}).`);
    }
  };

  const handleApplyLogoUrl = async () => {
    if (!urlInput.trim()) return;
    if (!canEditCompanyProfile) {
      setLogoErrorMsg('Your current role has view-only access to Company Settings.');
      return;
    }
    setLogoErrorMsg(null);
    const res = await updateCompanyProfile({
      logo: '',
      logoUrl: urlInput.trim()
    });
    setProfileForm(prev => ({
      ...prev,
      logo: '',
      logoUrl: urlInput.trim()
    }));
    if (res.savedToCloud) {
      setLogoSuccessMsg('✓ Remote logo URL applied and synchronized in real time across all modules.');
      setTimeout(() => setLogoSuccessMsg(null), 5000);
    } else {
      setLogoErrorMsg(`Logo URL applied locally, but Cloud Database sync failed (${res.error || 'Check permissions/connection'}).`);
    }
  };

  // New dept form
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');

  // New project form
  const [newProjName, setNewProjName] = useState('');
  const [newProjCode, setNewProjCode] = useState('');
  const [newProjClient, setNewProjClient] = useState('');
  const [newProjLocation, setNewProjLocation] = useState('');
  const [newProjStatus, setNewProjStatus] = useState<'Active' | 'Completed' | 'Upcoming'>('Active');
  const [newProjStartDate, setNewProjStartDate] = useState(() => `${getQatarTodayISO().slice(0, 7)}-01`);

  // New location form
  const [newLocName, setNewLocName] = useState('');
  const [newLocAddress, setNewLocAddress] = useState('');
  const [newLocType, setNewLocType] = useState<'Head Office' | 'Site' | 'Workshop / Yard' | 'Camp'>('Site');

  // New desig form
  const [newDesigTitle, setNewDesigTitle] = useState('');
  const [newDesigDept, setNewDesigDept] = useState(departments[0]?.name || 'Operations Division');

  // New branch form
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchLocation, setNewBranchLocation] = useState('');
  const [newBranchPhone, setNewBranchPhone] = useState('');

  // New holiday form
  const [newHolidayTitle, setNewHolidayTitle] = useState('');
  const [newHolidayTitleArabic, setNewHolidayTitleArabic] = useState('');
  const [newHolidayStart, setNewHolidayStart] = useState('2026-06-01');
  const [newHolidayEnd, setNewHolidayEnd] = useState('2026-06-03');
  const [newHolidayDays, setNewHolidayDays] = useState(3);
  const [newHolidayNotes, setNewHolidayNotes] = useState('');

  // Biometric form local state
  const [bioForm, setBioForm] = useState(biometricSettings);

  const handleSaveBioSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateBiometricSettings(bioForm);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCompanyProfile) {
      setProfileErrorMsg('Your current role has view-only access to Company Settings.');
      return;
    }
    const trimmedName = (profileForm.name || '').trim();
    if (!trimmedName) {
      setProfileSuccessMsg(null);
      setProfileErrorMsg('Company Name (English) cannot be blank.');
      return;
    }

    setIsSavingProfile(true);
    setProfileErrorMsg(null);
    setProfileSuccessMsg(null);

    try {
      const resolvedArabic =
        !arabicManuallyEdited && trimmedName !== (company?.name || '').trim()
          ? translateCompanyNameToArabic(trimmedName)
          : (profileForm.nameArabic || '').trim() || translateCompanyNameToArabic(trimmedName);

      const nextForm = {
        ...profileForm,
        name: trimmedName,
        nameArabic: resolvedArabic,
        crNumber: (profileForm.crNumber || '').trim(),
        taxNumber: (profileForm.taxNumber || '').trim(),
        address: (profileForm.address || '').trim(),
        email: (profileForm.email || '').trim(),
        phone: (profileForm.phone || '').trim(),
      };

      const res = await updateCompanyProfile(nextForm);
      isProfileDirtyRef.current = false;
      setProfileForm(res.company);
      setIsProfileDirty(false);
      setArabicManuallyEdited(false);

      if (res.savedToCloud) {
        setProfileSuccessMsg(
          '✓ Company Name, Arabic Name, HR records, Cost Centres, and Accounting Chart of Accounts saved to Cloud and synchronized across all modules!'
        );
        setTimeout(() => setProfileSuccessMsg(null), 6000);
      } else {
        setProfileErrorMsg(
          `Updated locally across open modules, but Cloud Database save failed: ${res.error || 'Please check permissions or connection.'}`
        );
      }
    } catch (err: any) {
      setProfileErrorMsg(`Failed saving company profile: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleAddDept = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeptName.trim() || !newDeptCode.trim()) return;
    addDepartment({ name: newDeptName, code: newDeptCode });
    setNewDeptName('');
    setNewDeptCode('');
  };

  const handleAddProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim() || !newProjCode.trim()) return;
    const todayIso = getQatarTodayISO();
    addProject({
      name: newProjName.trim(),
      code: newProjCode.trim().toUpperCase(),
      client: newProjClient.trim() || 'Internal / Client',
      location: newProjLocation.trim() || 'Doha',
      status: newProjStatus,
      startDate: newProjStartDate || `${todayIso.slice(0, 7)}-01`,
      createdAt: todayIso
    });
    setNewProjName('');
    setNewProjCode('');
    setNewProjClient('');
    setNewProjLocation('');
  };

  const handleAddWorkLocation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocName.trim()) return;
    addWorkLocation({
      name: newLocName.trim(),
      address: newLocAddress.trim() || 'State of Qatar',
      type: newLocType
    });
    setNewLocName('');
    setNewLocAddress('');
  };

  const handleAddDesig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDesigTitle.trim()) return;
    addDesignation(newDesigTitle, newDesigDept);
    setNewDesigTitle('');
  };

  const handleAddBranch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim()) return;
    addBranch({ name: newBranchName, location: newBranchLocation, phone: newBranchPhone, isMain: false });
    setNewBranchName('');
    setNewBranchLocation('');
    setNewBranchPhone('');
  };

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolidayTitle.trim()) return;
    addHoliday({
      title: newHolidayTitle,
      titleArabic: newHolidayTitleArabic,
      startDate: newHolidayStart,
      endDate: newHolidayEnd,
      daysCount: newHolidayDays,
      isMandatory: true,
      notes: newHolidayNotes
    });
    setNewHolidayTitle('');
    setNewHolidayTitleArabic('');
    setNewHolidayNotes('');
  };

  return (
    <div className="space-y-6">
      
      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <CompanyLogo className="w-14 h-14" size={56} />
          <div>
            <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <Building2 className="w-4 h-4" />
              <span>Company Master Settings</span>
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight">{company.name} Settings</h1>
            <p className="text-xs text-slate-400 mt-1">
              Manage company profile, commercial registration (CR), departments, designations, branches, and Qatar public holiday calendar.
            </p>
          </div>
        </div>

        {/* Admin Action: Export All Data (JSON) */}
        {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
          <button
            type="button"
            onClick={handleExportAllData}
            className="flex items-center space-x-2 px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white rounded-xl text-xs font-bold shadow-md shadow-cyan-950/40 transition shrink-0 cursor-pointer"
            title="Download full JSON backup of all organizational settings and employee records"
          >
            <Download className="w-4 h-4" />
            <span>Export all data (JSON)</span>
          </button>
        )}
      </div>

      {/* Tabs Navigation (Home Menu Style) */}
      <div className="bg-slate-900/80 p-1.5 rounded-2xl border border-slate-800/90 backdrop-blur-xl flex flex-wrap items-center gap-1.5 shadow-lg">
        {[
          { id: 'profile', label: 'Company Profile & CR', icon: Building2 },
          { id: 'departments', label: 'Departments & Cost Centers', icon: Layers },
          { id: 'projects', label: 'Projects Registry', icon: Briefcase },
          { id: 'locations', label: 'Work & Site Locations', icon: MapPin },
          { id: 'designations', label: 'Designations & Grades', icon: Sparkles },
          { id: 'branches', label: 'Branches', icon: Building2 },
          { id: 'holidays', label: 'Qatar Holiday Calendar', icon: CalendarDays },
          { id: 'attendance', label: 'Attendance & Biometrics', icon: Fingerprint },
          ...(canManageExternalUsers ? [{ id: 'users', label: 'External User Logins', icon: UserPlus }] : []),
          ...(canAccessSmtp ? [{ id: 'smtp', label: 'Email / SMTP Settings', icon: Mail }] : []),
          ...(currentRole === 'Super Admin' || currentRole === 'HR Admin' ? [{ id: 'workflows', label: 'Approval Workflow Settings', icon: ShieldCheck }] : []),
          { id: 'themes', label: 'Themes & Visual Style', icon: Palette },
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs whitespace-nowrap transition-all duration-200 ${
                isActive
                  ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 transition-colors ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: COMPANY PROFILE & LOGO */}
      {activeTab === 'profile' && (
        <div className="space-y-6">

          {/* Feedback Banners */}
          {logoSuccessMsg && (
            <div className="p-3.5 bg-emerald-950/60 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs flex items-center space-x-2 animate-fade-in shadow-lg">
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="font-medium">{logoSuccessMsg}</span>
            </div>
          )}

          {logoErrorMsg && (
            <div className="p-3.5 bg-rose-950/60 border border-rose-500/40 rounded-xl text-rose-200 text-xs flex items-center space-x-2 animate-fade-in shadow-lg">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="font-medium">{logoErrorMsg}</span>
            </div>
          )}

          {profileSuccessMsg && (
            <div className="p-3.5 bg-cyan-950/60 border border-cyan-500/40 rounded-xl text-cyan-200 text-xs flex items-center space-x-2 animate-fade-in shadow-lg">
              <CheckCircle className="w-4 h-4 text-cyan-400 shrink-0" />
              <span className="font-medium">{profileSuccessMsg}</span>
            </div>
          )}

          {profileErrorMsg && (
            <div className="p-3.5 bg-rose-950/60 border border-rose-500/40 rounded-xl text-rose-200 text-xs flex items-center space-x-2 animate-fade-in shadow-lg">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="font-medium">{profileErrorMsg}</span>
            </div>
          )}

          {/* DEDICATED COMPANY LOGO & CORPORATE BRANDING CARD */}
          <div className="bg-slate-900 border border-purple-500/30 rounded-2xl p-6 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-purple-500/5 rounded-full blur-3xl pointer-events-none" />

            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 rounded-xl bg-purple-950/70 border border-purple-500/40 text-purple-400">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                    <span>Company Logo & Corporate Identity</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/40">
                      Live Multi-Module Sync
                    </span>
                  </h2>
                  <p className="text-xs text-slate-400">
                    Upload your high-res corporate crest. Automatically syncs in real-time across Navbar, Document Vault, Reports, and Payslips.
                  </p>
                </div>
              </div>

              {canEditCompanyProfile && (
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setShowBrandingModal(true)}
                    className="bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/40 px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                    <span>Branding Studio & Preview</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Logo Preview Card */}
              <div className="lg:col-span-4 flex items-center space-x-4 bg-slate-950/60 border border-slate-800/80 p-4 rounded-xl">
                <div className="p-1 bg-white rounded-2xl shadow-md border border-slate-700/80 shrink-0">
                  <CompanyLogo className="w-20 h-20" size={80} shape="rounded" />
                </div>
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-slate-200">
                    {company?.logo || company?.logoUrl ? 'Custom Corporate Logo' : 'Official Vector Crest (Default)'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {company?.logo ? 'Active in Memory & Cloud' : company?.logoUrl ? 'Hosted URL Active' : 'Official Corporate Standard'}
                  </div>
                  <div className="inline-flex items-center space-x-1 text-[10px] font-mono text-emerald-400 bg-emerald-950/50 px-2 py-0.5 rounded-md border border-emerald-500/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>Realtime Sync Ready</span>
                  </div>
                </div>
              </div>

              {/* Upload & Actions */}
              <div className="lg:col-span-8 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml,image/webp"
                    onChange={handleLogoFileSelect}
                    className="hidden"
                    id="company-settings-logo-input"
                  />
                  <label
                    htmlFor="company-settings-logo-input"
                    className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold px-4 py-2 rounded-xl text-xs transition flex items-center space-x-2 shadow-lg shadow-purple-950/50 cursor-pointer"
                  >
                    {isUploadingLogo ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-purple-200" />
                        <span>Optimizing & Syncing...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 text-purple-200" />
                        <span>Upload New Logo (PNG / JPG / SVG)</span>
                      </>
                    )}
                  </label>

                  {(company?.logo || company?.logoUrl) && (
                    <button
                      type="button"
                      onClick={handleResetLogo}
                      className="bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-medium px-3 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 cursor-pointer"
                      title="Reset to default official corporate crest"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                      <span>Reset to Official Crest</span>
                    </button>
                  )}
                </div>

                {/* Direct Image URL fallback */}
                <div className="flex items-center space-x-2 pt-1">
                  <input
                    type="url"
                    placeholder="Or enter direct HTTPS Logo URL (e.g. https://yourdomain.com/logo.png)"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    className="flex-1 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
                  />
                  <button
                    type="button"
                    onClick={handleApplyLogoUrl}
                    disabled={!urlInput.trim()}
                    className="bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer"
                  >
                    Apply URL
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Commercial Registration & Official Details Form */}
          <form noValidate onSubmit={handleSaveProfile} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                  Commercial Registration & Official Details
                </h2>
                {!canEditCompanyProfile && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">
                    View Only
                  </span>
                )}
              </div>
              <div className="flex items-center space-x-2">
                {canEditCompanyProfile && (
                  <button
                    type="submit"
                    disabled={isSavingProfile}
                    className="bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow cursor-pointer"
                  >
                    {isSavingProfile ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4" />
                        <span>Save Profile</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Company Name (English)</label>
              <input
                type="text"
                disabled={!canEditCompanyProfile}
                value={profileForm.name || ''}
                onChange={e => {
                  const nextName = e.target.value;
                  setIsProfileDirty(true);
                  setProfileErrorMsg(null);
                  setProfileForm(prev => ({
                    ...prev,
                    name: nextName,
                    ...(arabicManuallyEdited ? {} : { nameArabic: translateCompanyNameToArabic(nextName) }),
                  }));
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-slate-400 font-medium">Company Name (Arabic)</label>
                {canEditCompanyProfile && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileDirty(true);
                      setArabicManuallyEdited(false);
                      setProfileForm(prev => ({
                        ...prev,
                        nameArabic: translateCompanyNameToArabic(prev.name || DEFAULT_COMPANY_NAME_EN),
                      }));
                    }}
                    className="text-[10px] text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer"
                    title="Auto-generate Arabic company name from English name"
                  >
                    Auto-sync Arabic
                  </button>
                )}
              </div>
              <input
                type="text"
                dir="rtl"
                disabled={!canEditCompanyProfile}
                value={profileForm.nameArabic || ''}
                onChange={e => {
                  setIsProfileDirty(true);
                  setArabicManuallyEdited(true);
                  setProfileErrorMsg(null);
                  setProfileForm(prev => ({ ...prev, nameArabic: e.target.value }));
                }}
                placeholder={DEFAULT_COMPANY_NAME_AR}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-right focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Qatar C.R. Number (MOCI)</label>
              <input
                type="text"
                disabled={!canEditCompanyProfile}
                value={profileForm.crNumber || ''}
                onChange={e => {
                  setIsProfileDirty(true);
                  setProfileForm(prev => ({ ...prev, crNumber: e.target.value }));
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Tax Card Number (GTA)</label>
              <input
                type="text"
                disabled={!canEditCompanyProfile}
                value={profileForm.taxNumber || ''}
                onChange={e => {
                  setIsProfileDirty(true);
                  setProfileForm(prev => ({ ...prev, taxNumber: e.target.value }));
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-slate-400 mb-1 font-medium">Registered Address (Zone / Street / Building)</label>
              <input
                type="text"
                disabled={!canEditCompanyProfile}
                value={profileForm.address || ''}
                onChange={e => {
                  setIsProfileDirty(true);
                  setProfileForm(prev => ({ ...prev, address: e.target.value }));
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Official Email</label>
              <input
                type="text"
                disabled={!canEditCompanyProfile}
                value={profileForm.email || ''}
                onChange={e => {
                  setIsProfileDirty(true);
                  setProfileForm(prev => ({ ...prev, email: e.target.value }));
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Main Phone Line</label>
              <input
                type="text"
                disabled={!canEditCompanyProfile}
                value={profileForm.phone || ''}
                onChange={e => {
                  setIsProfileDirty(true);
                  setProfileForm(prev => ({ ...prev, phone: e.target.value }));
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Fiscal Year Start Month (Asset &amp; Financial Reporting)</label>
              <select
                disabled={!canEditCompanyProfile}
                value={profileForm.fiscalYearStartMonth ?? 1}
                onChange={e => {
                  setIsProfileDirty(true);
                  setProfileForm(prev => ({ ...prev, fiscalYearStartMonth: Number(e.target.value) }));
                }}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50 disabled:opacity-60"
              >
                <option value={1}>January (Jan 1 – Dec 31 Standard Qatar FY)</option>
                <option value={2}>February</option>
                <option value={3}>March</option>
                <option value={4}>April (Apr 1 – Mar 31)</option>
                <option value={5}>May</option>
                <option value={6}>June</option>
                <option value={7}>July (Jul 1 – Jun 30)</option>
                <option value={8}>August</option>
                <option value={9}>September</option>
                <option value={10}>October (Oct 1 – Sep 30)</option>
                <option value={11}>November</option>
                <option value={12}>December</option>
              </select>
            </div>

            {/* Invoice Remittance, Authorized Signatory & Stamp (Used on Approved Invoices Only) */}
            <div className="md:col-span-2 mt-2 p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Invoice Remittance, Authorized Signatory &amp; Stamp
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Used strictly in Monthly Invoice print, PDF, and Excel exports. Digital signature and stamp print only on approved/issued/paid invoices when enabled.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Bank Name</label>
                  <input
                    type="text"
                    disabled={!canEditCompanyProfile}
                    value={profileForm.bankName || ''}
                    onChange={e => {
                      setIsProfileDirty(true);
                      setProfileForm(prev => ({ ...prev, bankName: e.target.value }));
                    }}
                    placeholder="e.g. Qatar National Bank (QNB)"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Bank Account Name</label>
                  <input
                    type="text"
                    disabled={!canEditCompanyProfile}
                    value={profileForm.bankAccountName || ''}
                    onChange={e => {
                      setIsProfileDirty(true);
                      setProfileForm(prev => ({ ...prev, bankAccountName: e.target.value }));
                    }}
                    placeholder={profileForm.name || 'Company legal name'}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Account Number (QAR)</label>
                  <input
                    type="text"
                    disabled={!canEditCompanyProfile}
                    value={profileForm.bankAccountNumber || ''}
                    onChange={e => {
                      setIsProfileDirty(true);
                      setProfileForm(prev => ({ ...prev, bankAccountNumber: e.target.value }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">IBAN</label>
                  <input
                    type="text"
                    disabled={!canEditCompanyProfile}
                    value={profileForm.iban || ''}
                    onChange={e => {
                      setIsProfileDirty(true);
                      setProfileForm(prev => ({ ...prev, iban: e.target.value }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">SWIFT / BIC Code</label>
                  <input
                    type="text"
                    disabled={!canEditCompanyProfile}
                    value={profileForm.swiftCode || ''}
                    onChange={e => {
                      setIsProfileDirty(true);
                      setProfileForm(prev => ({ ...prev, swiftCode: e.target.value }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">P.O. Box</label>
                  <input
                    type="text"
                    disabled={!canEditCompanyProfile}
                    value={profileForm.pobox || ''}
                    onChange={e => {
                      setIsProfileDirty(true);
                      setProfileForm(prev => ({ ...prev, pobox: e.target.value }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Authorized Signatory Name</label>
                  <input
                    type="text"
                    disabled={!canEditCompanyProfile}
                    value={profileForm.authorizedSignatoryName || ''}
                    onChange={e => {
                      setIsProfileDirty(true);
                      setProfileForm(prev => ({ ...prev, authorizedSignatoryName: e.target.value }));
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Authorized Signatory Title</label>
                  <input
                    type="text"
                    disabled={!canEditCompanyProfile}
                    value={profileForm.authorizedSignatoryTitle || ''}
                    onChange={e => {
                      setIsProfileDirty(true);
                      setProfileForm(prev => ({ ...prev, authorizedSignatoryTitle: e.target.value }));
                    }}
                    placeholder="e.g. General Manager"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                {/* Signature Upload & Toggle */}
                <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">Company Authorized Signature</span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-amber-300 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEditCompanyProfile}
                        checked={Boolean(profileForm.printSignatureOnApprovedInvoices)}
                        onChange={e => {
                          setIsProfileDirty(true);
                          setProfileForm(prev => ({ ...prev, printSignatureOnApprovedInvoices: e.target.checked }));
                        }}
                      />
                      Print on approved invoices
                    </label>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="h-14 w-36 rounded-lg bg-white border border-slate-700 flex items-center justify-center overflow-hidden p-1">
                      {profileForm.companySignatureDataUrl ? (
                        <img
                          src={profileForm.companySignatureDataUrl}
                          alt="Company Signature"
                          className="max-h-12 max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">No signature uploaded</span>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <input
                        ref={sigInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        id="company-sig-upload"
                        onChange={e => handleSealImageUpload('signature', e)}
                      />
                      <label
                        htmlFor="company-sig-upload"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {isUploadingSig ? 'Uploading...' : 'Upload Signature'}
                      </label>
                      {profileForm.companySignatureDataUrl && canEditCompanyProfile && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateCompanyProfile({ companySignatureDataUrl: '' });
                            setProfileForm(prev => ({ ...prev, companySignatureDataUrl: '' }));
                          }}
                          className="text-left text-[10px] text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          Remove signature
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Stamp Upload & Toggle */}
                <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">Company Official Stamp</span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-amber-300 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canEditCompanyProfile}
                        checked={Boolean(profileForm.printStampOnApprovedInvoices)}
                        onChange={e => {
                          setIsProfileDirty(true);
                          setProfileForm(prev => ({ ...prev, printStampOnApprovedInvoices: e.target.checked }));
                        }}
                      />
                      Print on approved invoices
                    </label>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="h-14 w-24 rounded-lg bg-white border border-slate-700 flex items-center justify-center overflow-hidden p-1">
                      {profileForm.companyStampDataUrl ? (
                        <img
                          src={profileForm.companyStampDataUrl}
                          alt="Company Stamp"
                          className="max-h-12 max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-[10px] text-slate-400">No stamp</span>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <input
                        ref={stampInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        id="company-stamp-upload"
                        onChange={e => handleSealImageUpload('stamp', e)}
                      />
                      <label
                        htmlFor="company-stamp-upload"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        {isUploadingStamp ? 'Uploading...' : 'Upload Stamp'}
                      </label>
                      {profileForm.companyStampDataUrl && canEditCompanyProfile && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateCompanyProfile({ companyStampDataUrl: '' });
                            setProfileForm(prev => ({ ...prev, companyStampDataUrl: '' }));
                          }}
                          className="text-left text-[10px] text-rose-400 hover:text-rose-300 cursor-pointer"
                        >
                          Remove stamp
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Organization License & Active Capacity Card */}
            <div className="md:col-span-2 mt-2 p-4 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center space-x-3">
                <div className="p-2.5 rounded-xl bg-cyan-950/70 border border-cyan-500/40 text-cyan-400">
                  <Gauge className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-bold text-white uppercase tracking-wider">Enterprise License Tier:</span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
                      {company.tierName || 'Enterprise Unlimited Tier'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Tenant ID: <span className="font-mono text-cyan-300">{company.tenantId || 'anupom_trading'}</span> • Active Quota: <span className="text-emerald-300 font-semibold">{employees.filter(isEmployeeActiveStatus).length} Active Employees</span> ({company.is_unlimited || company.max_employee_limit === -1 ? 'Unlimited Tier' : `Limit: ${company.max_employee_limit}`})
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800">
                Managed under <span className="text-cyan-400 font-semibold">Super Admin RBAC &amp; Licensing</span>
              </div>
            </div>
          </div>
        </form>
        </div>
      )}

      {/* TAB 2: DEPARTMENTS & COST CENTERS */}
      {activeTab === 'departments' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <form onSubmit={handleAddDept} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-1.5">
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Add Department / Project</span>
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Department Name</label>
                <input
                  type="text"
                  placeholder="e.g. Procurement & Trading"
                  value={newDeptName}
                  onChange={e => setNewDeptName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Cost Center Code</label>
                <input
                  type="text"
                  placeholder="e.g. LOG-03"
                  value={newDeptCode}
                  onChange={e => setNewDeptCode(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs transition shadow"
              >
                Add Department
              </button>
            </div>
          </form>

          <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider">
              Active Company Departments ({departments.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3">Cost Code</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {departments.map(d => (
                    <tr key={d.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-2.5 px-3 font-semibold text-slate-100">{d.name}</td>
                      <td className="py-2.5 px-3 font-mono text-amber-400">{d.code}</td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          onClick={() => deleteDepartment(d.id)}
                          className="p-1 hover:bg-red-500/20 text-red-400 rounded transition"
                          title="Delete Department"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PROJECTS REGISTRY */}
      {activeTab === 'projects' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <form onSubmit={handleAddProject} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-1.5">
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Add Company Project</span>
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Project Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Ras Laffan Tank Farm Fireproofing"
                  value={newProjName}
                  onChange={e => setNewProjName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Project Code *</label>
                <input
                  type="text"
                  placeholder="e.g. RLIC-2026"
                  value={newProjCode}
                  onChange={e => setNewProjCode(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Client / Main Contractor</label>
                <input
                  type="text"
                  placeholder="e.g. QatarEnergy / Technip"
                  value={newProjClient}
                  onChange={e => setNewProjClient(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Site Location</label>
                <input
                  type="text"
                  placeholder="e.g. Ras Laffan Industrial City"
                  value={newProjLocation}
                  onChange={e => setNewProjLocation(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Status</label>
                <select
                  value={newProjStatus}
                  onChange={e => setNewProjStatus(e.target.value as any)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Upcoming">Upcoming</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Project Start / Effective Month</label>
                <input
                  type="date"
                  value={newProjStartDate}
                  onChange={e => setNewProjStartDate(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Project expenses only accrue from this start month onward.
                </p>
              </div>

              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs transition shadow"
              >
                Add Project
              </button>
            </div>
          </form>

          <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-white uppercase tracking-wider">
                Registered Projects ({projects.length})
              </h2>
              <span className="text-[11px] text-amber-300/80">
                Start Date governs from which month payroll &amp; expense reports attribute staff to each project.
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Code</th>
                    <th className="py-2.5 px-3">Project Name</th>
                    <th className="py-2.5 px-3">Client</th>
                    <th className="py-2.5 px-3">Location</th>
                    <th className="py-2.5 px-3">Start Date</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {projects.map(p => (
                    <tr key={p.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{p.code}</td>
                      <td className="py-2.5 px-3 font-semibold text-slate-100">{p.name}</td>
                      <td className="py-2.5 px-3 text-slate-400">{p.client}</td>
                      <td className="py-2.5 px-3 text-slate-400">{p.location}</td>
                      <td className="py-2.5 px-3">
                        <input
                          type="date"
                          value={p.startDate || inferProjectStartDateIso(p) || ''}
                          onChange={e => updateProject(p.id, { startDate: e.target.value || undefined })}
                          title="Expenses for this project start from this date/month"
                          className="bg-slate-950/70 border border-slate-700/80 rounded-lg px-2 py-1 text-[11px] font-mono text-amber-200 focus:outline-none focus:border-amber-500"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          onClick={() => deleteProject(p.id)}
                          className="p-1 hover:bg-red-500/20 text-red-400 rounded transition"
                          title="Delete Project"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: WORK & SITE LOCATIONS */}
      {activeTab === 'locations' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <form onSubmit={handleAddWorkLocation} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-1.5">
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Add Work Location</span>
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Location Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Shahaniya Staff Camp 14"
                  value={newLocName}
                  onChange={e => setNewLocName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Type *</label>
                <select
                  value={newLocType}
                  onChange={e => setNewLocType(e.target.value as any)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                >
                  <option value="Head Office">Head Office</option>
                  <option value="Site">Site</option>
                  <option value="Workshop / Yard">Workshop / Yard</option>
                  <option value="Camp">Camp / Staff Housing</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Address / Details</label>
                <input
                  type="text"
                  placeholder="e.g. Birkat Al Awamer Logistics Zone"
                  value={newLocAddress}
                  onChange={e => setNewLocAddress(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs transition shadow"
              >
                Add Location
              </button>
            </div>
          </form>

          <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider">
              Configured Locations ({workLocations.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Location Name</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Address</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {workLocations.map(l => (
                    <tr key={l.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-2.5 px-3 font-semibold text-slate-100">{l.name}</td>
                      <td className="py-2.5 px-3 text-amber-400">{l.type}</td>
                      <td className="py-2.5 px-3 text-slate-400">{l.address}</td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          onClick={() => deleteWorkLocation(l.id)}
                          className="p-1 hover:bg-red-500/20 text-red-400 rounded transition"
                          title="Delete Location"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: DESIGNATIONS */}
      {activeTab === 'designations' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <form onSubmit={handleAddDesig} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-1.5">
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Add Job Designation</span>
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Designation Title</label>
                <input
                  type="text"
                  placeholder="e.g. Safety Inspector"
                  value={newDesigTitle}
                  onChange={e => setNewDesigTitle(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Assign Department</label>
                <select
                  value={newDesigDept}
                  onChange={e => setNewDesigDept(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs transition shadow"
              >
                Add Designation
              </button>
            </div>
          </form>

          <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider">
              Configured Designations ({designations.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Designation Title</th>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {designations.map(des => (
                    <tr key={des.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-2.5 px-3 font-semibold text-slate-100">{des.title}</td>
                      <td className="py-2.5 px-3 text-slate-400">{des.department}</td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          onClick={() => deleteDesignation(des.id)}
                          className="p-1 hover:bg-red-500/20 text-red-400 rounded transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BRANCHES & LOCATIONS */}
      {activeTab === 'branches' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <form onSubmit={handleAddBranch} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-1.5">
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Add Branch / Yard Location</span>
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Branch / Site Name</label>
                <input
                  type="text"
                  placeholder="e.g. Mesaieed Camp"
                  value={newBranchName}
                  onChange={e => setNewBranchName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Location Address</label>
                <input
                  type="text"
                  placeholder="e.g. Mesaieed Industrial Area"
                  value={newBranchLocation}
                  onChange={e => setNewBranchLocation(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Contact Phone</label>
                <input
                  type="text"
                  placeholder="+974 4400 0000"
                  value={newBranchPhone}
                  onChange={e => setNewBranchPhone(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs transition shadow"
              >
                Add Branch
              </button>
            </div>
          </form>

          <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider">
              Company Branches & Project Locations ({branches.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {branches.map(b => (
                <div key={b.id} className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-200 text-xs">{b.name}</span>
                    {b.isMain && (
                      <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded text-[10px] font-semibold">
                        HQ Main
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 flex items-center space-x-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-500" />
                    <span>{b.location}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono">{b.phone}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: QATAR PUBLIC HOLIDAY CALENDAR */}
      {activeTab === 'holidays' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          
          <form onSubmit={handleAddHoliday} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-1.5">
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Add Qatar Public Holiday</span>
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Holiday Title (English)</label>
                <input
                  type="text"
                  placeholder="e.g. Eid al-Adha"
                  value={newHolidayTitle}
                  onChange={e => setNewHolidayTitle(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Holiday Title (Arabic)</label>
                <input
                  type="text"
                  placeholder="عطلة رسمية"
                  value={newHolidayTitleArabic}
                  onChange={e => setNewHolidayTitleArabic(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Start Date</label>
                  <input
                    type="date"
                    value={newHolidayStart}
                    onChange={e => setNewHolidayStart(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100 font-mono focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">End Date</label>
                  <input
                    type="date"
                    value={newHolidayEnd}
                    onChange={e => setNewHolidayEnd(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-100 font-mono focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Paid Days Count</label>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={newHolidayDays}
                  onChange={e => setNewHolidayDays(parseInt(e.target.value))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Notes / Labour Law Ref</label>
                <input
                  type="text"
                  placeholder="e.g. Paid official statutory holiday"
                  value={newHolidayNotes}
                  onChange={e => setNewHolidayNotes(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2 rounded-xl text-xs transition shadow"
              >
                Add Holiday
              </button>
            </div>
          </form>

          <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-xs font-bold text-white uppercase tracking-wider">
                Editable Qatar Annual Public Holidays Schedule ({holidays.length})
              </h2>
              <span className="text-[11px] text-amber-400 font-medium">
                Auto-extends annual leave if overlapping
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/60 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Holiday Title</th>
                    <th className="py-2.5 px-3">Arabic Title</th>
                    <th className="py-2.5 px-3">Dates</th>
                    <th className="py-2.5 px-3">Duration</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {holidays.map(h => (
                    <tr key={h.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-2.5 px-3 font-semibold text-slate-100">
                        {h.title}
                        {h.notes && <p className="text-[10px] text-slate-500 font-normal">{h.notes}</p>}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-amber-300/80">{h.titleArabic}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-300">
                        {h.startDate} to {h.endDate}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          {h.daysCount} Paid Day{h.daysCount > 1 ? 's' : ''}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          onClick={() => deleteHoliday(h.id)}
                          className="p-1 hover:bg-red-500/20 text-red-400 rounded transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* TAB 8: ATTENDANCE & BIOMETRIC SETTINGS */}
      {activeTab === 'attendance' && (
        <form onSubmit={handleSaveBioSettings} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                <Fingerprint className="w-4 h-4 text-purple-400" />
                <span>Biometric Hardware Synchronization & Attendance Gateway</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Configure auto-sync for ZKTeco, Hikvision, and Suprema terminals. Synced logs automatically carry biometric verification signatures.
              </p>
            </div>
            <button
              type="submit"
              className="bg-purple-600 hover:bg-purple-500 text-white px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
            >
              <Save className="w-4 h-4" />
              <span>Save Biometric Settings</span>
            </button>
          </div>

          {/* Toggle Switch Panel */}
          <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <span className="text-base font-bold text-white">Enable Biometric Auto-Sync</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  bioForm.enabled ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'
                }`}>
                  {bioForm.enabled ? 'SYNC ENABLED' : 'SYNC DISABLED'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                When active, biometric attendance punches from connected gate turnstiles and site terminals will automatically push into the Attendance Log.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                const updated = !bioForm.enabled;
                setBioForm({ ...bioForm, enabled: updated });
                toggleBiometricSync(updated);
              }}
              className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                bioForm.enabled ? 'bg-purple-600' : 'bg-slate-800'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                  bioForm.enabled ? 'translate-x-7' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Device Settings Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Device Brand / Gateway Standard</label>
              <select
                value={bioForm.deviceBrand || ''}
                onChange={e => setBioForm({ ...bioForm, deviceBrand: e.target.value as any })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white font-medium focus:outline-none"
              >
                <option value="ZKTeco ADMS">ZKTeco ADMS Push Protocol</option>
                <option value="Hikvision ISUP">Hikvision ISUP / ISAPI</option>
                <option value="Suprema BioStar">Suprema BioStar 2 Web API</option>
                <option value="Generic UDP/TCP">Generic TCP/UDP Socket Listener</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Auto-Sync Frequency</label>
              <select
                value={bioForm.syncFrequency || ''}
                onChange={e => setBioForm({ ...bioForm, syncFrequency: e.target.value as any })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white font-medium focus:outline-none"
              >
                <option value="Real-Time Push">Real-Time Webhook Push</option>
                <option value="15 Minutes">Every 15 Minutes</option>
                <option value="Hourly">Hourly Polling</option>
                <option value="Daily Shift End">Daily Shift End (23:50)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Primary Device IP / Domain</label>
              <input
                type="text"
                value={bioForm.deviceIp || ''}
                onChange={e => setBioForm({ ...bioForm, deviceIp: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-amber-300 font-mono font-bold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Communication Port</label>
              <input
                type="text"
                value={bioForm.devicePort || ''}
                onChange={e => setBioForm({ ...bioForm, devicePort: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-amber-300 font-mono font-bold focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Device Identifier Name</label>
              <input
                type="text"
                value={bioForm.deviceName || ''}
                onChange={e => setBioForm({ ...bioForm, deviceName: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Terminal Installation Location</label>
              <input
                type="text"
                value={bioForm.location || ''}
                onChange={e => setBioForm({ ...bioForm, location: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2.5 text-white focus:outline-none"
              />
            </div>

          </div>

          {/* Test Connection Box */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center space-x-3">
              <Server className="w-5 h-5 text-purple-400 shrink-0" />
              <div>
                <span className="text-white font-bold block">Terminal Gateway Ping & Hardware Check</span>
                <span className="text-[11px] text-slate-400">
                  Last Sync: {biometricSettings.lastSyncedAt || 'Never'} • Status: <span className="text-emerald-400 font-bold">{biometricSettings.status}</span>
                </span>
                {bioSyncMsg && (
                  <span className="text-[11px] text-purple-300 font-semibold block mt-1">{bioSyncMsg}</span>
                )}
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => {
                  triggerBiometricSync();
                  setBioSyncMsg(`Biometric hardware pull initiated from ${bioForm.deviceName}.`);
                  setTimeout(() => setBioSyncMsg(null), 4000);
                }}
                disabled={!bioForm.enabled}
                className="px-3.5 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl font-bold flex items-center space-x-1.5 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Simulate Hardware Sync</span>
              </button>
            </div>
          </div>

        </form>
      )}

      {/* TAB 9: THEMES & VISUAL STYLE */}
      {activeTab === 'themes' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-4 mb-6">
              <div>
                <h2 className="text-base font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                  <Palette className="w-5 h-5 text-amber-400" />
                  <span>Executive Theme Presets</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Customize the corporate visual identity of {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} ERP. Switch between bespoke high-contrast palettes, keeping the executive obsidian & gold theme as standard baseline.
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold flex items-center space-x-2 transition"
                >
                  {theme === 'dark' ? (
                    <>
                      <Sun className="w-4 h-4 text-amber-400" />
                      <span>Switch to Daylight Light</span>
                    </>
                  ) : (
                    <>
                      <Moon className="w-4 h-4 text-amber-400" />
                      <span>Switch to Dark Mode</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Grid of Theme Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {THEME_OPTIONS.map(opt => {
                const isSelected = themePalette === opt.id;
                return (
                  <div
                    key={opt.id}
                    onClick={() => setThemePalette(opt.id)}
                    className={`cursor-pointer rounded-2xl border p-5 transition relative flex flex-col justify-between ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/30'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-950'
                    }`}
                  >
                    <div>
                      {/* Top Bar with Palette Preview & Badge */}
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex -space-x-1.5 p-1 bg-slate-900 rounded-lg border border-slate-800">
                          <span className="w-4 h-4 rounded-full border-2 border-slate-900" style={{ backgroundColor: opt.colors.bg }} />
                          <span className="w-4 h-4 rounded-full border-2 border-slate-900" style={{ backgroundColor: opt.colors.card }} />
                          <span className="w-4 h-4 rounded-full border-2 border-slate-900" style={{ backgroundColor: opt.colors.primary }} />
                          <span className="w-4 h-4 rounded-full border-2 border-slate-900" style={{ backgroundColor: opt.colors.accent }} />
                        </div>

                        <div className="flex items-center space-x-1.5">
                          {opt.isBase && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                              Base Standard
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700 capitalize">
                            {opt.mode}
                          </span>
                        </div>
                      </div>

                      {/* Title & Description */}
                      <h3 className="text-sm font-bold text-white tracking-tight flex items-center justify-between">
                        <span>{opt.name}</span>
                      </h3>
                      {opt.nameArabic && (
                        <p className="text-[11px] text-amber-400/80 font-medium font-arabic mt-0.5">
                          {opt.nameArabic}
                        </p>
                      )}
                      <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                        {opt.description}
                      </p>

                      {opt.id === AURORA_THEME_ID && (
                        <div className="mt-3 p-2.5 rounded-xl border border-slate-800/80 bg-slate-900/70 space-y-2" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-between gap-1 text-[10px] font-semibold text-slate-300">
                            <span>Appearance Mode</span>
                            {isSelected && auroraMode === 'auto' && (
                              <span className="font-mono text-indigo-300">OS: {resolvedAuroraMode}</span>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {(['light', 'dark', 'auto'] as AuroraGlassMode[]).map(modeOpt => {
                              const modeActive = isSelected && auroraMode === modeOpt;
                              return (
                                <button
                                  key={modeOpt}
                                  type="button"
                                  onClick={() => {
                                    setThemePalette(AURORA_THEME_ID);
                                    setAuroraMode(modeOpt);
                                  }}
                                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold capitalize border transition cursor-pointer ${
                                    modeActive
                                      ? 'bg-indigo-500/25 border-indigo-400/60 text-white'
                                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800'
                                  }`}
                                >
                                  {modeOpt}
                                </button>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={reduceEffects}
                            onClick={() => setReduceEffects(!reduceEffects)}
                            className="w-full pt-1 flex items-center justify-between text-[11px] text-slate-300 hover:text-white cursor-pointer"
                          >
                            <span>Reduce effects (Low GPU)</span>
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-slate-700 bg-slate-800">
                              {reduceEffects ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Mock Visual Preview Bar */}
                      <div className="mt-4 p-2.5 rounded-xl border border-slate-800/80 bg-slate-900/80 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-400">Payroll • Compliance</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold" style={{ backgroundColor: `${opt.colors.primary}25`, color: opt.colors.primary }}>
                            Active
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full" style={{ width: '75%', backgroundColor: opt.colors.primary }} />
                        </div>
                      </div>
                    </div>

                    {/* Action button */}
                    <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">
                        {isSelected ? 'Currently Applied' : 'Click to Activate'}
                      </span>
                      {isSelected ? (
                        <span className="flex items-center space-x-1 text-xs font-bold text-amber-400">
                          <Check className="w-4 h-4" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setThemePalette(opt.id);
                          }}
                          className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium transition"
                        >
                          Select Theme
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB: EXTERNAL USER LOGINS (NON-EMPLOYEES) */}
      {activeTab === 'users' && canManageExternalUsers && (
        <ExternalUsersSettingsTab />
      )}

      {/* TAB: EMAIL & SMTP SETTINGS */}
      {activeTab === 'smtp' && canAccessSmtp && (
        <EmailSmtpSettingsView />
      )}

      {/* TAB: APPROVAL WORKFLOW SETTINGS */}
      {activeTab === 'workflows' && (currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
        <ApprovalWorkflowSettingsView />
      )}

      {/* Company Branding & Profile Studio Modal */}
      <CompanyBrandingModal
        isOpen={showBrandingModal}
        onClose={() => setShowBrandingModal(false)}
        onSuccess={(msg) => {
          setIsProfileDirty(false);
          setProfileErrorMsg(null);
          setProfileSuccessMsg(msg);
          setTimeout(() => setProfileSuccessMsg(null), 6000);
        }}
      />

    </div>
  );
};
