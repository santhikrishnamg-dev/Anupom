import React, { useState, useRef } from 'react';
import { 
  X, 
  Upload, 
  FileSpreadsheet, 
  Download, 
  CheckCircle,
  CheckCircle2, 
  AlertTriangle, 
  AlertCircle, 
  Trash2, 
  RotateCcw, 
  FileText, 
  Users, 
  Building2, 
  Briefcase, 
  DollarSign, 
  Info,
  ChevronRight,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  FileCheck
} from 'lucide-react';
import { ExcelDownloadIcon } from './FileDownloadIcons';
import { 
  downloadExcelTemplate, 
  downloadCSVTemplate, 
  exportEmployeesToExcel, 
  parseEmployeeExcelFile, 
  ParsedEmployeeResult,
  TEMPLATE_COLUMNS,
  formatDateToDDMMYYYY
} from '../utils/excelEmployeeTemplate';
import { Employee, EmployeeCategory } from '../types';
import { getCategoryStyle } from '../utils/categoryUtils';
import { useHR } from '../context/HRContext';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface EmployeeExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  employees?: Employee[];
  onBulkAddEmployees?: (employees: Omit<Employee, 'id'>[]) => void;
  onReplaceAllEmployees?: (employees: Omit<Employee, 'id'>[]) => void;
  onClearAllEmployees?: () => void;
}

