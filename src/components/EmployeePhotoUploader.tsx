import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
  Camera, 
  Upload, 
  Trash2, 
  Sparkles, 
  Link as LinkIcon, 
  Check, 
  X, 
  User, 
  Image as ImageIcon,
  CheckCircle2,
  HardHat,
  Briefcase
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface EmployeePhotoUploaderProps {
  currentPhotoUrl?: string;
  employeeName: string;
  category?: string;
  onPhotoChange: (newPhotoUrl: string | undefined) => void;
  size?: 'sm' | 'md' | 'lg';
  showIDCardPreview?: boolean;
}

// Curated high-resolution professional portrait presets for construction, engineering & management
export const PHOTO_PRESETS = [
  {
    id: 'preset-eng-1',
    label: 'Site Engineer (Male)',
    category: 'Staff',
    url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'preset-eng-2',
    label: 'Civil Engineer (Male)',
    category: 'Staff',
    url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'preset-mgr-1',
    label: 'Project Manager (Male)',
    category: 'Management',
    url: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'preset-exec-1',
    label: 'Executive / HR (Female)',
    category: 'Management',
    url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'preset-tech-1',
    label: 'Foreman / Supervisor',
    category: 'Worker',
    url: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'preset-worker-1',
    label: 'Site Technician',
    category: 'Worker',
    url: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'preset-worker-2',
    label: 'Specialist Technician',
    category: 'Worker',
    url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&h=400&fit=crop&crop=face'
  },
  {
    id: 'preset-worker-3',
    label: 'Equipment Operator',
    category: 'Worker',
    url: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=400&h=400&fit=crop&crop=face'
  }
];

