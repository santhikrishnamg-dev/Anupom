import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  FolderTree,
  Lock,
  Plus,
  Power,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import { formatQAR, roundQAR } from '../../utils/qatarDateMoney';
import { downloadBlobFile } from '../../utils/printIframe';
import { getCompanySlug } from '../../utils/companyBrandSync';
import {
  AccAccount,
  AccAccountType,
  AccActor,
  AccCashFlowClass,
  AccCoaLevel,
  AccNormalBalance,
  AccStatementLine,
  createCoaAccount,
  CreateCoaAccountInput,
  deleteCoaAccount,
  exportCoaToCsv,
  importCoaFromCsv,
  seedDefaultIfrsCoa,
  setCoaAccountActive,
  updateCoaAccount,
} from '../../services/accounting';

interface ChartOfAccountsViewProps {
  accounts: AccAccount[];
  actor: AccActor;
  canEdit: boolean;
  companyName?: string;
  onRefresh: () => Promise<void>;
  onOpenOpeningWizard: () => void;
}

const LEVEL_STYLES: Record<AccCoaLevel, string> = {
  Class: 'bg-purple-500/20 text-purple-200 border-purple-500/40',
  Group: 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40',
  Control: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
  Posting: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
};

const STATEMENT_LINES: AccStatementLine[] = [
  'BS-CashAndBank',
  'BS-TradeAndOtherReceivables',
  'BS-PrepaymentsAndAdvances',
  'BS-Inventory',
  'BS-PropertyPlantEquipment',
  'BS-IntangiblesAndROU',
  'BS-OtherNonCurrentAssets',
  'BS-TradeAndOtherPayables',
  'BS-PayrollAndProvisions',
  'BS-TaxLiabilities',
  'BS-BorrowingsAndLeases',
  'BS-NonCurrentProvisionsAndDebt',
  'BS-ShareCapitalAndReserves',
  'BS-RetainedEarnings',
  'IS-Revenue',
  'IS-CostOfSales',
  'IS-OperatingExpenses',
  'IS-DepreciationAmortization',
  'IS-FinanceAndOther',
  'IS-IncomeTax',
];

const EMPTY_FORM: CreateCoaAccountInput = {
  code: '',
  nameEn: '',
  nameAr: '',
  level: 'Posting',
  type: 'Asset',
  parentId: null,
  normalBalance: 'Debit',
  cashFlowClass: 'Operating',
  statementLine: 'BS-CashAndBank',
  allowManualPosting: true,
  costCentreRequired: false,
  active: true,
};

