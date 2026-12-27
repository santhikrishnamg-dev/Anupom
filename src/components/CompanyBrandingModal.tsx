import React, { useState, useEffect, useRef } from 'react';
import { useHR } from '../context/HRContext';
import { CompanyProfile } from '../types';
import { CompanyLogo, COMPANY_LOGO_DATA_URL, COMPANY_LOGO_URL } from './CompanyLogo';
import { 
  Building2, 
  Upload, 
  Image as ImageIcon, 
  Check, 
  X, 
  RotateCcw, 
  Sparkles, 
  Save, 
  Globe, 
  Phone, 
  Mail, 
  MapPin, 
  FileText, 
  Layers, 
  Plus, 
  Trash2,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import { compressLogoImage } from '../utils/logoUtils';
import {
  DEFAULT_COMPANY_NAME_AR,
  DEFAULT_COMPANY_NAME_EN,
  translateCompanyNameToArabic,
} from '../utils/companyBrandSync';

interface CompanyBrandingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

export const CompanyBrandingModal: React.FC<CompanyBrandingModalProps> = ({ 
  isOpen, 
  onClose,
  onSuccess 
}) => {
  const { company, updateCompanyProfile } = useHR();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [formData, setFormData] = useState<CompanyProfile>(() => ({
    name: company?.name || DEFAULT_COMPANY_NAME_EN,
    nameArabic: company?.nameArabic || DEFAULT_COMPANY_NAME_AR,
    crNumber: company?.crNumber || '',
    taxNumber: company?.taxNumber || '',
    address: company?.address || '',
    city: company?.city || 'Doha',
    country: company?.country || 'Qatar',
    phone: company?.phone || '',
    email: company?.email || '',
    website: company?.website || '',
    pobox: company?.pobox || '',
    costCenters: company?.costCenters || ['ATC-PROJ-01', 'ATC-PROJ-02', 'HQ-ADMIN-00', 'WH-LOGISTICS-03'],
    logo: company?.logo || '',
    logoUrl: company?.logoUrl || ''
  }));

  const [isDirty, setIsDirty] = useState(false);
  const isDirtyRef = useRef(false);
  isDirtyRef.current = isDirty;
  const wasOpenRef = useRef(false);
  const [arabicManuallyEdited, setArabicManuallyEdited] = useState(false);
  const [previewLogo, setPreviewLogo] = useState<string>(company?.logo || company?.logoUrl || '');
  const [logoShape, setLogoShape] = useState<'rounded' | 'circle' | 'square'>('rounded');
  const [newCostCenter, setNewCostCenter] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Sync state when modal opens or company updates while untouched
  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (!isOpen) {
      setIsDirty(false);
      return;
    }
    if (company && (justOpened || !isDirtyRef.current)) {
      setFormData({
        name: company.name || DEFAULT_COMPANY_NAME_EN,
        nameArabic: company.nameArabic || DEFAULT_COMPANY_NAME_AR,
        crNumber: company.crNumber || '',
        taxNumber: company.taxNumber || '',
        address: company.address || '',
        city: company.city || 'Doha',
        country: company.country || 'Qatar',
        phone: company?.phone || '',
        email: company.email || '',
        website: company.website || '',
        pobox: company.pobox || '',
        costCenters: company.costCenters || ['ATC-PROJ-01', 'ATC-PROJ-02', 'HQ-ADMIN-00', 'WH-LOGISTICS-03'],
        logo: company.logo || '',
        logoUrl: company.logoUrl || ''
      });
      setIsDirty(false);
      setArabicManuallyEdited(false);
      setPreviewLogo(company.logo || company.logoUrl || '');
      if (justOpened) setStatusMessage(null);
    }
  }, [isOpen, company]);

  if (!isOpen) return null;

  // Handle Logo File Upload (PNG, JPG, SVG, WebP)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setStatusMessage({ type: 'error', text: 'Please upload an image file (PNG, JPG, SVG, or WebP).' });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setStatusMessage({ type: 'error', text: 'Logo image exceeds 5MB. Please upload an image under 5MB.' });
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target?.result as string;
      if (base64) {
        try {
          const optimized = await compressLogoImage(base64, 400, 400);
          setIsDirty(true);
          setPreviewLogo(optimized);
          setFormData(prev => ({ ...prev, logo: optimized, logoUrl: '' }));
          setStatusMessage({ type: 'success', text: `Logo "${file.name}" loaded & optimized. Click "Save & Apply Changes" below to activate.` });
        } catch (_) {
          setIsDirty(true);
          setPreviewLogo(base64);
          setFormData(prev => ({ ...prev, logo: base64, logoUrl: '' }));
          setStatusMessage({ type: 'success', text: `Logo "${file.name}" loaded. Click "Save & Apply Changes" below to activate.` });
        }
      }
    };
    reader.onerror = () => {
      setStatusMessage({ type: 'error', text: 'Failed reading the image file.' });
    };
    reader.readAsDataURL(file);
  };

  // Reset to default crest
  const handleResetToDefaultLogo = () => {
    setIsDirty(true);
    setPreviewLogo('');
    setFormData(prev => ({ ...prev, logo: '', logoUrl: '' }));
    setStatusMessage({ type: 'success', text: 'Reset to standard official corporate crest. Click "Save & Apply Changes" to apply.' });
  };

  // Add cost center tag
  const handleAddCostCenter = () => {
    if (!newCostCenter.trim()) return;
    const code = newCostCenter.trim().toUpperCase();
    if (!formData.costCenters.includes(code)) {
      setIsDirty(true);
      setFormData(prev => ({
        ...prev,
        costCenters: [...prev.costCenters, code]
      }));
    }
    setNewCostCenter('');
  };

  // Remove cost center tag
  const handleRemoveCostCenter = (code: string) => {
    setIsDirty(true);
    setFormData(prev => ({
      ...prev,
      costCenters: prev.costCenters.filter(c => c !== code)
    }));
  };

  // Save changes
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setStatusMessage({ type: 'error', text: 'Company name cannot be blank.' });
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);

    try {
      const trimmedName = formData.name.trim();
      const resolvedArabic =
        !arabicManuallyEdited && trimmedName !== (company?.name || '').trim()
          ? translateCompanyNameToArabic(trimmedName)
          : formData.nameArabic.trim() || translateCompanyNameToArabic(trimmedName);

      const isExternalLogoUrl = Boolean(formData.logoUrl?.trim()) && previewLogo === formData.logoUrl?.trim();
      const updatedProfile: CompanyProfile = {
        ...formData,
        name: trimmedName,
        nameArabic: resolvedArabic,
        crNumber: formData.crNumber.trim(),
        taxNumber: formData.taxNumber.trim(),
        address: formData.address.trim(),
        city: formData.city.trim(),
        country: formData.country.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        website: formData.website.trim(),
        pobox: formData.pobox.trim(),
        logo: isExternalLogoUrl ? '' : (previewLogo || ''),
        logoUrl: isExternalLogoUrl ? formData.logoUrl!.trim() : ''
      };

      const res = await updateCompanyProfile(updatedProfile);
      setIsDirty(false);

      if (res.savedToCloud) {
        const successMsg = `Company profile & branding saved to Cloud and updated across all views and documents!`;
        if (onSuccess) {
          onSuccess(successMsg);
        }
        setStatusMessage({ type: 'success', text: successMsg });

        setTimeout(() => {
          onClose();
        }, 700);
      } else {
        setStatusMessage({
          type: 'error',
          text: `Updated locally across open modules, but Cloud Database save failed: ${res.error || 'Please check permissions or connection.'}`
        });
      }
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: `Failed saving changes: ${err?.message || 'Unknown error'}` });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-3xl bg-slate-900 border border-purple-500/30 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-purple-950/70 border border-purple-500/40 text-purple-400">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center space-x-2">
                <span>Company Profile & Logo Studio</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-purple-500/10 border border-purple-500/30 text-purple-300">
                  CR #{formData.crNumber || ''}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Update corporate name, Arabic commercial title, official crest, and registration details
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

        {/* Scrollable Form Body */}
        <form noValidate onSubmit={handleSave} className="p-6 space-y-6 overflow-y-auto flex-1 text-xs">
          
          {/* Status Message */}
          {statusMessage && (
            <div className={`p-3.5 rounded-xl flex items-start space-x-2.5 border ${
              statusMessage.type === 'success' 
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300' 
                : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
            }`}>
              {statusMessage.type === 'success' ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed font-medium">{statusMessage.text}</span>
            </div>
          )}

          {/* Section 1: Logo Upload & Visual Preview */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <ImageIcon className="w-4 h-4 text-purple-400" />
                <h4 className="font-bold text-white text-sm">Official Corporate Logo & Crest</h4>
              </div>
              <div className="flex items-center space-x-1 bg-slate-900 border border-slate-800 rounded-lg p-1 text-[11px]">
                <span className="text-slate-400 px-1.5">Shape:</span>
                {(['rounded', 'circle', 'square'] as const).map(shape => (
                  <button
                    key={shape}
                    type="button"
                    onClick={() => setLogoShape(shape)}
                    className={`px-2 py-0.5 rounded capitalize font-medium transition ${
                      logoShape === shape ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {shape}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
              
              {/* Preview Box */}
              <div className="flex flex-col items-center justify-center p-4 bg-slate-900/90 border border-slate-800 rounded-xl space-y-3 text-center">
                <div className="p-2 bg-slate-950 rounded-2xl border border-slate-800 shadow-inner">
                  <CompanyLogo 
                    src={previewLogo || undefined}
                    size={80} 
                    shape={logoShape}
                    className="w-20 h-20 shadow-md"
                  />
                </div>
                <div>
                  <div className="text-[11px] font-bold text-slate-200">
                    {previewLogo ? 'Custom Uploaded Logo' : 'Official Anupom Crest'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    Live across Navbar, Letters & Printouts
                  </div>
                </div>
              </div>

              {/* Upload Controls */}
              <div className="md:col-span-2 space-y-3">
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileChange}
                  accept="image/png,image/jpeg,image/svg+xml,image/webp" 
                  className="hidden" 
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl font-bold flex items-center space-x-2 shadow-lg shadow-purple-950/40 transition cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload Logo Image</span>
                  </button>

                  {previewLogo && (
                    <button
                      type="button"
                      onClick={handleResetToDefaultLogo}
                      className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl font-semibold flex items-center space-x-1.5 border border-slate-700 transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset to Default</span>
                    </button>
                  )}
                </div>

                <div className="space-y-1 text-[11px] text-slate-400 leading-relaxed">
                  <p>• Supported formats: <strong>PNG, SVG, JPG, WebP</strong> (Max 5MB).</p>
                  <p>• High-resolution transparent PNG or SVG is recommended for letterheads and printouts.</p>
                </div>

                {/* Direct URL input option */}
                <div className="pt-2">
                  <label className="block text-[11px] text-slate-400 font-semibold mb-1">
                    Or enter external Image URL
                  </label>
                  <input
                    type="text"
                    value={formData.logoUrl || ''}
                    onChange={e => {
                      const url = e.target.value;
                      setIsDirty(true);
                      setFormData(prev => ({ ...prev, logoUrl: url }));
                      if (url) setPreviewLogo(url);
                    }}
                    placeholder="https://example.com/logo.png"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 placeholder-slate-600 focus:outline-none focus:border-purple-500/60"
                  />
                </div>
              </div>

            </div>
          </div>

          {/* Section 2: Corporate Names (English & Arabic) */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h4 className="font-bold text-white text-sm flex items-center space-x-2">
              <FileText className="w-4 h-4 text-cyan-400" />
              <span>Legal Corporate Names</span>
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-300 font-bold mb-1.5">
                  Company Name (English) <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={e => {
                    const nextName = e.target.value;
                    setIsDirty(true);
                    setFormData(prev => ({
                      ...prev,
                      name: nextName,
                      ...(arabicManuallyEdited ? {} : { nameArabic: translateCompanyNameToArabic(nextName) }),
                    }));
                  }}
                  placeholder={DEFAULT_COMPANY_NAME_EN}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-100 font-medium focus:outline-none focus:border-cyan-500/60 transition"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsDirty(true);
                      setArabicManuallyEdited(false);
                      setFormData(prev => ({
                        ...prev,
                        nameArabic: translateCompanyNameToArabic(prev.name || DEFAULT_COMPANY_NAME_EN),
                      }));
                    }}
                    className="text-[10px] text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer"
                  >
                    Auto-sync Arabic
                  </button>
                  <label className="block text-slate-300 font-bold text-right font-arabic">
                    اسم الشركة (باللغة العربية)
                  </label>
                </div>
                <input
                  type="text"
                  dir="rtl"
                  value={formData.nameArabic}
                  onChange={e => {
                    setIsDirty(true);
                    setArabicManuallyEdited(true);
                    setFormData(prev => ({ ...prev, nameArabic: e.target.value }));
                  }}
                  placeholder={DEFAULT_COMPANY_NAME_AR}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-100 font-medium font-arabic text-right focus:outline-none focus:border-cyan-500/60 transition"
                />
              </div>
            </div>

            {/* Registration & Tax Numbers */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-1">
              <div>
                <label className="block text-slate-300 font-bold mb-1.5">
                  Commercial Registration (CR) No.
                </label>
                <input
                  type="text"
                  value={formData.crNumber}
                  onChange={e => { setIsDirty(true); setFormData(prev => ({ ...prev, crNumber: e.target.value })); }}
                  placeholder=""
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 font-mono focus:outline-none focus:border-cyan-500/60"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5">
                  Tax Card / TIN Number
                </label>
                <input
                  type="text"
                  value={formData.taxNumber}
                  onChange={e => { setIsDirty(true); setFormData(prev => ({ ...prev, taxNumber: e.target.value })); }}
                  placeholder=""
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 font-mono focus:outline-none focus:border-cyan-500/60"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5">
                  P.O. Box & Postal Zone
                </label>
                <input
                  type="text"
                  value={formData.pobox}
                  onChange={e => { setIsDirty(true); setFormData(prev => ({ ...prev, pobox: e.target.value })); }}
                  placeholder=""
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-cyan-500/60"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Headquarters Address & Communication */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h4 className="font-bold text-white text-sm flex items-center space-x-2">
              <MapPin className="w-4 h-4 text-emerald-400" />
              <span>Headquarters Location & Official Contacts</span>
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-slate-300 font-bold mb-1.5">
                  Street Address & Building
                </label>
                <input
                  type="text"
                  value={formData.address}
                  onChange={e => { setIsDirty(true); setFormData(prev => ({ ...prev, address: e.target.value })); }}
                  placeholder=""
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500/60"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5">City & Country</label>
                <input
                  type="text"
                  value={`${formData.city}, ${formData.country}`}
                  onChange={e => {
                    const parts = e.target.value.split(',');
                    setIsDirty(true);
                    setFormData(prev => ({
                      ...prev,
                      city: parts[0]?.trim() || 'Doha',
                      country: parts[1]?.trim() || 'Qatar'
                    }));
                  }}
                  placeholder="Doha, Qatar"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500/60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div>
                <label className="block text-slate-300 font-bold mb-1.5 flex items-center space-x-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>Main Phone / Tel</span>
                </label>
                <input
                  type="text"
                  value={formData.phone}
                  onChange={e => { setIsDirty(true); setFormData(prev => ({ ...prev, phone: e.target.value })); }}
                  placeholder=""
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 font-mono focus:outline-none focus:border-emerald-500/60"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5 flex items-center space-x-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>Official HR Email</span>
                </label>
                <input
                  type="text"
                  value={formData.email}
                  onChange={e => { setIsDirty(true); setFormData(prev => ({ ...prev, email: e.target.value })); }}
                  placeholder=""
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500/60"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5 flex items-center space-x-1.5">
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  <span>Website URL</span>
                </label>
                <input
                  type="text"
                  value={formData.website}
                  onChange={e => { setIsDirty(true); setFormData(prev => ({ ...prev, website: e.target.value })); }}
                  placeholder=""
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500/60"
                />
              </div>
            </div>
          </div>

          {/* Section 4: Cost Centers */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-5 space-y-3">
            <h4 className="font-bold text-white text-sm flex items-center space-x-2">
              <Layers className="w-4 h-4 text-amber-400" />
              <span>Operational Cost Centers</span>
            </h4>

            <div className="flex flex-wrap gap-2 items-center">
              {formData.costCenters.map(cc => (
                <span
                  key={cc}
                  className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 font-mono text-xs flex items-center space-x-1.5"
                >
                  <span>{cc}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCostCenter(cc)}
                    className="text-slate-400 hover:text-rose-400 ml-1 transition"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}

              <div className="flex items-center space-x-1">
                <input
                  type="text"
                  value={newCostCenter}
                  onChange={e => setNewCostCenter(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCostCenter();
                    }
                  }}
                  placeholder="Add Cost Center (e.g. WH-04)"
                  className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-slate-200 font-mono uppercase focus:outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={handleAddCostCenter}
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                  title="Add cost center code"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Action Buttons */}
          <div className="flex items-center justify-between pt-3 border-t border-slate-800">
            <div className="flex items-center space-x-2 text-[11px] text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Changes apply across all system modules, certificates & reports</span>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold flex items-center space-x-2 shadow-lg shadow-purple-950/40 transition disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Saving & Syncing...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Save & Apply Changes</span>
                  </>
                )}
              </button>
            </div>
          </div>

        </form>

      </div>
    </div>
  );
};