export const EmployeePhotoUploader: React.FC<EmployeePhotoUploaderProps> = ({
  currentPhotoUrl,
  employeeName,
  category = 'Worker',
  onPhotoChange,
  size = 'md',
  showIDCardPreview = false
}) => {
  const { company } = useHR();
  const [isOpen, setIsOpen] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'upload' | 'presets' | 'url'>('upload');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const getBorderColor = () => {
    if (category === 'Management') return 'border-purple-500';
    if (category === 'Staff') return 'border-blue-500';
    return 'border-amber-500';
  };

  const getInitials = () => {
    if (!employeeName.trim()) return 'AJ';
    return employeeName
      .split(' ')
      .filter(Boolean)
      .map(n => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (< 4MB)
    if (file.size > 4 * 1024 * 1024) {
      setUploadError('Image file is too large. Please select a photo under 4MB.');
      return;
    }

    // Validate type
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid image file (PNG, JPG, WEBP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (!result) return;
      // Resize + compress to a small square-ish JPEG so it fits browser/cloud storage limits
      const img = new Image();
      img.onload = () => {
        try {
          const MAX = 320;
          const scale = Math.min(1, MAX / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('no canvas');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          onPhotoChange(canvas.toDataURL('image/jpeg', 0.82));
        } catch (_) {
          onPhotoChange(result);
        }
        setIsOpen(false);
      };
      img.onerror = () => {
        onPhotoChange(result);
        setIsOpen(false);
      };
      img.src = result;
    };
    reader.onerror = () => {
      setUploadError('Failed to read image file.');
    };
    reader.readAsDataURL(file);
  };

  const handleApplyUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    onPhotoChange(customUrl.trim());
    setCustomUrl('');
    setIsOpen(false);
  };

  const handleSelectPreset = (url: string) => {
    onPhotoChange(url);
    setIsOpen(false);
  };

  const handleRemovePhoto = () => {
    onPhotoChange(undefined);
    setIsOpen(false);
  };

  const sizeClasses = {
    sm: 'w-10 h-10 text-xs',
    md: 'w-20 h-20 text-lg',
    lg: 'w-28 h-28 text-2xl'
  };

  return (
    <div className="relative inline-block">
      {/* Avatar Display with Quick Edit Overlay */}
      <div className="group relative">
        <div 
          onClick={() => setIsOpen(true)}
          className={`${sizeClasses[size]} rounded-2xl bg-slate-900 border-2 ${getBorderColor()} shadow-md overflow-hidden flex items-center justify-center font-bold text-slate-100 cursor-pointer transition hover:opacity-95 hover:scale-105`}
          title="Click to add or change employee photo"
        >
          {currentPhotoUrl ? (
            <img 
              src={currentPhotoUrl} 
              alt={employeeName} 
              className="w-full h-full object-cover object-center"
              onError={(e) => {
                // If remote photo fails to load, fallback gracefully
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-slate-800 text-slate-300">
              <span>{getInitials()}</span>
            </div>
          )}

          {/* Hover Overlay Badge */}
          <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center text-white">
            <Camera className="w-4 h-4 text-amber-400 mb-0.5" />
            <span className="text-[9px] font-bold">Photo</span>
          </div>
        </div>

        {/* Status Indicator */}
        <div className="absolute -bottom-1 -right-1 bg-slate-900 rounded-full p-0.5 border border-slate-700 shadow">
          {currentPhotoUrl ? (
            <span className="w-3.5 h-3.5 bg-emerald-500 rounded-full flex items-center justify-center text-white text-[8px]">
              <Check className="w-2.5 h-2.5 stroke-[3]" />
            </span>
          ) : (
            <span className="w-3.5 h-3.5 bg-amber-500 rounded-full flex items-center justify-center text-slate-950 text-[8px] font-bold">
              +
            </span>
          )}
        </div>
      </div>

      {/* PHOTO SELECTION / UPLOAD MODAL */}
      {isOpen && createPortal(
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[99999] flex items-center justify-center p-4" onClick={() => setIsOpen(false)}>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 relative" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-amber-400">
                <Camera className="w-5 h-5" />
                <h3 className="font-bold text-slate-100 text-sm uppercase tracking-wider">
                  Employee Photo & ID Card Badge Linkage
                </h3>
              </div>
              <button 
                type="button" 
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-white text-xs font-mono font-bold p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Target Employee Info */}
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 flex items-center space-x-3">
              <div className={`w-12 h-12 rounded-xl bg-slate-800 border ${getBorderColor()} overflow-hidden flex items-center justify-center shrink-0`}>
                {currentPhotoUrl ? (
                  <img src={currentPhotoUrl} alt={employeeName} className="w-full h-full object-cover" />
                ) : (
                  <span className="font-bold text-slate-300 text-sm">{getInitials()}</span>
                )}
              </div>
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-bold text-slate-100 truncate">{employeeName || 'New Employee'}</p>
                <p className="text-slate-400 text-[11px]">Category: <span className="text-amber-400 font-medium">{category}</span> • ID Card Ready</p>
              </div>
              {currentPhotoUrl && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="px-2.5 py-1 bg-red-950/40 hover:bg-red-900/60 text-red-300 border border-red-500/30 rounded-lg text-[11px] font-semibold transition flex items-center space-x-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              )}
            </div>

            {/* Upload Method Tabs */}
            <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('upload')}
                className={`py-1.5 px-2 rounded-lg font-bold transition flex items-center justify-center space-x-1.5 ${
                  activeTab === 'upload' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload File</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('presets')}
                className={`py-1.5 px-2 rounded-lg font-bold transition flex items-center justify-center space-x-1.5 ${
                  activeTab === 'presets' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Preset Gallery</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('url')}
                className={`py-1.5 px-2 rounded-lg font-bold transition flex items-center justify-center space-x-1.5 ${
                  activeTab === 'url' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LinkIcon className="w-3.5 h-3.5" />
                <span>Web URL</span>
              </button>
            </div>

            {/* TAB 1: FILE UPLOAD */}
            {activeTab === 'upload' && (
              <div className="space-y-3">
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileChange} 
                  accept="image/png, image/jpeg, image/jpg, image/webp" 
                  className="hidden" 
                />

                <div 
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-700 hover:border-amber-500/60 bg-slate-950/60 hover:bg-slate-950 rounded-2xl p-8 text-center cursor-pointer transition space-y-2 group"
                >
                  <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-400 flex items-center justify-center mx-auto group-hover:scale-110 transition">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-200">Click to browse or drag & drop photo</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">Supports PNG, JPG, JPEG, WEBP (Max 4MB)</p>
                  </div>
                  <button
                    type="button"
                    className="mt-2 px-3 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg text-xs font-semibold border border-slate-700 transition"
                  >
                    Select Photo File
                  </button>
                </div>

                {uploadError && (
                  <div className="p-2.5 bg-red-950/40 border border-red-500/40 rounded-xl text-red-300 text-xs">
                    {uploadError}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: PRESET GALLERY */}
            {activeTab === 'presets' && (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-400">
                  Select a standardized high-resolution staff portrait template:
                </p>
                <div className="grid grid-cols-4 gap-2 max-h-56 overflow-y-auto p-1">
                  {PHOTO_PRESETS.map(preset => (
                    <div 
                      key={preset.id}
                      onClick={() => handleSelectPreset(preset.url)}
                      className="group cursor-pointer bg-slate-950 rounded-xl p-1.5 border border-slate-800 hover:border-amber-500 transition text-center space-y-1"
                    >
                      <div className="w-full aspect-square rounded-lg overflow-hidden bg-slate-800 relative">
                        <img 
                          src={preset.url} 
                          alt={preset.label} 
                          className="w-full h-full object-cover group-hover:scale-105 transition" 
                        />
                        {currentPhotoUrl === preset.url && (
                          <div className="absolute inset-0 bg-amber-500/40 flex items-center justify-center">
                            <CheckCircle2 className="w-5 h-5 text-slate-950" />
                          </div>
                        )}
                      </div>
                      <p className="text-[9.5px] font-bold text-slate-300 truncate">{preset.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: WEB URL */}
            {activeTab === 'url' && (
              <form onSubmit={handleApplyUrl} className="space-y-3">
                <div>
                  <label className="block text-slate-400 mb-1 text-xs font-medium">Direct Image URL</label>
                  <input
                    type="url"
                    value={customUrl}
                    onChange={e => setCustomUrl(e.target.value)}
                    placeholder="https://example.com/photos/employee-portrait.jpg"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
                    required
                  />
                </div>

                {customUrl && (
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center space-x-3">
                    <img 
                      src={customUrl} 
                      alt="URL Preview" 
                      className="w-12 h-12 rounded-lg object-cover bg-slate-800"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                    <div className="text-xs text-slate-300">
                      <p className="font-semibold text-emerald-400">Live URL Preview</p>
                      <p className="text-[10px] text-slate-500 truncate max-w-xs">{customUrl}</p>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs shadow transition"
                >
                  Apply Image URL
                </button>
              </form>
            )}

            {/* ID CARD LINKAGE NOTICE */}
            <div className="bg-slate-950/80 p-3 rounded-xl border border-slate-800 text-[11px] text-slate-400 flex items-start space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                <strong>Instant Smart ID Badge Sync:</strong> Photos added here automatically render on the Official {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} CR80 Security Badge &amp; QR verification payload.
              </span>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-1.5 rounded-xl text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