export const ChartOfAccountsView: React.FC<ChartOfAccountsViewProps> = ({
  accounts,
  actor,
  canEdit,
  companyName,
  onRefresh,
  onOpenOpeningWizard,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [activeOnly, setActiveOnly] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Add / Edit Account Modal
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [editingAccount, setEditingAccount] = useState<AccAccount | null>(null);
  const [form, setForm] = useState<CreateCoaAccountInput>(EMPTY_FORM);

  // CSV Import Modal
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState('');

  // Confirm Delete Modal
  const [deleteTarget, setDeleteTarget] = useState<AccAccount | null>(null);

  const sortedAccounts = useMemo(
    () => [...accounts].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, AccAccount[]>();
    sortedAccounts.forEach(acc => {
      const key = acc.parentId ?? null;
      const list = map.get(key) || [];
      list.push(acc);
      map.set(key, list);
    });
    return map;
  }, [sortedAccounts]);

  const matchingIds = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = new Set<string>();
    const byId = new Map(sortedAccounts.map(a => [a.id, a]));

    sortedAccounts.forEach(acc => {
      const matchType = typeFilter === 'ALL' || acc.type === typeFilter;
      const matchActive = !activeOnly || acc.active;
      const matchSearch =
        !q ||
        acc.code.toLowerCase().includes(q) ||
        acc.nameEn.toLowerCase().includes(q) ||
        (acc.nameAr || '').toLowerCase().includes(q);
      if (matchType && matchActive && matchSearch) {
        matched.add(acc.id);
        let cur: AccAccount | undefined = acc;
        while (cur?.parentId) {
          matched.add(cur.parentId);
          cur = byId.get(cur.parentId);
        }
      }
    });
    return matched;
  }, [sortedAccounts, search, typeFilter, activeOnly]);

  const flattenedTree = useMemo(() => {
    const rows: Array<{ account: AccAccount; depth: number; hasChildren: boolean }> = [];
    const visit = (parentId: string | null, depth: number) => {
      const kids = childrenByParent.get(parentId) || [];
      kids.forEach(acc => {
        if (!matchingIds.has(acc.id)) return;
        const accKids = (childrenByParent.get(acc.id) || []).filter(k => matchingIds.has(k.id));
        const hasChildren = accKids.length > 0;
        rows.push({ account: acc, depth, hasChildren });
        if (hasChildren && !collapsedIds.has(acc.id)) {
          visit(acc.id, depth + 1);
        }
      });
    };
    visit(null, 0);
    return rows;
  }, [childrenByParent, matchingIds, collapsedIds]);

  const stats = useMemo(() => {
    const posting = sortedAccounts.filter(a => a.level === 'Posting');
    const activePosting = posting.filter(a => a.active);
    const totalDebit = roundQAR(posting.reduce((s, a) => s + Number(a.openingDebit || 0), 0));
    const totalCredit = roundQAR(posting.reduce((s, a) => s + Number(a.openingCredit || 0), 0));
    return {
      total: sortedAccounts.length,
      activePosting: activePosting.length,
      ccRequired: posting.filter(a => a.costCentreRequired).length,
      totalDebit,
      totalCredit,
    };
  }, [sortedAccounts]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSeedIfrs = async () => {
    if (!canEdit) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await seedDefaultIfrsCoa(actor);
      await onRefresh();
      setBanner({
        type: 'success',
        text:
          res.insertedCount > 0
            ? `Seeded ${res.insertedCount} IFRS accounts (${res.skippedCount} already present).`
            : 'All IFRS default Chart of Accounts nodes are already seeded.',
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to seed default IFRS Chart of Accounts.' });
    } finally {
      setBusy(false);
    }
  };

  const openCreateModal = (presetParent?: AccAccount) => {
    const nextLevel: AccCoaLevel =
      !presetParent
        ? 'Posting'
        : presetParent.level === 'Class'
          ? 'Group'
          : presetParent.level === 'Group'
            ? 'Control'
            : 'Posting';
    setEditingAccount(null);
    setForm({
      ...EMPTY_FORM,
      level: nextLevel,
      type: presetParent?.type || 'Asset',
      parentId: presetParent ? presetParent.id : null,
      normalBalance: presetParent?.normalBalance || 'Debit',
      cashFlowClass: presetParent?.cashFlowClass || 'Operating',
      statementLine: presetParent?.statementLine || 'BS-CashAndBank',
      allowManualPosting: nextLevel === 'Posting',
    });
    setModalMode('create');
  };

  const openEditModal = (acc: AccAccount) => {
    setEditingAccount(acc);
    setForm({
      code: acc.code,
      nameEn: acc.nameEn,
      nameAr: acc.nameAr,
      level: acc.level,
      type: acc.type,
      parentId: acc.parentId,
      normalBalance: acc.normalBalance,
      cashFlowClass: acc.cashFlowClass,
      statementLine: acc.statementLine,
      allowManualPosting: acc.allowManualPosting,
      costCentreRequired: acc.costCentreRequired,
      active: acc.active,
    });
    setModalMode('edit');
  };

  const eligibleParents = useMemo(() => {
    const needed =
      form.level === 'Group'
        ? 'Class'
        : form.level === 'Control'
          ? 'Group'
          : form.level === 'Posting'
            ? 'Control'
            : null;
    if (!needed) return [];
    return sortedAccounts.filter(a => a.level === needed);
  }, [sortedAccounts, form.level]);

  const handleSubmitForm = async () => {
    if (!canEdit) return;
    setBusy(true);
    setBanner(null);
    try {
      if (modalMode === 'create') {
        await createCoaAccount(form, sortedAccounts, actor);
        setBanner({ type: 'success', text: `Created account ${form.code} — ${form.nameEn}.` });
      } else if (modalMode === 'edit' && editingAccount) {
        await updateCoaAccount(editingAccount, form, sortedAccounts, actor);
        setBanner({ type: 'success', text: `Updated account ${form.code} — ${form.nameEn}.` });
      }
      setModalMode(null);
      await onRefresh();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to save account.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (acc: AccAccount) => {
    if (!canEdit) return;
    setBusy(true);
    try {
      await setCoaAccountActive(acc, !acc.active, actor);
      await onRefresh();
      setBanner({
        type: 'success',
        text: `Account ${acc.code} ${!acc.active ? 'activated' : 'deactivated'}.`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not update account status.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canEdit) return;
    setBusy(true);
    try {
      await deleteCoaAccount(deleteTarget, sortedAccounts, actor);
      setDeleteTarget(null);
      await onRefresh();
      setBanner({ type: 'success', text: `Deleted unused account ${deleteTarget.code}.` });
    } catch (err: any) {
      setDeleteTarget(null);
      setBanner({ type: 'error', text: err?.message || 'Delete blocked.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csv = exportCoaToCsv(sortedAccounts);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    downloadBlobFile(blob, `${getCompanySlug(companyName)}_Chart_Of_Accounts_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const handleImportCsv = async () => {
    if (!canEdit || !csvText.trim()) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await importCoaFromCsv(csvText, sortedAccounts, actor);
      setShowCsvModal(false);
      setCsvText('');
      await onRefresh();
      setBanner({
        type: res.errors.length > 0 ? 'error' : 'success',
        text: `CSV Import: ${res.created} created, ${res.updated} updated, ${res.skipped} skipped.${res.errors.length ? ` First error: ${res.errors[0]}` : ''}`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'CSV import failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">COA Hierarchy Nodes</div>
          <div className="text-xl font-black text-white mt-0.5">{stats.total}</div>
          <div className="text-[11px] text-cyan-300 mt-0.5">{stats.activePosting} active posting accounts</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Cost Centre Enforced</div>
          <div className="text-xl font-black text-white mt-0.5">{stats.ccRequired}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Accounts requiring Project/Dept</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Opening Debits Total</div>
          <div className="text-lg font-black text-emerald-300 font-mono mt-0.5">{formatQAR(stats.totalDebit)}</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Opening Credits Total</div>
          <div className="text-lg font-black text-amber-300 font-mono mt-0.5">{formatQAR(stats.totalCredit)}</div>
        </LiquidCard>
      </div>

      {/* Controls */}
      <LiquidCard variant="glass" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search code, EN/AR name..."
                className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white w-56"
              />
            </div>
            <select
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            >
              <option value="ALL">All Types</option>
              <option value="Asset">Asset</option>
              <option value="Liability">Liability</option>
              <option value="Equity">Equity</option>
              <option value="Revenue">Revenue</option>
              <option value="COGS">Cost of Sales</option>
              <option value="OperatingExpense">Operating Expense</option>
              <option value="FinanceOther">Finance &amp; Other</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer px-2">
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={e => setActiveOnly(e.target.checked)}
                className="rounded border-slate-600"
              />
              <span>Active only</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenOpeningWizard}
              className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Opening Balance Wizard</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setShowCsvModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import CSV</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSeedIfrs}
                  className="px-3 py-1.5 rounded-xl bg-teal-600/80 hover:bg-teal-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Seed IFRS Default</span>
                </button>
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Account</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Hierarchical Tree Table */}
        {sortedAccounts.length === 0 ? (
          <div className="p-10 text-center rounded-xl bg-slate-900/50 border border-slate-800 space-y-3">
            <FolderTree className="w-9 h-9 text-cyan-400 mx-auto" />
            <h4 className="text-sm font-bold text-white">Chart of Accounts is Empty</h4>
            <p className="text-xs text-slate-400 max-w-lg mx-auto">
              Seed the IFRS-aligned default Chart of Accounts (Assets, Liabilities, Equity, Revenue, Cost of Sales, Operating Expenses, Finance &amp; Other) or import via CSV.
            </p>
            {canEdit && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSeedIfrs}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Seed IFRS Default Chart of Accounts</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                  <th className="py-2.5 px-3">Account Code &amp; Hierarchy</th>
                  <th className="py-2.5 px-3">Arabic Name</th>
                  <th className="py-2.5 px-3">Level</th>
                  <th className="py-2.5 px-3">Normal</th>
                  <th className="py-2.5 px-3">CF / Statement Line</th>
                  <th className="py-2.5 px-3">Flags</th>
                  <th className="py-2.5 px-3 text-right">Opening Bal (QAR)</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {flattenedTree.map(({ account, depth, hasChildren }) => {
                  const isCollapsed = collapsedIds.has(account.id);
                  const canDelete =
                    canEdit &&
                    !account.hasTransactions &&
                    !hasChildren &&
                    roundQAR(account.openingDebit) === 0 &&
                    roundQAR(account.openingCredit) === 0;
                  return (
                    <tr
                      key={account.id}
                      className={`hover:bg-slate-900/50 ${!account.active ? 'opacity-55' : ''}`}
                    >
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5" style={{ paddingLeft: `${depth * 18}px` }}>
                          {hasChildren ? (
                            <button
                              type="button"
                              onClick={() => toggleCollapse(account.id)}
                              className="p-0.5 rounded hover:bg-slate-800 text-slate-400 cursor-pointer"
                            >
                              {isCollapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          ) : (
                            <span className="w-4 inline-block" />
                          )}
                          <span className="font-mono font-bold text-cyan-300">{account.code}</span>
                          <span className={account.level === 'Posting' ? 'text-slate-100' : 'text-white font-bold'}>
                            {account.nameEn}
                          </span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-slate-300 text-right" dir="rtl">
                        {account.nameAr || '—'}
                      </td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${LEVEL_STYLES[account.level]}`}>
                          {account.level}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-300">{account.normalBalance}</td>
                      <td className="py-2 px-3 text-[11px] text-slate-300">
                        <div>{account.cashFlowClass}</div>
                        <div className="text-slate-500 font-mono text-[10px]">{account.statementLine}</div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex flex-wrap gap-1 text-[10px]">
                          {account.allowManualPosting && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">Manual</span>
                          )}
                          {account.costCentreRequired && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">CC Req</span>
                          )}
                          {account.hasTransactions && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 inline-flex items-center gap-0.5">
                              <Lock className="w-2.5 h-2.5" /> Used
                            </span>
                          )}
                          {!account.active && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">Inactive</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-200">
                        {account.level === 'Posting' ? formatQAR(account.openingBalance || 0) : '—'}
                      </td>
                      <td className="py-2 px-3 text-right">
                        {canEdit ? (
                          <div className="inline-flex items-center gap-1">
                            {account.level !== 'Posting' && (
                              <button
                                type="button"
                                title="Add child account"
                                onClick={() => openCreateModal(account)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Edit account"
                              onClick={() => openEditModal(account)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title={account.active ? 'Deactivate' : 'Activate'}
                              onClick={() => handleToggleActive(account)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer"
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                title="Delete unused account"
                                onClick={() => setDeleteTarget(account)}
                                className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-500">View Only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </LiquidCard>

      {/* Modal: Create / Edit Account */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-white">
                {modalMode === 'create' ? 'Create Chart of Accounts Node' : `Edit Account ${editingAccount?.code}`}
              </h4>
              <button type="button" onClick={() => setModalMode(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {editingAccount?.hasTransactions && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                This account has posted transactions or opening balances. Code, level, type, and normal balance are locked; you may edit names, flags, or deactivate it.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Account Code *</label>
                <input
                  type="text"
                  disabled={Boolean(editingAccount?.hasTransactions)}
                  value={form.code}
                  onChange={e => setForm(prev => ({ ...prev, code: e.target.value }))}
                  placeholder="e.g. 1115"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Hierarchy Level *</label>
                <select
                  disabled={Boolean(editingAccount?.hasTransactions)}
                  value={form.level}
                  onChange={e => {
                    const lvl = e.target.value as AccCoaLevel;
                    setForm(prev => ({
                      ...prev,
                      level: lvl,
                      parentId: lvl === 'Class' ? null : prev.parentId,
                      allowManualPosting: lvl === 'Posting',
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white disabled:opacity-60"
                >
                  <option value="Class">Class</option>
                  <option value="Group">Group</option>
                  <option value="Control">Control</option>
                  <option value="Posting">Posting</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Account Name (English) *</label>
                <input
                  type="text"
                  value={form.nameEn}
                  onChange={e => setForm(prev => ({ ...prev, nameEn: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Account Name (Arabic)</label>
                <input
                  type="text"
                  dir="rtl"
                  value={form.nameAr}
                  onChange={e => setForm(prev => ({ ...prev, nameAr: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>

              {form.level !== 'Class' && (
                <div className="sm:col-span-2">
                  <label className="block text-slate-300 font-semibold mb-1">Parent Account *</label>
                  <select
                    disabled={Boolean(editingAccount?.hasTransactions)}
                    value={form.parentId || ''}
                    onChange={e => {
                      const p = sortedAccounts.find(a => a.id === e.target.value);
                      setForm(prev => ({
                        ...prev,
                        parentId: e.target.value || null,
                        type: p ? p.type : prev.type,
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white disabled:opacity-60"
                  >
                    <option value="">-- Select Parent Account --</option>
                    {eligibleParents.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.code} — {p.nameEn} ({p.level})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-semibold mb-1">IFRS Type</label>
                <select
                  disabled={Boolean(editingAccount?.hasTransactions)}
                  value={form.type}
                  onChange={e => setForm(prev => ({ ...prev, type: e.target.value as AccAccountType }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white disabled:opacity-60"
                >
                  <option value="Asset">Asset</option>
                  <option value="Liability">Liability</option>
                  <option value="Equity">Equity</option>
                  <option value="Revenue">Revenue</option>
                  <option value="COGS">Cost of Sales</option>
                  <option value="OperatingExpense">Operating Expense</option>
                  <option value="FinanceOther">Finance &amp; Other</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Normal Balance</label>
                <select
                  disabled={Boolean(editingAccount?.hasTransactions)}
                  value={form.normalBalance}
                  onChange={e => setForm(prev => ({ ...prev, normalBalance: e.target.value as AccNormalBalance }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white disabled:opacity-60"
                >
                  <option value="Debit">Debit</option>
                  <option value="Credit">Credit</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Cash-Flow Classification</label>
                <select
                  value={form.cashFlowClass}
                  onChange={e => setForm(prev => ({ ...prev, cashFlowClass: e.target.value as AccCashFlowClass }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  <option value="Operating">Operating</option>
                  <option value="Investing">Investing</option>
                  <option value="Financing">Financing</option>
                  <option value="CashEquivalent">Cash &amp; Equivalent</option>
                  <option value="None">None</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Statement Line Mapping</label>
                <select
                  value={form.statementLine}
                  onChange={e => setForm(prev => ({ ...prev, statementLine: e.target.value as AccStatementLine }))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  {STATEMENT_LINES.map(line => (
                    <option key={line} value={line}>{line}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-200">
              {form.level === 'Posting' && (
                <>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.allowManualPosting}
                      onChange={e => setForm(prev => ({ ...prev, allowManualPosting: e.target.checked }))}
                    />
                    <span>Allow Manual Posting</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.costCentreRequired}
                      onChange={e => setForm(prev => ({ ...prev, costCentreRequired: e.target.checked }))}
                    />
                    <span>Cost Centre Required</span>
                  </label>
                </>
              )}
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={e => setForm(prev => ({ ...prev, active: e.target.checked }))}
                />
                <span>Active</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSubmitForm}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Saving...' : modalMode === 'create' ? 'Create Account' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Import CSV */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-white">Import Chart of Accounts CSV</h4>
              <button type="button" onClick={() => setShowCsvModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <p className="text-slate-300">
                Columns: <span className="font-mono text-cyan-300">code,nameEn,nameAr,level,type,parentCode,normalBalance,cashFlowClass,statementLine,allowManualPosting,costCentreRequired,active</span>
              </p>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={async e => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setCsvText(await file.text());
                  }
                }}
                className="block w-full text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-800 file:text-white file:font-semibold"
              />
              <textarea
                rows={7}
                value={csvText}
                onChange={e => setCsvText(e.target.value)}
                placeholder="Paste CSV content or upload a .csv file above..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCsvModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !csvText.trim()}
                onClick={handleImportCsv}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Importing...' : 'Import Accounts'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Delete Unused Account */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <h4 className="text-sm font-bold text-white">Delete Unused Account?</h4>
            <p className="text-xs text-slate-300">
              Delete <strong className="text-white">{deleteTarget.code} — {deleteTarget.nameEn}</strong>? Only unused accounts with zero transactions and zero child accounts can be deleted.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                Delete Account
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
