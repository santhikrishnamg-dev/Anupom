import React, { useState } from 'react';
import { 
  Laptop, 
  Truck, 
  Wrench, 
  ShieldCheck, 
  Smartphone, 
  Plus, 
  Search, 
  Filter, 
  UserCheck, 
  RotateCcw, 
  Trash2, 
  CheckCircle2, 
  Clock, 
  AlertTriangle,
  HardDrive
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { CompanyAsset } from '../types';

export const AssetRegisterView: React.FC = () => {
  const { 
    assets, 
    addAsset, 
    updateAsset, 
    issueAssetToEmployee, 
    returnAsset, 
    deleteAsset,
    employees
  } = useHR();

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showIssueModal, setShowIssueModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<CompanyAsset | null>(null);

  // Add Asset Form
  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [category, setCategory] = useState<CompanyAsset['category']>('IT Equipment');
  const [serialNumber, setSerialNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [valueQAR, setValueQAR] = useState<number>(0);
  const [condition, setCondition] = useState<CompanyAsset['condition']>('Good');
  const [notes, setNotes] = useState('');

  // Issue Form
  const [selectedEmpId, setSelectedEmpId] = useState(employees[0]?.id || '');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [issueNotes, setIssueNotes] = useState('');

  // Return Form
  const [returnCondition, setReturnCondition] = useState<CompanyAsset['condition']>('Good');
  const [returnNotes, setReturnNotes] = useState('');

  const handleAddAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetName.trim() || !assetCode.trim()) return;

    addAsset({
      assetCode: assetCode.trim().toUpperCase(),
      name: assetName.trim(),
      category,
      serialNumber: serialNumber.trim(),
      purchaseDate: purchaseDate || undefined,
      valueQAR: Number(valueQAR) || 0,
      status: 'Available',
      condition,
      notes: notes.trim() || undefined
    });

    setAssetCode('');
    setAssetName('');
    setSerialNumber('');
    setValueQAR(0);
    setNotes('');
    setShowAddModal(false);
  };

  const handleIssueAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset || !selectedEmpId) return;

    issueAssetToEmployee(selectedAsset.id, selectedEmpId, expectedReturnDate || undefined, issueNotes);
    setShowIssueModal(false);
    setSelectedAsset(null);
    setIssueNotes('');
    setExpectedReturnDate('');
  };

  const handleReturnAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset) return;

    returnAsset(selectedAsset.id, returnCondition, returnNotes);
    setShowReturnModal(false);
    setSelectedAsset(null);
    setReturnNotes('');
  };

  const filteredAssets = assets.filter(a => {
    const matchesSearch = a.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          a.assetCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          a.serialNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (a.assignedEmployeeName && a.assignedEmployeeName.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesCategory = categoryFilter === 'All' || a.category === categoryFilter;
    const matchesStatus = statusFilter === 'All' || a.status === statusFilter;
    return matchesSearch && matchesCategory && matchesStatus;
  });

  const totalValue = assets.reduce((s, a) => s + (a.valueQAR || 0), 0);
  const issuedCount = assets.filter(a => a.status === 'Issued').length;
  const availableCount = assets.filter(a => a.status === 'Available').length;

  const getCategoryIcon = (cat: CompanyAsset['category']) => {
    switch (cat) {
      case 'IT Equipment': return <Laptop className="w-4 h-4 text-sky-400" />;
      case 'Vehicles': return <Truck className="w-4 h-4 text-emerald-400" />;
      case 'Tools & Machinery': return <Wrench className="w-4 h-4 text-amber-400" />;
      case 'Safety & PPE': return <ShieldCheck className="w-4 h-4 text-purple-400" />;
      case 'Mobile & Connectivity': return <Smartphone className="w-4 h-4 text-pink-400" />;
      default: return <HardDrive className="w-4 h-4 text-slate-400" />;
    }
  };

  return (
    <div className="p-6 space-y-6">
      
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <HardDrive className="w-6 h-6 text-amber-500" />
            <h1 className="text-xl font-bold text-white tracking-tight">Company Asset Register & Custody Issue</h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Track vehicles, IT hardware, site machinery, PPE gear & mobile SIM custody assigned to employees
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-semibold text-xs rounded-lg transition flex items-center justify-center space-x-2 shadow-lg shadow-amber-500/10"
        >
          <Plus className="w-4 h-4" />
          <span>Register New Asset</span>
        </button>
      </div>

      {/* METRICS */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Total Registered Assets</p>
          <p className="text-xl font-bold text-white font-mono">{assets.length}</p>
          <p className="text-[11px] text-slate-500">Across 6 operational categories</p>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Assets in Custody (Issued)</p>
          <p className="text-xl font-bold text-amber-400 font-mono">{issuedCount}</p>
          <p className="text-[11px] text-slate-500">Assigned to active staff members</p>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Available in Stock</p>
          <p className="text-xl font-bold text-emerald-400 font-mono">{availableCount}</p>
          <p className="text-[11px] text-slate-500">Ready for site/office deployment</p>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Total Asset Valuation</p>
          <p className="text-xl font-bold text-sky-400 font-mono">QAR {totalValue.toLocaleString()}</p>
          <p className="text-[11px] text-slate-500">Group capital inventory value</p>
        </div>
      </div>

      {/* SEARCH AND FILTER */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-900 p-4 border border-slate-800 rounded-xl">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            placeholder="Search code, name, serial # or staff name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 text-xs text-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-amber-500/50"
          >
            <option value="All">All Categories</option>
            <option value="IT Equipment">IT Equipment</option>
            <option value="Vehicles">Vehicles</option>
            <option value="Tools & Machinery">Tools & Machinery</option>
            <option value="Safety & PPE">Safety & PPE</option>
            <option value="Mobile & Connectivity">Mobile & Connectivity</option>
            <option value="Office Furniture">Office Furniture</option>
            <option value="Other">Other</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 text-xs text-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-amber-500/50"
          >
            <option value="All">All Statuses</option>
            <option value="Available">Available</option>
            <option value="Issued">Issued (In Custody)</option>
            <option value="Under Maintenance">Under Maintenance</option>
            <option value="Retired">Retired</option>
          </select>
        </div>
      </div>

      {/* ASSET TABLE */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950 border-b border-slate-800 text-[11px] text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="p-3.5">Asset Code</th>
                <th className="p-3.5">Asset Description</th>
                <th className="p-3.5">Category</th>
                <th className="p-3.5">Serial / VIN</th>
                <th className="p-3.5">Custody Holder (Emp #)</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Value (QAR)</th>
                <th className="p-3.5 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-8 text-slate-500 font-sans text-xs">
                    No assets found. Click "Register New Asset" to add equipment.
                  </td>
                </tr>
              ) : (
                filteredAssets.map((asset) => {
                  return (
                    <tr key={asset.id} className="hover:bg-slate-800/40 transition">
                      <td className="p-3.5 font-bold text-amber-400">{asset.assetCode}</td>
                      <td className="p-3.5 font-sans font-medium text-white">{asset.name}</td>
                      <td className="p-3.5 font-sans text-slate-300 flex items-center space-x-1.5 mt-1">
                        {getCategoryIcon(asset.category)}
                        <span>{asset.category}</span>
                      </td>
                      <td className="p-3.5 text-slate-400">{asset.serialNumber || '—'}</td>
                      <td className="p-3.5 font-sans">
                        {asset.status === 'Issued' ? (
                          <div>
                            <span className="font-semibold text-white">{asset.assignedEmployeeName}</span>
                            <span className="text-[10px] text-slate-400 block font-mono">Emp #{asset.assignedEmpNo}</span>
                          </div>
                        ) : (
                          <span className="text-slate-500 font-sans italic">—</span>
                        )}
                      </td>
                      <td className="p-3.5 font-sans">
                        {asset.status === 'Issued' ? (
                          <span className="px-2 py-0.5 text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded-full font-semibold">Issued</span>
                        ) : asset.status === 'Available' ? (
                          <span className="px-2 py-0.5 text-[10px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 rounded-full font-semibold">Available</span>
                        ) : (
                          <span className="px-2 py-0.5 text-[10px] bg-red-500/15 text-red-400 border border-red-500/30 rounded-full font-semibold">{asset.status}</span>
                        )}
                      </td>
                      <td className="p-3.5 text-right font-bold text-sky-400">
                        {asset.valueQAR ? asset.valueQAR.toLocaleString() : '0'}
                      </td>
                      <td className="p-3.5 font-sans text-center">
                        <div className="flex items-center justify-center space-x-2">
                          {asset.status === 'Available' ? (
                            <button
                              onClick={() => {
                                setSelectedAsset(asset);
                                setShowIssueModal(true);
                              }}
                              className="px-2 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[10px] font-bold rounded flex items-center space-x-1"
                              title="Issue Asset to Employee"
                            >
                              <UserCheck className="w-3 h-3" />
                              <span>Issue</span>
                            </button>
                          ) : asset.status === 'Issued' ? (
                            <button
                              onClick={() => {
                                setSelectedAsset(asset);
                                setShowReturnModal(true);
                              }}
                              className="px-2 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold rounded flex items-center space-x-1"
                              title="Return Asset to Stock"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Return</span>
                            </button>
                          ) : null}

                          <button
                            onClick={() => deleteAsset(asset.id)}
                            className="p-1 text-slate-500 hover:text-red-400 rounded transition"
                            title="Delete Asset"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* REGISTER NEW ASSET MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">Register New Company Asset</h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleAddAsset} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Asset Code *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. LAP-2026-03 or VEH-882"
                    value={assetCode}
                    onChange={(e) => setAssetCode(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none focus:border-amber-500/50"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                  >
                    <option value="IT Equipment">IT Equipment</option>
                    <option value="Vehicles">Vehicles</option>
                    <option value="Tools & Machinery">Tools & Machinery</option>
                    <option value="Safety & PPE">Safety & PPE</option>
                    <option value="Mobile & Connectivity">Mobile & Connectivity</option>
                    <option value="Office Furniture">Office Furniture</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Asset Name & Model *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Dell Latitude Laptop Core i7 or Toyota Hilux 2025"
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-amber-500/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Serial Number / VIN</label>
                  <input
                    type="text"
                    placeholder="e.g. SN-8823901"
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Purchase Value (QAR)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={valueQAR}
                    onChange={(e) => setValueQAR(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Condition</label>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as any)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                >
                  <option value="New">New</option>
                  <option value="Good">Good</option>
                  <option value="Fair">Fair</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-500 text-slate-950 font-bold rounded-lg"
                >
                  Save Asset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ISSUE ASSET MODAL */}
      {showIssueModal && selectedAsset && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Issue Asset Custody</h3>
                <p className="text-xs text-amber-400 font-mono mt-0.5">{selectedAsset.assetCode} - {selectedAsset.name}</p>
              </div>
              <button onClick={() => setShowIssueModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleIssueAsset} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Assign To Employee *</label>
                <select
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                >
                  {employees.map(e => (
                    <option key={e.id} value={e.id}>
                      {e.name} (Emp #{e.empNo} - {e.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Expected Return Date (Optional)</label>
                <input
                  type="date"
                  value={expectedReturnDate}
                  onChange={(e) => setExpectedReturnDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Issue Remarks / Custody Notes</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Issued with charger and bag for site entry"
                  value={issueNotes}
                  onChange={(e) => setIssueNotes(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowIssueModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-500 text-slate-950 font-bold rounded-lg"
                >
                  Confirm Asset Custody Issue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RETURN ASSET MODAL */}
      {showReturnModal && selectedAsset && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Return Asset to Stock</h3>
                <p className="text-xs text-amber-400 font-mono mt-0.5">{selectedAsset.assetCode} - {selectedAsset.name}</p>
                <p className="text-[11px] text-slate-400">Current Custody: {selectedAsset.assignedEmployeeName}</p>
              </div>
              <button onClick={() => setShowReturnModal(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleReturnAsset} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Returned Asset Condition *</label>
                <select
                  value={returnCondition}
                  onChange={(e) => setReturnCondition(e.target.value as any)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                >
                  <option value="New">New</option>
                  <option value="Good">Good</option>
                  <option value="Fair">Fair</option>
                  <option value="Damaged">Damaged / Requires Repair</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Return Inspection Remarks</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Returned upon project completion, verified clean"
                  value={returnNotes}
                  onChange={(e) => setReturnNotes(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowReturnModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-500 text-slate-950 font-bold rounded-lg"
                >
                  Confirm Asset Return
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
