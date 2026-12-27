import React, { useState, useRef } from 'react';
import { DailyProgressReportRecord, DPRParsedExcelData } from '../types';
import { parseDPRExcelFile, downloadDPRTemplateExcel } from '../utils/dprExportUtils';
import { 
  Upload, 
  FileSpreadsheet, 
  Download, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  Layers, 
  Package, 
  Calendar, 
  Users, 
  CloudSun, 
  ArrowRight,
  RefreshCw,
  FileCheck,
  Info
} from 'lucide-react';
import { useHR } from '../context/HRContext';

interface DPRExcelUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeDPR: DailyProgressReportRecord | null;
  onImportSuccess: (parsedData: DPRParsedExcelData, mergeMode: 'merge' | 'replace') => void;
}

export const DPRExcelUploadModal: React.FC<DPRExcelUploadModalProps> = ({
  isOpen,
  onClose,
  activeDPR,
  onImportSuccess
}) => {
  const { company } = useHR();
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parsedData, setParsedData] = useState<DPRParsedExcelData | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mergeMode, setMergeMode] = useState<'merge' | 'replace'>('merge');

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const processFile = async (file: File) => {
    const validExtensions = ['.xlsx', '.xls', '.csv'];
    const hasValidExt = validExtensions.some(ext => file.name.toLowerCase().endsWith(ext));
    if (!hasValidExt) {
      setErrorMessage('Please upload a valid Excel file (.xlsx, .xls) or CSV file.');
      return;
    }

    setSelectedFile(file);
    setIsParsing(true);
    setErrorMessage(null);

    try {
      const data = await parseDPRExcelFile(file);
      if (data.activities.length === 0 && data.materials.length === 0 && Object.keys(data.dailyAttendanceWorkers || {}).length === 0) {
        setErrorMessage('No valid date-wise daily progress or material rows recognized in this file. Please use our standard template format.');
        setParsedData(null);
      } else {
        setParsedData(data);
      }
    } catch (err: any) {
      console.error('Error parsing DPR Excel:', err);
      setErrorMessage(err.message || 'Failed to parse Excel file. Please ensure valid file format.');
      setParsedData(null);
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  const handleConfirmImport = () => {
    if (!parsedData) return;
    onImportSuccess(parsedData, mergeMode);
    onClose();
    // Reset state
    setSelectedFile(null);
    setParsedData(null);
  };

  const handleReset = () => {
    setSelectedFile(null);
    setParsedData(null);
    setErrorMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-5 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-blue-400">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                Date-Wise DPR Excel Upload
              </h2>
              <p className="text-xs text-slate-400">
                Target Sheet: <span className="text-amber-300 font-semibold">{activeDPR?.projectName} ({activeDPR?.month})</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-slate-800">

          {/* Template Download Notice */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-blue-50/70 border border-blue-200 rounded-xl">
            <div className="flex items-start gap-3">
              <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold text-blue-900">Standard DPR Excel Template</h4>
                <p className="text-xs text-blue-700 mt-0.5">
                  Includes both <strong>Date-Wise Daily Log</strong> (row-by-row) and <strong>31-Day Matrix</strong> formatted sheets.
                </p>
              </div>
            </div>
            <button
              onClick={() => downloadDPRTemplateExcel(company?.name)}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-2 transition-colors shrink-0 shadow-sm"
            >
              <Download className="w-4 h-4" />
              Download Excel Template
            </button>
          </div>

          {!parsedData ? (
            /* Upload Drop Area */
            <div>
              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all flex flex-col items-center justify-center ${
                  dragActive 
                    ? 'border-blue-500 bg-blue-50/50 scale-[0.99]' 
                    : 'border-slate-300 hover:border-blue-400 hover:bg-slate-50/80 bg-white'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  className="hidden"
                  onChange={handleFileChange}
                />

                <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-600 mb-3 shadow-inner">
                  {isParsing ? (
                    <RefreshCw className="w-7 h-7 text-blue-600 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-7 h-7 text-blue-600" />
                  )}
                </div>

                <p className="text-sm font-bold text-slate-900">
                  {isParsing ? 'Analyzing Excel Sheets & Mapping Dates...' : 'Click or Drag & Drop Excel File here'}
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  Supports .xlsx, .xls, and .csv files with date-wise rows (Days 1-31) or 31-day horizontal matrix tables.
                </p>

                <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-400 font-medium">
                  <span className="px-2 py-0.5 bg-slate-100 rounded text-slate-600">Row-by-Row Date Log</span>
                  <span>•</span>
                  <span className="px-2 py-0.5 bg-slate-100 rounded text-slate-600">31-Day Progress Matrix</span>
                </div>
              </div>

              {errorMessage && (
                <div className="mt-4 p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Import Error: </span>
                    {errorMessage}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Parsed Summary & Verification View */
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    <FileCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-emerald-950 truncate max-w-xs sm:max-w-md">
                      {parsedData.fileName}
                    </h4>
                    <p className="text-[11px] text-emerald-700">
                      Successfully parsed {parsedData.totalRowsParsed} data entries across {parsedData.recognizedDatesCount} recognized date cells.
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleReset}
                  className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 hover:bg-white rounded-lg transition-colors"
                >
                  Choose Different File
                </button>
              </div>

              {/* Data Extraction Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
                    <Layers className="w-3.5 h-3.5 text-emerald-600" />
                    Activities
                  </div>
                  <p className="text-lg font-black text-slate-900 mt-1">{parsedData.activities.length}</p>
                  <p className="text-[10px] text-slate-500 truncate">Scope items detected</p>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
                    <Package className="w-3.5 h-3.5 text-indigo-600" />
                    Materials
                  </div>
                  <p className="text-lg font-black text-slate-900 mt-1">{parsedData.materials.length}</p>
                  <p className="text-[10px] text-slate-500 truncate">Consumable items</p>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
                    <Users className="w-3.5 h-3.5 text-blue-600" />
                    Manpower Days
                  </div>
                  <p className="text-lg font-black text-slate-900 mt-1">
                    {Object.keys(parsedData.dailyAttendanceWorkers || {}).length}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate">Daily attendance logs</p>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
                    <Calendar className="w-3.5 h-3.5 text-amber-600" />
                    Date Entries
                  </div>
                  <p className="text-lg font-black text-slate-900 mt-1">
                    {parsedData.recognizedDatesCount}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate">Individual day quantities</p>
                </div>
              </div>

              {/* Import Mode Selector */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                  Import Behavior Mode:
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                      mergeMode === 'merge'
                        ? 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="mergeMode"
                      value="merge"
                      checked={mergeMode === 'merge'}
                      onChange={() => setMergeMode('merge')}
                      className="mt-0.5 text-blue-600"
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900">Merge with Existing Data (Recommended)</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-normal">
                        Updates day values for matched items and adds new items without deleting existing items in the current DPR sheet.
                      </p>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                      mergeMode === 'replace'
                        ? 'bg-rose-50/70 border-rose-500 ring-2 ring-rose-500/20'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="mergeMode"
                      value="replace"
                      checked={mergeMode === 'replace'}
                      onChange={() => setMergeMode('replace')}
                      className="mt-0.5 text-rose-600"
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900">Replace Current DPR Sheet</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-normal">
                        Replaces the current month's materials and activities list entirely with the uploaded Excel dataset.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Preview Details Accordion / List */}
              <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                <div className="bg-slate-100 px-4 py-2.5 font-bold text-slate-700 flex items-center justify-between">
                  <span>Detected Items to Import ({parsedData.activities.length + parsedData.materials.length} items)</span>
                  <span className="text-[11px] text-slate-500 font-normal">Auto-mapped by item description</span>
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-200">
                  {parsedData.activities.map((a, i) => {
                    const daysLogged = Object.keys(a.dailyProgress).length;
                    const totalQty = Object.values(a.dailyProgress).reduce<number>((sum, v) => sum + (typeof v === 'number' ? v : (Number(v) || 0)), 0);
                    return (
                      <div key={`act-${i}`} className="px-4 py-2 flex items-center justify-between bg-white hover:bg-slate-50">
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded font-semibold text-[10px]">
                            Activity
                          </span>
                          <span className="font-semibold text-slate-900">{a.activity}</span>
                          <span className="text-slate-400 font-mono text-[11px]">({a.unit})</span>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-emerald-700">{totalQty.toLocaleString()} {a.unit}</span>
                          <span className="text-slate-400 text-[10px] ml-1.5">({daysLogged} days)</span>
                        </div>
                      </div>
                    );
                  })}
                  {parsedData.materials.map((m, i) => {
                    const daysLogged = Object.keys(m.dailyConsumption).length;
                    const totalQty = Object.values(m.dailyConsumption).reduce<number>((sum, v) => sum + (typeof v === 'number' ? v : (Number(v) || 0)), 0);
                    return (
                      <div key={`mat-${i}`} className="px-4 py-2 flex items-center justify-between bg-white hover:bg-slate-50">
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 bg-indigo-100 text-indigo-800 rounded font-semibold text-[10px]">
                            Material
                          </span>
                          <span className="font-semibold text-slate-900">{m.material}</span>
                          <span className="text-slate-400 font-mono text-[11px]">({m.unit})</span>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-indigo-700">{totalQty.toLocaleString()} {m.unit}</span>
                          <span className="text-slate-400 text-[10px] ml-1.5">({daysLogged} days)</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-200 rounded-lg transition-colors"
          >
            Cancel
          </button>

          {parsedData && (
            <button
              onClick={handleConfirmImport}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center gap-2 transition-all shadow-md active:scale-95"
            >
              <CheckCircle2 className="w-4 h-4" />
              Confirm & Apply Date-Wise Updates
            </button>
          )}
        </div>

      </div>
    </div>
  );
};