export const EmployeeExcelImportModal: React.FC<EmployeeExcelImportModalProps> = ({
  isOpen,
  onClose,
  employees: propEmployees,
  onBulkAddEmployees: propBulkAdd,
  onReplaceAllEmployees: propReplaceAll,
  onClearAllEmployees: propClearAll
}) => {
  const hr = useHR();
  const employees = propEmployees || hr.employees;
  const onBulkAddEmployees = propBulkAdd || hr.bulkAddEmployees;
  const onReplaceAllEmployees = propReplaceAll || hr.replaceAllEmployees;
  const onClearAllEmployees = propClearAll || hr.clearAllEmployees;
  const [activeTab, setActiveTab] = useState<'import' | 'templates' | 'wipe'>('import');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedEmployeeResult | null>(null);
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await processFile(file);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      await processFile(file);
    }
  };

  const processFile = async (file: File) => {
    setIsParsing(true);
    setParseError(null);
    setSuccessMessage(null);
    try {
      const result = await parseEmployeeExcelFile(file);
      setParsedResult(result);
    } catch (err: any) {
      console.error('Error parsing spreadsheet:', err);
      setParseError(err.message || 'Failed to read spreadsheet file. Please verify format.');
      setParsedResult(null);
    } finally {
      setIsParsing(false);
    }
  };

  const handleExecuteImport = () => {
    if (!parsedResult || parsedResult.validRows.length === 0) return;

    const newEmployees = parsedResult.validRows.map(r => r.data);
    if (importMode === 'replace') {
      onReplaceAllEmployees(newEmployees);
      setSuccessMessage(`Successfully replaced directory with ${newEmployees.length} employees from "${parsedResult.fileName}".`);
    } else {
      onBulkAddEmployees(newEmployees);
      setSuccessMessage(`Successfully imported and added ${newEmployees.length} employees to the roster.`);
    }

    setParsedResult(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setTimeout(() => {
      onClose();
    }, 1800);
  };

  const handleConfirmClear = () => {
    onClearAllEmployees();
    setShowClearConfirm(false);
    setSuccessMessage('All employee records and linked historical documents have been cleared.');
    setTimeout(() => {
      onClose();
    }, 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                Excel Employee Management & Template Center
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono font-normal">
                  Qatar WPS Compliant
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Bulk add, import via Excel/CSV, download official templates, or reset workforce records.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-2 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Tabs Navigation */}
        <div className="flex border-b border-slate-800 px-6 bg-slate-950/30 gap-2">
          <button
            onClick={() => { setActiveTab('import'); setSuccessMessage(null); }}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition flex items-center gap-2 ${
              activeTab === 'import'
                ? 'border-amber-400 text-amber-400 bg-amber-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Upload className="w-4 h-4" />
            Import Excel / CSV
            {parsedResult && (
              <span className="px-1.5 py-0.2 bg-emerald-500/20 text-emerald-300 rounded text-[10px] font-mono font-bold">
                {parsedResult.validRows.length} Ready
              </span>
            )}
          </button>

          <button
            onClick={() => { setActiveTab('templates'); setSuccessMessage(null); }}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition flex items-center gap-2 ${
              activeTab === 'templates'
                ? 'border-amber-400 text-amber-400 bg-amber-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Download className="w-4 h-4" />
            Download Excel Templates & Guidelines
          </button>

          <button
            onClick={() => { setActiveTab('wipe'); setSuccessMessage(null); }}
            className={`py-3 px-4 text-xs font-semibold border-b-2 transition flex items-center gap-2 ml-auto ${
              activeTab === 'wipe'
                ? 'border-rose-500 text-rose-400 bg-rose-500/5'
                : 'border-transparent text-slate-400 hover:text-rose-300'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            Clear All Employees ({employees.length})
          </button>
        </div>

        {/* Success Alert Banner */}
        {successMessage && (
          <div className="mx-6 mt-4 p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center justify-between text-emerald-300 text-xs animate-fadeIn">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              <span className="font-semibold">{successMessage}</span>
            </div>
            <button 
              onClick={() => setSuccessMessage(null)}
              className="text-emerald-400 hover:text-emerald-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Tab Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          
          {/* TAB 1: IMPORT EXCEL / CSV */}
          {activeTab === 'import' && (
            <div className="space-y-6">
              
              {/* Quick Template Download Banner */}
              <div className="bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-slate-900 border border-amber-500/30 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Step 1: Get the Official Template</span>
                    <span className="px-2 py-0.5 bg-amber-400/20 text-amber-300 rounded text-[10px] font-semibold">Recommended</span>
                    <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 rounded text-[10px] font-mono font-bold">
                      Date Format: DD-MM-YYYY
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Download the pre-formatted Excel template with standard <strong className="text-amber-300">DD-MM-YYYY</strong> date format (e.g. 15-01-2023), 33 required columns, sample rows, and Qatar WPS breakdown.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => downloadExcelTemplate(hr.company?.name)}
                    className="group px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 shadow-lg shadow-amber-500/10 transition"
                  >
                    <ExcelDownloadIcon size={18} />
                    <span>Download Excel (.xlsx)</span>
                  </button>
                  <button
                    onClick={() => downloadCSVTemplate(hr.company?.name)}
                    className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-lg text-xs flex items-center gap-1.5 border border-slate-700 transition"
                  >
                    <FileText className="w-3.5 h-3.5 text-slate-400" />
                    Download CSV
                  </button>
                </div>
              </div>

              {/* Upload Drop Zone */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                  <span>Step 2: Upload your populated Excel or CSV file</span>
                  {employees.length > 0 && (
                    <span className="text-slate-400 text-[11px]">
                      Current Active Roster: <strong className="text-white">{employees.length}</strong> employees
                    </span>
                  )}
                </div>

                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition flex flex-col items-center justify-center space-y-3 ${
                    isDragging
                      ? 'border-amber-400 bg-amber-500/10 scale-[0.99]'
                      : 'border-slate-700 hover:border-amber-500/60 bg-slate-950/50 hover:bg-slate-950'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx, .xls, .csv"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div className="p-4 bg-slate-800/80 rounded-2xl border border-slate-700 text-amber-400">
                    <Upload className="w-8 h-8" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">
                      Click to browse or drag and drop your spreadsheet here
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Supports Microsoft Excel (<strong className="text-slate-300">.xlsx, .xls</strong>) and Comma-Separated Values (<strong className="text-slate-300">.csv</strong>)
                    </p>
                  </div>
                  <div className="flex items-center gap-2 pt-2 text-[11px] text-slate-500">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Automatic header normalization & Qatar WPS salary calculation
                  </div>
                </div>
              </div>

              {/* Parsing State */}
              {isParsing && (
                <div className="p-6 bg-slate-950 rounded-xl border border-slate-800 text-center space-y-2">
                  <div className="inline-block w-6 h-6 border-2 border-amber-400 border-t-transparent rounded-full animate-spin"></div>
                  <p className="text-xs text-slate-300 font-semibold">Parsing spreadsheet rows and validating fields...</p>
                </div>
              )}

              {/* Parse Error */}
              {parseError && (
                <div className="p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-start space-x-3 text-rose-300 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                  <div>
                    <strong className="block text-rose-200">Failed to Parse Spreadsheet</strong>
                    {parseError}
                  </div>
                </div>
              )}

              {/* Parsed Result Preview */}
              {parsedResult && (
                <div className="space-y-4 pt-2 border-t border-slate-800 animate-fadeIn">
                  
                  {/* Summary Bar */}
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center space-x-3">
                      <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg">
                        <FileCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-white">File: {parsedResult.fileName}</div>
                        <div className="text-[11px] text-slate-400">
                          {parsedResult.summary.total} rows detected •{' '}
                          <span className="text-emerald-400 font-bold">{parsedResult.summary.valid} valid to import</span>
                          {parsedResult.summary.invalid > 0 && (
                            <span className="text-rose-400 font-bold ml-1">• {parsedResult.summary.invalid} with errors</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="text-right pr-3 border-r border-slate-800">
                        <div className="text-[10px] text-slate-500 uppercase font-semibold">Total Monthly Gross</div>
                        <div className="text-xs font-bold text-amber-400 font-mono">
                          QAR {parsedResult.summary.totalMonthlyGross.toLocaleString()}
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        {Object.entries(parsedResult.summary.categories).map(([cat, count]) => (
                          <span 
                            key={cat}
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getCategoryStyle(cat as EmployeeCategory)}`}
                          >
                            {cat}: {count}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Mode Selector */}
                  <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-2">
                    <label className="text-xs font-semibold text-slate-300 block">
                      Choose Import Action:
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label 
                        className={`p-3 rounded-xl border cursor-pointer flex items-start gap-3 transition ${
                          importMode === 'append'
                            ? 'bg-amber-500/10 border-amber-500/40 text-white'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="importMode"
                          value="append"
                          checked={importMode === 'append'}
                          onChange={() => setImportMode('append')}
                          className="mt-1 accent-amber-500"
                        />
                        <div>
                          <span className="text-xs font-bold block text-slate-200">Append / Add to Existing ({employees.length})</span>
                          <span className="text-[11px] text-slate-400">Adds valid rows to current workforce. Skips duplicate employee numbers.</span>
                        </div>
                      </label>

                      <label 
                        className={`p-3 rounded-xl border cursor-pointer flex items-start gap-3 transition ${
                          importMode === 'replace'
                            ? 'bg-amber-500/10 border-amber-500/40 text-white'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="importMode"
                          value="replace"
                          checked={importMode === 'replace'}
                          onChange={() => setImportMode('replace')}
                          className="mt-1 accent-amber-500"
                        />
                        <div>
                          <span className="text-xs font-bold block text-slate-200">Replace Entire Workforce</span>
                          <span className="text-[11px] text-slate-400">Clears current roster and sets the imported rows as your new master workforce.</span>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Rows Preview Table */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-300 flex items-center justify-between">
                      <span>Parsed Data Preview (First 15 Rows)</span>
                      <span className="text-[11px] text-slate-500 font-mono">
                        Showing {Math.min(15, parsedResult.allRows.length)} of {parsedResult.allRows.length} rows
                      </span>
                    </div>

                    <div className="border border-slate-800 rounded-xl overflow-x-auto max-h-72">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400 sticky top-0 border-b border-slate-800">
                          <tr>
                            <th className="p-2.5 font-semibold">Row</th>
                            <th className="p-2.5 font-semibold">Status</th>
                            <th className="p-2.5 font-semibold">Emp No</th>
                            <th className="p-2.5 font-semibold">Name</th>
                            <th className="p-2.5 font-semibold">Designation</th>
                            <th className="p-2.5 font-semibold">Department</th>
                            <th className="p-2.5 font-semibold">Category</th>
                            <th className="p-2.5 font-semibold text-right">Basic (QAR)</th>
                            <th className="p-2.5 font-semibold text-right">Gross (QAR)</th>
                            <th className="p-2.5 font-semibold">Joining (DD-MM-YYYY)</th>
                            <th className="p-2.5 font-semibold">QID Expiry (DD-MM-YYYY)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                          {parsedResult.allRows.slice(0, 15).map((row, idx) => (
                            <tr 
                              key={idx} 
                              className={row.isValid ? 'hover:bg-slate-800/40' : 'bg-rose-500/5 hover:bg-rose-500/10'}
                            >
                              <td className="p-2.5 text-slate-500 font-mono">#{row.rowNumber}</td>
                              <td className="p-2.5 font-sans">
                                {row.isValid ? (
                                  <span className="text-emerald-400 flex items-center gap-1 font-semibold text-[10px]">
                                    <CheckCircle2 className="w-3 h-3" /> Valid
                                  </span>
                                ) : (
                                  <span className="text-rose-400 flex items-center gap-1 font-semibold text-[10px]" title={row.errors.join(', ')}>
                                    <AlertCircle className="w-3 h-3" /> Error ({row.errors.length})
                                  </span>
                                )}
                              </td>
                              <td className="p-2.5 font-bold text-amber-400">{row.data.empNo}</td>
                              <td className="p-2.5 text-white font-sans font-medium">{row.data.name}</td>
                              <td className="p-2.5 text-slate-300 font-sans">{row.data.designation}</td>
                              <td className="p-2.5 text-slate-400 font-sans">{row.data.department}</td>
                              <td className="p-2.5 font-sans">
                                <span className={`px-1.5 py-0.5 rounded text-[10px] ${getCategoryStyle(row.data.category || 'Staff')}`}>
                                  {row.data.category}
                                </span>
                              </td>
                              <td className="p-2.5 text-right text-slate-300">
                                {row.data.basicSalary.toLocaleString()}
                              </td>
                              <td className="p-2.5 text-right font-bold text-emerald-400">
                                {row.data.grossSalary.toLocaleString()}
                              </td>
                              <td className="p-2.5 text-amber-300 font-mono">
                                {formatDateToDDMMYYYY(row.data.doj)}
                              </td>
                              <td className="p-2.5 text-slate-300 font-mono">
                                {formatDateToDDMMYYYY(row.data.qidExpiry)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex items-center justify-between pt-4 border-t border-slate-800">
                    <button
                      onClick={() => { setParsedResult(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold transition"
                    >
                      Clear Uploaded File
                    </button>

                    <button
                      disabled={parsedResult.validRows.length === 0}
                      onClick={handleExecuteImport}
                      className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-amber-500/20 transition"
                    >
                      <CheckCircle className="w-4 h-4" />
                      Import {parsedResult.validRows.length} Valid Employees Now
                    </button>
                  </div>

                </div>
              )}

            </div>
          )}

          {/* TAB 2: TEMPLATES & GUIDELINES */}
          {activeTab === 'templates' && (
            <div className="space-y-6">
              
              {/* Template Download Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* Excel Template Card */}
                <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 hover:border-amber-500/40 transition space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="p-2.5 bg-emerald-500/10 text-emerald-400 rounded-xl border border-emerald-500/20">
                      <FileSpreadsheet className="w-6 h-6" />
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                      .XLSX FORMAT
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Full Microsoft Excel Template</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Includes 3 formatted sheets: Blank Template with column headers, 3 pre-filled sample employees, and detailed import guidelines.
                    </p>
                  </div>
                  <button
                    onClick={() => downloadExcelTemplate(hr.company?.name)}
                    className="group w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-2 shadow transition"
                  >
                    <ExcelDownloadIcon size={18} />
                    <span>Download Excel Template (.xlsx)</span>
                  </button>
                </div>

                {/* CSV Template Card */}
                <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 hover:border-amber-500/40 transition space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="p-2.5 bg-sky-500/10 text-sky-400 rounded-xl border border-sky-500/20">
                      <FileText className="w-6 h-6" />
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] bg-sky-500/20 text-sky-300 font-mono font-bold">
                      .CSV FORMAT
                    </span>
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Standard CSV Template</h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Universal UTF-8 CSV formatted with all 33 employee attributes and sample rows for lightweight editing and script imports.
                    </p>
                  </div>
                  <button
                    onClick={() => downloadCSVTemplate(hr.company?.name)}
                    className="w-full py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-2 shadow transition"
                  >
                    <Download className="w-4 h-4" />
                    Download CSV Template (.csv)
                  </button>
                </div>

              </div>

              {/* Column Specification Guide */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Info className="w-4 h-4 text-amber-400" />
                    Spreadsheet Columns Reference Guide ({TEMPLATE_COLUMNS.length} Fields)
                  </h3>
                  <span className="text-[11px] text-amber-400 font-semibold">* Required Fields</span>
                </div>

                <div className="border border-slate-800 rounded-xl overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-xs">
                    <thead className="bg-slate-950 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="p-3 font-semibold">Column Header</th>
                        <th className="p-3 font-semibold">Internal Field</th>
                        <th className="p-3 font-semibold">Description & Allowed Formats</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 bg-slate-900/60 text-slate-300">
                      {TEMPLATE_COLUMNS.map((col, i) => (
                        <tr key={i} className="hover:bg-slate-800/30">
                          <td className="p-3 font-bold text-white font-mono text-[11px]">
                            {col.header}
                          </td>
                          <td className="p-3 text-amber-400 font-mono text-[11px]">
                            {col.key}
                          </td>
                          <td className="p-3 text-slate-400 text-xs">
                            {col.note}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

          {/* TAB 3: WIPE / RESET WORKFORCE */}
          {activeTab === 'wipe' && (
            <div className="space-y-6">
              
              <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-5 space-y-3">
                <div className="flex items-center space-x-3 text-rose-400">
                  <AlertTriangle className="w-6 h-6 shrink-0" />
                  <h3 className="text-sm font-bold text-white">Reset & Clear All Employee Data</h3>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  This action will permanently purge all <strong className="text-white">{employees.length}</strong> employee profiles, linked document vault attachments, loan records, leave applications, and attendance histories from this system.
                </p>
                <div className="text-[11px] text-rose-300 bg-rose-950/40 p-3 rounded-lg border border-rose-900/50">
                  ⚠️ Note: After clearing, the directory will be completely empty (0 employees). You can immediately populate it by uploading an Excel template with your actual company workforce.
                </div>
              </div>

              {/* Export backup first recommendation */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-white">Need a backup of current data first?</div>
                  <div className="text-[11px] text-slate-400">Download the current {employees.length} employee records as an Excel file before clearing.</div>
                </div>
                <button
                  onClick={() => exportEmployeesToExcel(employees, undefined, true, hr.company?.name)}
                  disabled={employees.length === 0}
                  className="group px-3.5 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 font-semibold rounded-lg text-xs flex items-center gap-2 border border-slate-700 transition"
                >
                  <ExcelDownloadIcon size={18} />
                  <span>Export Backup (.xlsx)</span>
                </button>
              </div>

              {/* Confirmation Button */}
              {!showClearConfirm ? (
                <button
                  onClick={() => setShowClearConfirm(true)}
                  disabled={employees.length === 0}
                  className="w-full py-3 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-rose-600/20 transition"
                >
                  <Trash2 className="w-4 h-4" />
                  Clear All {employees.length} Employees From System
                </button>
              ) : (
                <div className="p-4 bg-rose-950/60 border border-rose-600 rounded-xl space-y-3 animate-fadeIn text-center">
                  <p className="text-xs font-bold text-white">
                    Are you absolutely sure you want to delete all {employees.length} employees?
                  </p>
                  <div className="flex items-center justify-center gap-3">
                    <button
                      onClick={() => setShowClearConfirm(false)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold transition"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleConfirmClear}
                      className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Yes, Clear All Employees Now
                    </button>
                  </div>
                </div>
              )}

            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-slate-800 flex items-center justify-between bg-slate-950/60 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span>{hr.company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} HR • WPS & Qatar Labour Law Format</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold transition"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
