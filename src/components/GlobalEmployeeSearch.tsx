import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useHR } from '../context/HRContext';
import { Employee, EmployeeDocument, PurchaseOrder, Vendor, CompanyAsset, canViewSalary } from '../types';
import { getEmployeeCategory } from '../utils/categoryUtils';
import { 
  Search, 
  X, 
  User, 
  Building2, 
  Briefcase, 
  Calendar, 
  DollarSign, 
  FileText, 
  CreditCard, 
  ShieldAlert, 
  FileEdit, 
  LogIn, 
  CheckCircle2, 
  Clock, 
  ArrowRight,
  Sparkles,
  Command,
  ShoppingBag,
  Package,
  Truck,
  ShieldCheck,
  AlertTriangle,
  FileCheck,
  ExternalLink,
  Layers,
  MapPin,
  Phone,
  Mail,
  QrCode,
  Tag
} from 'lucide-react';

interface GlobalEmployeeSearchProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToTab?: (tab: string, employeeId?: string) => void;
  onOpenIDCard?: (emp: Employee) => void;
  onOpenLetterModal?: (emp: Employee) => void;
}

type SearchTab = 'ALL' | 'EMPLOYEES' | 'DOCUMENTS' | 'PROCUREMENT' | 'VENDORS' | 'ASSETS';

