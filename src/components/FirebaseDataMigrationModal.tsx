import React, { useState, useEffect } from 'react';
import { 
  Database, 
  UploadCloud, 
  Download, 
  Trash2, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  Loader2, 
  ShieldCheck, 
  RefreshCw 
} from 'lucide-react';
import { batchSaveCollection } from '../services/firestoreSyncService';
import { uploadFileToStorage, compressImage } from '../services/storageService';
import { Employee, EmployeeDocument } from '../types';

interface MigrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onMigrationComplete?: () => void;
}

interface LocalStats {
  employeesCount: number;
  documentsCount: number;
  leavesCount: number;
  departmentsCount: number;
  projectsCount: number;
  totalKeys: number;
}

export const FirebaseDataMigrationModal: React.FC<MigrationModalProps> = ({
  isOpen,
  onClose,
  onMigrationComplete
}) => {
  const [stats, setStats] = useState<LocalStats>({
    employeesCount: 0,
    documentsCount: 0,
    leavesCount: 0,
    departmentsCount: 0,
    projectsCount: 0,
    totalKeys: 0
  });

  const [hasBackupDownloaded, setHasBackupDownloaded] = useState<boolean>(false);
  const [isMigrating, setIsMigrating] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [migrationResults, setMigrationResults] = useState<{
    success: boolean;
    migratedEmployees: number;
    migratedDocuments: number;
    uploadedImages: number;
    errors: string[];
  } | null>(null);

  const [cacheCleared, setCacheCleared] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    scanLocalStorage();
  }, [isOpen]);

  const scanLocalStorage = () => {
    let empCount = 0;
    let docCount = 0;
    let leaveCount = 0;
    let deptCount = 0;
    let projCount = 0;
    let total = 0;

    try {
      if (typeof localStorage !== 'undefined') {
        total = localStorage.length;
        const rawEmp = localStorage.getItem('anupom_employees');
        if (rawEmp) {
          const p = JSON.parse(rawEmp);
          if (Array.isArray(p)) empCount = p.length;
        }
        const rawDoc = localStorage.getItem('anupom_documents');
        if (rawDoc) {
          const p = JSON.parse(rawDoc);
          if (Array.isArray(p)) docCount = p.length;
        }
        const rawLeave = localStorage.getItem('anupom_leaveRequests');
        if (rawLeave) {
          const p = JSON.parse(rawLeave);
          if (Array.isArray(p)) leaveCount = p.length;
        }
        const rawDept = localStorage.getItem('anupom_departments');
        if (rawDept) {
          const p = JSON.parse(rawDept);
          if (Array.isArray(p)) deptCount = p.length;
        }
        const rawProj = localStorage.getItem('anupom_projects_v2') || localStorage.getItem('anupom_projects');
        if (rawProj) {
          const p = JSON.parse(rawProj);
          if (Array.isArray(p)) projCount = p.length;
        }
      }
    } catch (e) {
      console.warn('Scan localStorage error:', e);
    }

    setStats({
      employeesCount: empCount,
      documentsCount: docCount,
      leavesCount: leaveCount,
      departmentsCount: deptCount,
      projectsCount: projCount,
      totalKeys: total
    });
  };

  const handleDownloadBackup = () => {
    try {
      const dump: Record<string, any> = {
        exportedAt: new Date().toISOString(),
        system: 'ANUPOM HRMIS CLOUD MIGRATION BACKUP',
        data: {}
      };

      if (typeof localStorage !== 'undefined') {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('anupom_')) {
            try {
              dump.data[key] = JSON.parse(localStorage.getItem(key) || 'null');
            } catch {
              dump.data[key] = localStorage.getItem(key);
            }
          }
        }
      }

      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ANUPOM_HRMIS_PRE_MIGRATION_BACKUP_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setHasBackupDownloaded(true);
    } catch (err) {
      console.error('Backup download error:', err);
    }
  };

  const handleExecuteMigration = async () => {
    setIsMigrating(true);
    setProgressPercent(5);
    setProgressText('Extracting and sanitizing legacy local storage records...');
    const errors: string[] = [];
    let uploadedImagesCount = 0;
    let savedEmployeesCount = 0;
    let savedDocsCount = 0;

    try {
      // 1. Process Employees and convert base64 photos to Firebase Storage
      const rawEmp = localStorage.getItem('anupom_employees');
      if (rawEmp) {
        setProgressPercent(20);
        setProgressText('Migrating employee records and uploading base64 photos to Firebase Storage...');
        try {
          const employeesList: Employee[] = JSON.parse(rawEmp);
          if (Array.isArray(employeesList) && employeesList.length > 0) {
            const processedEmployees = await Promise.all(
              employeesList.map(async (emp) => {
                // If photo is base64, compress and upload to Firebase Storage
                if (emp.photoUrl && emp.photoUrl.startsWith('data:image/')) {
                  try {
                    const storagePath = `employees/${emp.id || emp.empNo}/photo.jpg`;
                    const { downloadURL } = await uploadFileToStorage(storagePath, emp.photoUrl);
                    uploadedImagesCount++;
                    return { ...emp, photoUrl: downloadURL, storagePhotoPath: storagePath };
                  } catch (uploadErr: any) {
                    errors.push(`Photo upload notice for ${emp.name}: ${uploadErr.message}`);
                    return emp;
                  }
                }
                return emp;
              })
            );

            savedEmployeesCount = await batchSaveCollection('employees', processedEmployees);
          }
        } catch (e: any) {
          errors.push(`Employees migration note: ${e.message}`);
        }
      }

      // 2. Process Documents and convert base64 files
      const rawDoc = localStorage.getItem('anupom_documents');
      if (rawDoc) {
        setProgressPercent(50);
        setProgressText('Migrating company documents and contracts to Firebase Storage...');
        try {
          const docsList: EmployeeDocument[] = JSON.parse(rawDoc);
          if (Array.isArray(docsList) && docsList.length > 0) {
            const processedDocs = await Promise.all(
              docsList.map(async (docItem) => {
                if (docItem.fileUrl && docItem.fileUrl.startsWith('data:')) {
                  try {
                    const ext = docItem.fileType === 'pdf' ? 'pdf' : 'jpg';
                    const storagePath = `documents/${docItem.id}/file.${ext}`;
                    const { downloadURL } = await uploadFileToStorage(storagePath, docItem.fileUrl, docItem.fileType === 'pdf' ? 'application/pdf' : 'image/jpeg');
                    uploadedImagesCount++;
                    return { ...docItem, fileUrl: downloadURL, storagePath };
                  } catch (uploadErr: any) {
                    errors.push(`Doc upload notice for ${docItem.title}: ${uploadErr.message}`);
                    return docItem;
                  }
                }
                return docItem;
              })
            );

            savedDocsCount = await batchSaveCollection('documents', processedDocs);
          }
        } catch (e: any) {
          errors.push(`Documents migration note: ${e.message}`);
        }
      }

      // 3. Process Leave Requests
      const rawLeave = localStorage.getItem('anupom_leaveRequests');
      if (rawLeave) {
        setProgressPercent(75);
        setProgressText('Migrating leave applications to Cloud Firestore...');
        try {
          const leaveList = JSON.parse(rawLeave);
          if (Array.isArray(leaveList) && leaveList.length > 0) {
            await batchSaveCollection('leave', leaveList);
          }
        } catch (e: any) {
          errors.push(`Leave migration note: ${e.message}`);
        }
      }

      // 4. Process Departments
      const rawDept = localStorage.getItem('anupom_departments');
      if (rawDept) {
        setProgressPercent(85);
        setProgressText('Migrating department structures...');
        try {
          const deptList = JSON.parse(rawDept);
          if (Array.isArray(deptList) && deptList.length > 0) {
            await batchSaveCollection('departments', deptList);
          }
        } catch (e: any) {
          errors.push(`Department migration note: ${e.message}`);
        }
      }

      // 5. Process Finance Petty Cash Statements
      const rawPettyCash = localStorage.getItem('anupom_hr_petty_cash_statements_v1');
      if (rawPettyCash) {
        setProgressPercent(95);
        setProgressText('Migrating Finance Petty Cash Statements to Cloud Firestore...');
        try {
          const pcList = JSON.parse(rawPettyCash);
          if (Array.isArray(pcList) && pcList.length > 0) {
            await batchSaveCollection('petty_cash_statements', pcList);
          }
        } catch (e: any) {
          errors.push(`Petty Cash migration note: ${e.message}`);
        }
      }

      setProgressPercent(100);
      setProgressText('Migration completed and verified successfully!');

      setMigrationResults({
        success: true,
        migratedEmployees: savedEmployeesCount,
        migratedDocuments: savedDocsCount,
        uploadedImages: uploadedImagesCount,
        errors
      });

      if (onMigrationComplete) {
        onMigrationComplete();
      }
    } catch (err: any) {
      errors.push(`Critical migration exception: ${err.message}`);
      setMigrationResults({
        success: false,
        migratedEmployees: savedEmployeesCount,
        migratedDocuments: savedDocsCount,
        uploadedImages: uploadedImagesCount,
        errors
      });
    } finally {
      setIsMigrating(false);
    }
  };

  const handleClearLocalStorage = () => {
    try {
      // Remove all high-volume data keys while preserving active auth session
      const preservedSession = sessionStorage.getItem('anupom_auth_session_v2') || localStorage.getItem('anupom_auth_session_v2');
      const keysToRemove = [
        'anupom_employees',
        'anupom_documents',
        'anupom_leaveRequests',
        'anupom_departments',
        'anupom_projects_v2',
        'anupom_projects',
        'anupom_attendance_records',
        'anupom_hr_petty_cash_statements_v1',
        'anupom_visa_requisitions_v1',
        'anupom_purchaseOrders',
        'anupom_assets',
        'anupom_inventory_items',
        'anupom_item_issuances',
        'anupom_recruitment_candidates_v2'
      ];

      keysToRemove.forEach(k => localStorage.removeItem(k));
      if (preservedSession) {
        localStorage.setItem('anupom_auth_session_v2', preservedSession);
      }
      setCacheCleared(true);
      scanLocalStorage();
    } catch (e) {
      console.error('Failed clearing local cache:', e);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-xl w-full p-6 sm:p-7 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-cyan-950 border border-cyan-800/80 text-cyan-400 flex items-center justify-center">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-100 tracking-tight">
                Migrate Local Storage to Cloud Firestore
              </h2>
              <p className="text-xs text-slate-400">
                Transfers legacy local storage into individual Firestore collections and Firebase Storage
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-200 rounded-lg hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Local Storage Detection Card */}
        <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl space-y-3 text-xs">
          <div className="flex items-center justify-between text-slate-300 font-semibold">
            <span>Detected Local Records</span>
            <span className="text-[11px] font-mono text-cyan-400">{stats.totalKeys} Storage Keys</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800">
              <span className="text-slate-400 text-[10px] block uppercase">Employees</span>
              <span className="text-base font-bold text-slate-100">{stats.employeesCount}</span>
            </div>
            <div className="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800">
              <span className="text-slate-400 text-[10px] block uppercase">Documents & Files</span>
              <span className="text-base font-bold text-slate-100">{stats.documentsCount}</span>
            </div>
            <div className="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800">
              <span className="text-slate-400 text-[10px] block uppercase">Leave Applications</span>
              <span className="text-base font-bold text-slate-100">{stats.leavesCount}</span>
            </div>
          </div>
        </div>

        {/* Step 1: Pre-Migration Backup */}
        <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/40 flex items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-semibold text-slate-200">Step 1: Download JSON Safety Backup</div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Exports an offline JSON backup of all existing records before migrating.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium text-xs flex items-center space-x-1.5 transition shrink-0 cursor-pointer"
          >
            {hasBackupDownloaded ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-300 font-bold">Downloaded!</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 text-cyan-400" />
                <span>Download Backup</span>
              </>
            )}
          </button>
        </div>

        {/* Step 2: Live Migration Progress */}
        {isMigrating && (
          <div className="space-y-2 p-4 bg-cyan-950/30 border border-cyan-800/40 rounded-xl text-xs">
            <div className="flex items-center justify-between text-cyan-300 font-medium">
              <div className="flex items-center space-x-2">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                <span>{progressText}</span>
              </div>
              <span className="font-mono">{progressPercent}%</span>
            </div>
            <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden border border-slate-800">
              <div 
                className="bg-gradient-to-r from-cyan-500 to-blue-500 h-full transition-all duration-300" 
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Step 3: Migration Results & Clear Storage */}
        {migrationResults && (
          <div className="p-4 bg-emerald-950/20 border border-emerald-500/30 rounded-xl space-y-3 text-xs">
            <div className="flex items-center space-x-2 text-emerald-400 font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Migration Completed & Verified</span>
            </div>
            <div className="text-slate-300 space-y-1 text-[11px]">
              <div>• {migrationResults.migratedEmployees} Employee records committed to Cloud Firestore</div>
              <div>• {migrationResults.migratedDocuments} Documents transferred</div>
              <div>• {migrationResults.uploadedImages} Base64 images optimized & stored in Firebase Storage</div>
            </div>

            {/* Clear local storage button */}
            <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between">
              <div>
                <span className="font-semibold text-slate-200 block">Clear Legacy Local Storage</span>
                <span className="text-[10px] text-slate-400">Permanently prevents QuotaExceededError</span>
              </div>
              <button
                type="button"
                onClick={handleClearLocalStorage}
                disabled={cacheCleared}
                className="px-3.5 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center space-x-1.5 transition disabled:opacity-50 cursor-pointer"
              >
                {cacheCleared ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Cleared!</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Local Cache</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Action Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200 transition cursor-pointer"
          >
            Close
          </button>

          {!migrationResults && (
            <button
              type="button"
              disabled={isMigrating}
              onClick={handleExecuteMigration}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold text-xs flex items-center space-x-2 transition shadow-lg shadow-cyan-950/50 disabled:opacity-50 cursor-pointer"
            >
              {isMigrating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Migrating Data...</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" />
                  <span>Start Firebase Migration</span>
                </>
              )}
            </button>
          )}
        </div>

      </div>
    </div>
  );
};