export const GlobalEmployeeSearch: React.FC<GlobalEmployeeSearchProps> = ({
  isOpen,
  onClose,
  onNavigateToTab,
  onOpenIDCard,
  onOpenLetterModal
}) => {
  const { 
    employees, 
    documents, 
    purchaseOrders, 
    vendors, 
    assets, 
    inventoryItems,
    itemIssuances,
    leaveRequests,
    loginAsEmployee, 
    currentRole,
    currentUser,
    getExpiringDocuments 
  } = useHR();

  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<SearchTab>('ALL');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    } else {
      setSearchTerm('');
      setActiveTab('ALL');
      setSelectedIndex(0);
    }
  }, [isOpen]);

  // Today reference for document validity checks
  const today = new Date('2026-08-24');

  // Helper to calculate days until document expiry
  const getDaysToExpiry = (expiryDateStr: string) => {
    if (!expiryDateStr) return 999;
    const exp = new Date(expiryDateStr);
    const diff = exp.getTime() - today.getTime();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  };

  // 1. FILTERED EMPLOYEES
  const filteredEmployees = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return employees.slice(0, 10); // initial top 10

    return employees.filter(emp => {
      const nameMatch = emp.name.toLowerCase().includes(query);
      const empNoMatch = emp.empNo.toLowerCase().includes(query);
      const qidMatch = (emp.qid || '').includes(query);
      const passMatch = (emp.passportNo || '').toLowerCase().includes(query);
      const desigMatch = (emp.designation || '').toLowerCase().includes(query);
      const deptMatch = (emp.department || '').toLowerCase().includes(query);
      const projMatch = (emp.project || '').toLowerCase().includes(query);
      const roleMatch = (emp.role || '').toLowerCase().includes(query);
      const natMatch = (emp.nationality || '').toLowerCase().includes(query);
      const phoneMatch = (emp.phone || '').toLowerCase().includes(query);
      const emailMatch = (emp.email || '').toLowerCase().includes(query);
      const sponsorMatch = (emp.sponsor || '').toLowerCase().includes(query);

      return (
        nameMatch ||
        empNoMatch ||
        qidMatch ||
        passMatch ||
        desigMatch ||
        deptMatch ||
        projMatch ||
        roleMatch ||
        natMatch ||
        phoneMatch ||
        emailMatch ||
        sponsorMatch
      );
    });
  }, [employees, searchTerm]);

  // 2. FILTERED DOCUMENTS
  const filteredDocuments = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return documents.slice(0, 10);

    return documents.filter(doc => {
      const docTypeMatch = (doc.docType || '').toLowerCase().includes(query);
      const docNoMatch = (doc.docNumber || '').toLowerCase().includes(query);
      const empNameMatch = (doc.employeeName || '').toLowerCase().includes(query);
      const fileNameMatch = (doc.fileName || '').toLowerCase().includes(query);
      const notesMatch = (doc.notes || '').toLowerCase().includes(query);
      const verifiedByMatch = (doc.verifiedBy || '').toLowerCase().includes(query);
      const statusMatch = (doc.verificationStatus || '').toLowerCase().includes(query);
      const expiryMatch = (doc.expiryDate || '').includes(query);

      return (
        docTypeMatch ||
        docNoMatch ||
        empNameMatch ||
        fileNameMatch ||
        notesMatch ||
        verifiedByMatch ||
        statusMatch ||
        expiryMatch
      );
    });
  }, [documents, searchTerm]);

  // 3. FILTERED PROCUREMENT & PURCHASE ORDERS
  const filteredPOs = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return purchaseOrders.slice(0, 10);

    return purchaseOrders.filter(po => {
      const poNumMatch = (po.poNumber || '').toLowerCase().includes(query);
      const vendorMatch = (po.vendorName || '').toLowerCase().includes(query);
      const projMatch = (po.project || '').toLowerCase().includes(query);
      const deptMatch = (po.department || '').toLowerCase().includes(query);
      const reqMatch = (po.requestedBy || '').toLowerCase().includes(query);
      const statusMatch = (po.status || '').toLowerCase().includes(query);
      const delivMatch = (po.deliveryLocation || '').toLowerCase().includes(query);
      const itemsMatch = (po.items || []).some(item => 
        item.description.toLowerCase().includes(query) ||
        (item.costCode || '').toLowerCase().includes(query)
      );

      return (
        poNumMatch ||
        vendorMatch ||
        projMatch ||
        deptMatch ||
        reqMatch ||
        statusMatch ||
        delivMatch ||
        itemsMatch
      );
    });
  }, [purchaseOrders, searchTerm]);

  // 4. FILTERED VENDORS
  const filteredVendors = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return (vendors || []).slice(0, 8);

    return (vendors || []).filter(v => {
      const nameMatch = (v.name || '').toLowerCase().includes(query);
      const codeMatch = (v.code || '').toLowerCase().includes(query);
      const catMatch = (v.category || '').toLowerCase().includes(query);
      const personMatch = (v.contactPerson || '').toLowerCase().includes(query);
      const phoneMatch = (v.phone || '').toLowerCase().includes(query);
      const emailMatch = (v.email || '').toLowerCase().includes(query);
      const crMatch = (v.crNumber || '').toLowerCase().includes(query);

      return (
        nameMatch ||
        codeMatch ||
        catMatch ||
        personMatch ||
        phoneMatch ||
        emailMatch ||
        crMatch
      );
    });
  }, [vendors, searchTerm]);

  // 5. FILTERED ASSETS & INVENTORY
  const filteredAssets = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return (assets || []).slice(0, 8);

    return (assets || []).filter(a => {
      const nameMatch = (a.name || '').toLowerCase().includes(query);
      const codeMatch = (a.assetCode || '').toLowerCase().includes(query);
      const snMatch = (a.serialNumber || '').toLowerCase().includes(query);
      const catMatch = (a.category || '').toLowerCase().includes(query);
      const empMatch = (a.assignedEmployeeName || '').toLowerCase().includes(query);
      const statusMatch = (a.status || '').toLowerCase().includes(query);

      return (
        nameMatch ||
        codeMatch ||
        snMatch ||
        catMatch ||
        empMatch ||
        statusMatch
      );
    });
  }, [assets, searchTerm]);

  // 6. FILTERED INVENTORY & PPE STOCK
  const filteredInventory = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return (inventoryItems || []).slice(0, 8);

    return (inventoryItems || []).filter(i => {
      const nameMatch = (i.name || '').toLowerCase().includes(query);
      const codeMatch = (i.itemCode || '').toLowerCase().includes(query);
      const catMatch = (i.category || '').toLowerCase().includes(query);
      const locMatch = (i.storageLocation || '').toLowerCase().includes(query);
      const specMatch = (i.specification || '').toLowerCase().includes(query);

      return (
        nameMatch ||
        codeMatch ||
        catMatch ||
        locMatch ||
        specMatch
      );
    });
  }, [inventoryItems, searchTerm]);

  // Total results count across all categories
  const totalMatches = 
    filteredEmployees.length + 
    filteredDocuments.length + 
    filteredPOs.length + 
    filteredVendors.length + 
    filteredAssets.length +
    filteredInventory.length;

  // Key navigation listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;

      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Actions for Employees
  const handleEmployeeAction = (action: string, emp: Employee) => {
    onClose();
    if (!onNavigateToTab) return;

    switch (action) {
      case 'profile':
        onNavigateToTab('employees', emp.id);
        break;
      case 'idcard':
        if (onOpenIDCard) {
          onOpenIDCard(emp);
        } else {
          onNavigateToTab('employees', emp.id);
        }
        break;
      case 'attendance':
        onNavigateToTab('attendance', emp.id);
        break;
      case 'payroll':
        onNavigateToTab('payroll', emp.id);
        break;
      case 'leaves':
        onNavigateToTab('leaves', emp.id);
        break;
      case 'documents':
        onNavigateToTab('documents', emp.id);
        break;
      case 'letter':
        if (onOpenLetterModal) {
          onOpenLetterModal(emp);
        } else {
          onNavigateToTab('letters', emp.id);
        }
        break;
      case 'login':
        loginAsEmployee(emp.id);
        onNavigateToTab('dashboard');
        break;
      default:
        onNavigateToTab('employees', emp.id);
    }
  };

  // Quick module jump
  const handleJumpToModule = (tab: string) => {
    onClose();
    if (onNavigateToTab) {
      onNavigateToTab(tab);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-start justify-center pt-8 sm:pt-16 p-3 sm:p-4">
      <div 
        className="bg-slate-900 border border-slate-700/90 rounded-2xl max-w-4xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[88vh] animate-in fade-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        
        {/* TOP SEARCH INPUT BAR */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center space-x-3 bg-slate-950">
          <div className="p-2.5 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30 shrink-0">
            <Search className="w-5 h-5" />
          </div>
          
          <div className="flex-1 relative">
            <input
              ref={inputRef}
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search across Employees, Document Vault, Procurement & POs, Vendors, Assets..."
              className="w-full bg-transparent text-white placeholder-slate-400 text-sm sm:text-base font-semibold focus:outline-none tracking-wide"
            />
          </div>

          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <div className="flex items-center space-x-2 shrink-0">
            <span className="hidden sm:inline-flex items-center text-[10px] font-mono bg-slate-800 text-slate-400 px-2 py-1 rounded-md border border-slate-700">
              ESC to close
            </span>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* MULTI-CATEGORY FILTER TABS */}
        <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800/80 flex items-center justify-between gap-3 overflow-x-auto text-xs scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent w-full min-w-0 flex-nowrap">
          <div className="flex items-center gap-2 shrink-0 flex-nowrap">
            <button
              onClick={() => setActiveTab('ALL')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 text-xs shrink-0 cursor-pointer ${
                activeTab === 'ALL'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span className="shrink-0">All ({totalMatches})</span>
            </button>

            <button
              onClick={() => setActiveTab('EMPLOYEES')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 text-xs shrink-0 cursor-pointer ${
                activeTab === 'EMPLOYEES'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="shrink-0">Employees ({filteredEmployees.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('DOCUMENTS')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 text-xs shrink-0 cursor-pointer ${
                activeTab === 'DOCUMENTS'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="shrink-0">Documents ({filteredDocuments.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('PROCUREMENT')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 text-xs shrink-0 cursor-pointer ${
                activeTab === 'PROCUREMENT'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="shrink-0">POs / Orders ({filteredPOs.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('VENDORS')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 text-xs shrink-0 cursor-pointer ${
                activeTab === 'VENDORS'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Truck className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              <span className="shrink-0">Vendors ({filteredVendors.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('ASSETS')}
              className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 text-xs shrink-0 cursor-pointer ${
                activeTab === 'ASSETS'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Package className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="shrink-0">Assets ({filteredAssets.length})</span>
            </button>
          </div>

          <div className="text-[11px] text-slate-400 shrink-0 font-mono hidden md:block">
            {searchTerm ? `Searching: "${searchTerm}"` : 'Centralized Index'}
          </div>
        </div>

        {/* RESULTS SCROLLABLE CONTAINER */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-6 max-h-[62vh]">
          
          {/* EMPTY QUERY DISCOVERY & QUICK SHORTCUTS */}
          {!searchTerm && (
            <div className="space-y-4">
              <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800">
                <div className="flex items-center space-x-2 text-xs font-bold text-slate-300 mb-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>Quick Module Navigation</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <button
                    onClick={() => handleJumpToModule('employees')}
                    className="p-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/40 rounded-xl flex items-center space-x-2 text-left transition"
                  >
                    <User className="w-4 h-4 text-amber-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-200">Workforce</div>
                      <div className="text-[10px] text-slate-400">{employees.length} Staff</div>
                    </div>
                  </button>

                  <button
                    onClick={() => handleJumpToModule('documents')}
                    className="p-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-sky-500/40 rounded-xl flex items-center space-x-2 text-left transition"
                  >
                    <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-200">Doc Vault</div>
                      <div className="text-[10px] text-slate-400">{documents.length} Files</div>
                    </div>
                  </button>

                  <button
                    onClick={() => handleJumpToModule('procurement')}
                    className="p-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 rounded-xl flex items-center space-x-2 text-left transition"
                  >
                    <ShoppingBag className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-200">Procurement</div>
                      <div className="text-[10px] text-slate-400">{purchaseOrders.length} Orders</div>
                    </div>
                  </button>

                  <button
                    onClick={() => handleJumpToModule('payroll')}
                    className="p-2.5 bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-purple-500/40 rounded-xl flex items-center space-x-2 text-left transition"
                  >
                    <DollarSign className="w-4 h-4 text-purple-400 shrink-0" />
                    <div>
                      <div className="font-semibold text-slate-200">Payroll & WPS</div>
                      <div className="text-[10px] text-slate-400">Monthly SIF</div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ZERO RESULTS STATE */}
          {totalMatches === 0 && searchTerm && (
            <div className="text-center py-12 px-4 space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-800 text-slate-500 mx-auto flex items-center justify-center">
                <Search className="w-6 h-6" />
              </div>
              <div>
                <p className="text-slate-300 font-bold text-sm">No records match "{searchTerm}"</p>
                <p className="text-slate-500 text-xs mt-1 max-w-md mx-auto">
                  Try searching by Employee Name, Emp No, QID, Document Type, Purchase Order No (e.g. ATC-QR-0826-1173), Vendor Name, or Asset Tag.
                </p>
              </div>
            </div>
          )}

          {/* SECTION 1: EMPLOYEES */}
          {(activeTab === 'ALL' || activeTab === 'EMPLOYEES') && filteredEmployees.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between pb-1 border-b border-slate-800">
                <div className="flex items-center space-x-2 text-xs font-bold text-amber-300">
                  <User className="w-4 h-4 text-amber-400" />
                  <span>Employees ({filteredEmployees.length})</span>
                </div>
                <button
                  onClick={() => handleJumpToModule('employees')}
                  className="text-[11px] text-amber-400 hover:underline font-semibold"
                >
                  View Directory →
                </button>
              </div>

              <div className="space-y-2">
                {filteredEmployees.map(emp => {
                  const cat = getEmployeeCategory(emp);
                  const isWorker = cat === 'Worker' || cat === 'Temporary';

                  return (
                    <div
                      key={emp.id}
                      className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-amber-500/50 hover:bg-slate-900 transition flex flex-col md:flex-row items-start md:items-center justify-between gap-3 group"
                    >
                      {/* Left: Avatar & Info */}
                      <div className="flex items-center space-x-3 min-w-0 flex-1">
                        <div className="relative shrink-0">
                          {emp.photoUrl ? (
                            <img 
                              src={emp.photoUrl} 
                              alt={emp.name} 
                              className="w-10 h-10 rounded-xl object-cover border border-amber-500/40"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-amber-300 font-bold text-xs">
                              {emp.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                            </div>
                          )}
                          <span 
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-950 ${
                              emp.status === 'Active' ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center space-x-2 flex-wrap">
                            <span 
                              onClick={() => handleEmployeeAction('profile', emp)}
                              className="font-bold text-slate-100 text-sm hover:text-amber-300 cursor-pointer transition truncate"
                            >
                              {emp.name}
                            </span>
                            <span className="bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded text-[10px] font-mono font-bold">
                              ID: {emp.empNo}
                            </span>
                            <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${
                              isWorker ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30' : 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                            }`}>
                              {cat}
                            </span>
                          </div>

                          <div className="flex items-center space-x-2 text-xs text-slate-400 mt-0.5 flex-wrap">
                            <span className="text-slate-300">{emp.designation}</span>
                            <span>•</span>
                            <span>{emp.department}</span>
                            {emp.qid && (
                              <>
                                <span>•</span>
                                <span className="font-mono text-slate-400 text-[11px]">QID: {emp.qid}</span>
                              </>
                            )}
                            {emp.basicSalary > 0 && canViewSalary(currentRole, currentUser) && (
                              <>
                                <span>•</span>
                                <span className="text-emerald-400 font-mono text-[11px]">Basic: QAR {emp.basicSalary.toLocaleString()}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right: Quick Action Buttons */}
                      <div className="flex items-center space-x-1.5 shrink-0 self-end md:self-center">
                        <button
                          onClick={() => handleEmployeeAction('profile', emp)}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold border border-slate-700 transition flex items-center space-x-1"
                          title="View Employee Profile"
                        >
                          <User className="w-3 h-3 text-amber-400" />
                          <span>Profile</span>
                        </button>

                        <button
                          onClick={() => handleEmployeeAction('idcard', emp)}
                          className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg text-xs font-semibold border border-slate-700 transition flex items-center space-x-1"
                          title="View ID Card"
                        >
                          <CreditCard className="w-3 h-3 text-amber-400" />
                          <span>ID</span>
                        </button>

                        <button
                          onClick={() => handleEmployeeAction('attendance', emp)}
                          className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold border border-slate-700 transition flex items-center space-x-1"
                          title="Attendance Records"
                        >
                          <Calendar className="w-3 h-3 text-emerald-400" />
                          <span className="hidden sm:inline">Attend</span>
                        </button>

                        <button
                          onClick={() => handleEmployeeAction('payroll', emp)}
                          className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold border border-slate-700 transition flex items-center space-x-1"
                          title="Payroll Details"
                        >
                          <DollarSign className="w-3 h-3 text-amber-400" />
                          <span className="hidden sm:inline">Payroll</span>
                        </button>

                        {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                          <button
                            onClick={() => handleEmployeeAction('login', emp)}
                            className="px-2 py-1 bg-purple-600/30 hover:bg-purple-600 text-purple-200 hover:text-white rounded-lg text-xs font-semibold border border-purple-500/40 transition flex items-center space-x-1"
                            title={`Log in as ${emp.name}`}
                          >
                            <LogIn className="w-3 h-3" />
                            <span className="hidden lg:inline">Login</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SECTION 2: DOCUMENTS */}
          {(activeTab === 'ALL' || activeTab === 'DOCUMENTS') && filteredDocuments.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between pb-1 border-b border-slate-800">
                <div className="flex items-center space-x-2 text-xs font-bold text-sky-300">
                  <FileText className="w-4 h-4 text-sky-400" />
                  <span>Document Vault Records ({filteredDocuments.length})</span>
                </div>
                <button
                  onClick={() => handleJumpToModule('documents')}
                  className="text-[11px] text-sky-400 hover:underline font-semibold"
                >
                  Open Document Vault →
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {filteredDocuments.map(doc => {
                  const daysToExpiry = getDaysToExpiry(doc.expiryDate);
                  const isExpired = daysToExpiry < 0;
                  const isExpiringSoon = daysToExpiry >= 0 && daysToExpiry <= 60;

                  return (
                    <div
                      key={doc.id}
                      onClick={() => {
                        onClose();
                        if (onNavigateToTab) onNavigateToTab('documents', doc.employeeId);
                      }}
                      className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 hover:border-sky-500/50 hover:bg-slate-900/90 transition cursor-pointer flex flex-col justify-between space-y-2 group"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center space-x-2 min-w-0">
                          <div className="p-2 rounded-lg bg-sky-500/10 text-sky-400 border border-sky-500/20 shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center space-x-1.5">
                              <span className="font-bold text-slate-100 text-xs truncate group-hover:text-sky-300 transition">
                                {doc.docType}
                              </span>
                              <span className="text-[10px] font-mono bg-slate-800 text-slate-300 px-1.5 py-0.2 rounded border border-slate-700">
                                {doc.docNumber || 'No Doc#'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">
                              {doc.employeeName}
                            </p>
                          </div>
                        </div>

                        {/* Status Badge */}
                        <div className="shrink-0">
                          {isExpired ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/30 flex items-center space-x-1">
                              <AlertTriangle className="w-3 h-3" />
                              <span>Expired</span>
                            </span>
                          ) : isExpiringSoon ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center space-x-1">
                              <Clock className="w-3 h-3" />
                              <span>Exp: {daysToExpiry}d</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center space-x-1">
                              <ShieldCheck className="w-3 h-3" />
                              <span>Valid</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1.5 border-t border-slate-800/80">
                        <span>Expiry: <strong className="text-slate-300 font-mono">{doc.expiryDate || 'N/A'}</strong></span>
                        <span className="text-sky-400 group-hover:underline flex items-center space-x-1 text-[10px]">
                          <span>Inspect Vault</span>
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SECTION 3: PROCUREMENT & PURCHASE ORDERS */}
          {(activeTab === 'ALL' || activeTab === 'PROCUREMENT') && filteredPOs.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between pb-1 border-b border-slate-800">
                <div className="flex items-center space-x-2 text-xs font-bold text-emerald-300">
                  <ShoppingBag className="w-4 h-4 text-emerald-400" />
                  <span>Procurement & Purchase Orders ({filteredPOs.length})</span>
                </div>
                <button
                  onClick={() => handleJumpToModule('procurement')}
                  className="text-[11px] text-emerald-400 hover:underline font-semibold"
                >
                  Open Procurement →
                </button>
              </div>

              <div className="space-y-2">
                {filteredPOs.map(po => {
                  const isApproved = po.status === 'Approved';
                  const isPending = po.status.startsWith('Pending');

                  return (
                    <div
                      key={po.id}
                      onClick={() => {
                        onClose();
                        if (onNavigateToTab) onNavigateToTab('procurement');
                      }}
                      className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 hover:border-emerald-500/50 hover:bg-slate-900 transition cursor-pointer flex flex-col md:flex-row items-start md:items-center justify-between gap-3 group"
                    >
                      <div className="flex items-center space-x-3 min-w-0 flex-1">
                        <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                          <ShoppingBag className="w-5 h-5" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center space-x-2 flex-wrap">
                            <span className="font-mono font-bold text-emerald-300 text-xs sm:text-sm group-hover:underline">
                              {po.poNumber}
                            </span>
                            <span className="text-slate-300 font-semibold text-xs truncate">
                              • {po.vendorName}
                            </span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              isApproved ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' :
                              isPending ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' :
                              'bg-slate-800 text-slate-300 border-slate-700'
                            }`}>
                              {po.status}
                            </span>
                          </div>

                          <div className="flex items-center space-x-3 text-xs text-slate-400 mt-1 flex-wrap">
                            <span>Project: <strong className="text-slate-300">{po.project}</strong></span>
                            <span>•</span>
                            <span>Req by: <strong className="text-slate-300">{po.requestedBy}</strong></span>
                            <span>•</span>
                            <span>Items: <strong className="text-slate-300">{po.items?.length || 0} line items</strong></span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center space-x-3 shrink-0 self-end md:self-center">
                        <div className="text-right">
                          <div className="text-xs text-slate-400">Total Order Value</div>
                          <div className="text-sm font-mono font-bold text-emerald-400">
                            QAR {po.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </div>
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onClose();
                            if (onNavigateToTab) onNavigateToTab('procurement');
                          }}
                          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold border border-slate-700 transition flex items-center space-x-1"
                        >
                          <span>Open</span>
                          <ArrowRight className="w-3 h-3 text-emerald-400" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SECTION 4: VENDORS */}
          {(activeTab === 'ALL' || activeTab === 'VENDORS') && filteredVendors.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between pb-1 border-b border-slate-800">
                <div className="flex items-center space-x-2 text-xs font-bold text-purple-300">
                  <Truck className="w-4 h-4 text-purple-400" />
                  <span>Approved Vendors & Suppliers ({filteredVendors.length})</span>
                </div>
                <button
                  onClick={() => handleJumpToModule('procurement')}
                  className="text-[11px] text-purple-400 hover:underline font-semibold"
                >
                  Vendor Management →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {filteredVendors.map(vendor => (
                  <div
                    key={vendor.id}
                    onClick={() => {
                      onClose();
                      if (onNavigateToTab) onNavigateToTab('procurement');
                    }}
                    className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 hover:border-purple-500/50 hover:bg-slate-900 transition cursor-pointer flex items-center justify-between group"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="p-2 rounded-lg bg-purple-500/10 text-purple-400 border border-purple-500/20 shrink-0">
                        <Truck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-100 text-xs truncate group-hover:text-purple-300">
                          {vendor.name}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center space-x-2 mt-0.5">
                          <span className="font-mono text-purple-300 text-[10px]">{vendor.code}</span>
                          <span>•</span>
                          <span className="truncate">{vendor.category}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right text-[11px] text-slate-400 shrink-0 font-mono">
                      {vendor.phone || vendor.contactPerson || 'Vendor'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SECTION 5: ASSETS & INVENTORY (PPE & CONSUMABLES) */}
          {(activeTab === 'ALL' || activeTab === 'ASSETS') && (filteredAssets.length > 0 || filteredInventory.length > 0) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between pb-1 border-b border-slate-800">
                <div className="flex items-center space-x-2 text-xs font-bold text-rose-300">
                  <Package className="w-4 h-4 text-rose-400" />
                  <span>Company Assets, PPE & Consumables ({filteredAssets.length + filteredInventory.length})</span>
                </div>
                <button
                  onClick={() => handleJumpToModule('assets')}
                  className="text-[11px] text-rose-400 hover:underline font-semibold"
                >
                  Asset & Inventory Management →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* Inventory / PPE Stock Items */}
                {filteredInventory.map(item => (
                  <div
                    key={item.id}
                    onClick={() => {
                      onClose();
                      if (onNavigateToTab) onNavigateToTab('assets');
                    }}
                    className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 hover:border-amber-500/50 hover:bg-slate-900 transition cursor-pointer flex items-center justify-between group"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
                        <Tag className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-100 text-xs truncate group-hover:text-amber-300">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center space-x-2 mt-0.5">
                          <span className="font-mono text-amber-300 text-[10px]">{item.itemCode}</span>
                          <span>•</span>
                          <span className="truncate">{item.category}</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                        Stock: {item.balanceStock} {item.unit}
                      </span>
                    </div>
                  </div>
                ))}

                {/* Fixed Assets */}
                {filteredAssets.map(asset => (
                  <div
                    key={asset.id}
                    onClick={() => {
                      onClose();
                      if (onNavigateToTab) onNavigateToTab('assets');
                    }}
                    className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 hover:border-rose-500/50 hover:bg-slate-900 transition cursor-pointer flex items-center justify-between group"
                  >
                    <div className="flex items-center space-x-2.5 min-w-0">
                      <div className="p-2 rounded-lg bg-rose-500/10 text-rose-400 border border-rose-500/20 shrink-0">
                        <Package className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-100 text-xs truncate group-hover:text-rose-300">
                          {asset.name}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center space-x-2 mt-0.5">
                          <span className="font-mono text-rose-300 text-[10px]">{asset.assetCode}</span>
                          <span>•</span>
                          <span className="truncate">{asset.assignedEmployeeName ? `Assigned: ${asset.assignedEmployeeName}` : asset.status}</span>
                        </div>
                      </div>
                    </div>

                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700 shrink-0">
                      {asset.condition}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

        {/* BOTTOM FOOTER */}
        <div className="p-3 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center space-x-3">
            <span className="flex items-center space-x-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
              <span>Employees</span>
            </span>
            <span className="flex items-center space-x-1">
              <span className="w-2 h-2 rounded-full bg-sky-400"></span>
              <span>Documents</span>
            </span>
            <span className="flex items-center space-x-1">
              <span className="w-2 h-2 rounded-full bg-amber-400"></span>
              <span>Purchase Orders</span>
            </span>
          </div>

          <div className="flex items-center space-x-2">
            <span className="text-slate-500 hidden sm:inline">Press ESC to exit</span>
          </div>
        </div>

      </div>
    </div>
  );
};
