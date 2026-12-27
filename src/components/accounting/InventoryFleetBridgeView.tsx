import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Car,
  CheckCircle2,
  ExternalLink,
  Fuel,
  Package,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import {
  ApprovalWorkflowConfig,
  CompanyAsset,
  Employee,
  FleetAccidentCase,
  FleetFine,
  FleetFuelEntry,
  FleetMaintenanceRecord,
  FleetPartReplacement,
  FleetServiceRecord,
  InventoryItem,
  ItemIssuanceRecord,
} from '../../types';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccBalance,
  AccCostCentreRef,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccSettings,
  AccSourcePosting,
  ACCOUNTING_OPERATIONS_SYNCED_EVENT,
  computeIssuanceValueQAR,
  computeOperationsGlRecon,
  fetchReadOnlyFleetBundle,
  fetchReadOnlyInventoryItems,
  fetchReadOnlyItemIssuances,
  fetchSourcePostings,
  FleetReadOnlyBundle,
  formatDDMMYYYY,
  isConsumableIssuanceEligible,
  postFleetAccidentToGl,
  postFleetFineToGl,
  postFleetFuelBatchToGl,
  postFleetMaintenanceOrPartToGl,
  postInventoryIssuanceToGl,
  postInventoryRestockToGl,
  postPendingInventoryIssuesBatchToGl,
  resolvePeriodOrFallback,
} from '../../services/accounting';
import { JournalDetailModal } from './JournalDetailModal';

interface InventoryFleetBridgeViewProps {
  inventoryItems: InventoryItem[];
  itemIssuances: ItemIssuanceRecord[];
  assets: CompanyAsset[];
  fleetServiceRecords: FleetServiceRecord[];
  fleetMaintenanceRecords: FleetMaintenanceRecord[];
  fleetPartReplacements: FleetPartReplacement[];
  fleetAccidentCases: FleetAccidentCase[];
  fleetFines: FleetFine[];
  fleetFuelEntries: FleetFuelEntry[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  costCentres: AccCostCentreRef[];
  workflowConfigs: ApprovalWorkflowConfig[];
  currentUser?: Employee | null;
  currentRole: string;
  actor: AccActor;
  canPost: boolean;
  onSelectSubModule?: (subTabId: string) => void;
  onRefreshLedger: () => Promise<void>;
}

type OpsTab = 'inventory' | 'fuel' | 'fleet';

type OpsPostModalState =
  | { kind: 'stock'; item: InventoryItem; mode: 'valuation' | 'restock' }
  | { kind: 'fuel'; entries: FleetFuelEntry[]; label: string }
  | {
      kind: 'maint';
      subKind: 'service' | 'maintenance' | 'part';
      record: FleetServiceRecord | FleetMaintenanceRecord | FleetPartReplacement;
      label: string;
      amountQAR: number;
      defaultCreditAccountId: string;
      defaultDate: string;
    }
  | { kind: 'fine'; fine: FleetFine }
  | { kind: 'accident'; accident: FleetAccidentCase };

export const InventoryFleetBridgeView: React.FC<InventoryFleetBridgeViewProps> = ({
  inventoryItems: hrInventoryItems,
  itemIssuances: hrItemIssuances,
  assets,
  fleetServiceRecords: hrFleetServices,
  fleetMaintenanceRecords: hrFleetMaint,
  fleetPartReplacements: hrFleetParts,
  fleetAccidentCases: hrFleetAccidents,
  fleetFines: hrFleetFines,
  fleetFuelEntries: hrFleetFuel,
  accounts,
  fiscalYears,
  periods,
  balances,
  journals,
  settings,
  workflowConfigs,
  currentUser,
  currentRole,
  actor,
  canPost,
  onSelectSubModule,
  onRefreshLedger,
}) => {
  const [activeTab, setActiveTab] = useState<OpsTab>('inventory');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>(hrInventoryItems);
  const [itemIssuances, setItemIssuances] = useState<ItemIssuanceRecord[]>(hrItemIssuances);
  const [fleet, setFleet] = useState<FleetReadOnlyBundle>({
    serviceRecords: hrFleetServices,
    maintenanceRecords: hrFleetMaint,
    partReplacements: hrFleetParts,
    accidentCases: hrFleetAccidents,
    fines: hrFleetFines,
    fuelEntries: hrFleetFuel,
  });
  const [sourcePostings, setSourcePostings] = useState<AccSourcePosting[]>([]);

  const [fuelMonthFilter, setFuelMonthFilter] = useState<string>('ALL');
  const [selectedFuelIds, setSelectedFuelIds] = useState<Set<string>>(new Set());
  const [modalState, setModalState] = useState<OpsPostModalState | null>(null);
  const [modalCreditAccId, setModalCreditAccId] = useState<string>(
    settings.defaultMappings.defaultBankAccountId || 'acc_1113'
  );
  const [modalDate, setModalDate] = useState<string>(getQatarTodayISO());
  const [modalAmount, setModalAmount] = useState<string>('');
  const [inspectJournalId, setInspectJournalId] = useState<string | null>(null);

  const loadOpsData = useCallback(async () => {
    setLoading(true);
    try {
      const [invList, issList, fleetBundle, spList] = await Promise.all([
        fetchReadOnlyInventoryItems(hrInventoryItems),
        fetchReadOnlyItemIssuances(hrItemIssuances),
        fetchReadOnlyFleetBundle({
          serviceRecords: hrFleetServices,
          maintenanceRecords: hrFleetMaint,
          partReplacements: hrFleetParts,
          accidentCases: hrFleetAccidents,
          fines: hrFleetFines,
          fuelEntries: hrFleetFuel,
        }),
        fetchSourcePostings().catch(() => [] as AccSourcePosting[]),
      ]);
      setInventoryItems(invList);
      setItemIssuances(issList);
      setFleet(fleetBundle);
      setSourcePostings(spList);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Inventory & Fleet records.');
    } finally {
      setLoading(false);
    }
  }, [
    hrInventoryItems,
    hrItemIssuances,
    hrFleetServices,
    hrFleetMaint,
    hrFleetParts,
    hrFleetAccidents,
    hrFleetFines,
    hrFleetFuel,
  ]);

  useEffect(() => {
    loadOpsData();
  }, [loadOpsData]);

  useEffect(() => {
    const handler = () => {
      loadOpsData();
    };
    window.addEventListener(ACCOUNTING_OPERATIONS_SYNCED_EVENT, handler);
    return () => window.removeEventListener(ACCOUNTING_OPERATIONS_SYNCED_EVENT, handler);
  }, [loadOpsData]);

  const recon = useMemo(
    () =>
      computeOperationsGlRecon({
        inventoryItems,
        itemIssuances,
        fleet,
        sourcePostings,
        accounts,
        balances,
        journals,
        settings,
      }),
    [inventoryItems, itemIssuances, fleet, sourcePostings, accounts, balances, journals, settings]
  );

  const assetMap = useMemo(() => {
    const m = new Map<string, CompanyAsset>();
    (assets || []).forEach(a => {
      if (a?.id) m.set(a.id, a);
      if (a?.assetCode) m.set(a.assetCode, a);
    });
    return m;
  }, [assets]);

  const creditAccountOptions = useMemo(() => {
    const allowedIds = new Set([
      settings.defaultMappings.defaultBankAccountId || 'acc_1113',
      settings.defaultMappings.pettyCashAccountId || 'acc_1112',
      settings.defaultMappings.cashOnHandAccountId || 'acc_1111',
      settings.defaultMappings.inventoryAccountId || 'acc_1141',
      settings.defaultMappings.openingBalanceEquityAccountId || 'acc_3119',
      'acc_2121', // Accrued Expenses
      settings.defaultMappings.apControlAccountId || 'acc_2111',
    ]);
    return accounts
      .filter(a => a.active && a.level === 'Posting' && (allowedIds.has(a.id) || a.code.startsWith('111')))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [accounts, settings]);

  const inspectJournal = useMemo(
    () => (inspectJournalId ? journals.find(j => j.id === inspectJournalId) || null : null),
    [inspectJournalId, journals]
  );

  const openPostModal = (state: OpsPostModalState) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const invDefaultCredit =
      settings.defaultMappings.openingBalanceEquityAccountId || 'acc_3119';
    if (state.kind === 'stock') {
      const val = roundQAR(
        Number(
          state.item.totalStockValueQAR ??
            Number(state.item.balanceStock || 0) * Number(state.item.unitPriceQAR || 0)
        )
      );
      setModalCreditAccId(
        state.mode === 'restock'
          ? settings.defaultMappings.defaultBankAccountId || 'acc_1113'
          : invDefaultCredit
      );
      setModalDate(state.item.lastPurchaseDate?.slice(0, 10) || getQatarTodayISO());
      setModalAmount(val > 0 ? val.toFixed(2) : '');
    } else if (state.kind === 'fuel') {
      setModalCreditAccId(settings.defaultMappings.pettyCashAccountId || 'acc_1112');
      setModalDate(state.entries[0]?.date?.slice(0, 10) || getQatarTodayISO());
      setModalAmount('');
    } else if (state.kind === 'maint') {
      setModalCreditAccId(state.defaultCreditAccountId);
      setModalDate(state.defaultDate.slice(0, 10) || getQatarTodayISO());
      setModalAmount('');
    } else if (state.kind === 'fine') {
      setModalCreditAccId(
        state.fine.paid
          ? settings.defaultMappings.defaultBankAccountId || 'acc_1113'
          : 'acc_2121'
      );
      setModalDate((state.fine.paymentDate || state.fine.date || getQatarTodayISO()).slice(0, 10));
      setModalAmount('');
    } else if (state.kind === 'accident') {
      setModalCreditAccId(settings.defaultMappings.defaultBankAccountId || 'acc_1113');
      setModalDate((state.accident.dateTime || getQatarTodayISO()).slice(0, 10));
      setModalAmount('');
    }
    setModalState(state);
  };

  const handleConfirmModal = async () => {
    if (!modalState || !canPost) return;
    setBusyId('modal');
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const { postingDate, fiscalYear, period } = resolvePeriodOrFallback(
        modalDate,
        fiscalYears,
        periods
      );

      let posted: AccSourcePosting;
      if (modalState.kind === 'stock') {
        const amt = Number(modalAmount || 0);
        posted = await postInventoryRestockToGl({
          item: modalState.item,
          amountQAR: amt > 0 ? amt : undefined,
          creditAccountId: modalCreditAccId,
          postingDate,
          mode: modalState.mode,
          fiscalYear,
          period,
          accounts,
          settings,
          existingPostings: sourcePostings,
          journals,
          actor,
        });
      } else if (modalState.kind === 'fuel') {
        posted = await postFleetFuelBatchToGl({
          entries: modalState.entries,
          assets,
          creditAccountId: modalCreditAccId,
          postingDate,
          label: modalState.label,
          fiscalYear,
          period,
          accounts,
          settings,
          existingPostings: sourcePostings,
          journals,
          actor,
        });
        setSelectedFuelIds(new Set());
      } else if (modalState.kind === 'maint') {
        posted = await postFleetMaintenanceOrPartToGl({
          kind: modalState.subKind,
          record: modalState.record,
          assets,
          creditAccountId: modalCreditAccId,
          postingDate,
          fiscalYear,
          period,
          accounts,
          settings,
          existingPostings: sourcePostings,
          journals,
          actor,
        });
      } else if (modalState.kind === 'fine') {
        posted = await postFleetFineToGl({
          fine: modalState.fine,
          assets,
          creditAccountId: modalCreditAccId,
          postingDate,
          fiscalYear,
          period,
          accounts,
          settings,
          existingPostings: sourcePostings,
          journals,
          actor,
        });
      } else {
        posted = await postFleetAccidentToGl({
          accident: modalState.accident,
          assets,
          creditAccountId: modalCreditAccId,
          postingDate,
          fiscalYear,
          period,
          accounts,
          settings,
          existingPostings: sourcePostings,
          journals,
          actor,
        });
      }

      setModalState(null);
      setSuccessMsg(`Posted ${posted.sourceLabel} -> ${posted.journalDocNo} (${formatQAR(posted.amountQAR)})`);
      await Promise.all([onRefreshLedger(), loadOpsData()]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to post operational entry to GL.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePostSingleIssuance = async (iss: ItemIssuanceRecord) => {
    if (!canPost) return;
    setBusyId(`iss_${iss.id}`);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const { postingDate, fiscalYear, period } = resolvePeriodOrFallback(
        iss.issueDate,
        fiscalYears,
        periods
      );
      const res = await postInventoryIssuanceToGl({
        issuance: iss,
        inventoryItems,
        postingDate,
        fiscalYear,
        period,
        accounts,
        settings,
        existingPostings: sourcePostings,
        journals,
        actor,
      });
      setSuccessMsg(`Posted issuance ${iss.voucherNumber} -> ${res.journalDocNo} (${formatQAR(res.amountQAR)})`);
      await Promise.all([onRefreshLedger(), loadOpsData()]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to post consumable issuance.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePostAllPendingConsumables = async () => {
    if (!canPost) return;
    setBusyId('batch_iss');
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await postPendingInventoryIssuesBatchToGl({
        issuances: itemIssuances,
        inventoryItems,
        fiscalYears,
        periods,
        accounts,
        settings,
        existingPostings: sourcePostings,
        journals,
        actor,
      });
      if (res.posted.length === 0) {
        setErrorMsg(
          res.skipped.length > 0
            ? `Skipped ${res.skipped.length} issuance(s): ${res.skipped[0].reason}`
            : 'All eligible consumable issuances are already posted to GL.'
        );
      } else {
        setSuccessMsg(
          `Posted ${res.posted.length} consumable issuance(s) to GL${res.skipped.length ? ` (${res.skipped.length} skipped)` : ''}.`
        );
      }
      await Promise.all([onRefreshLedger(), loadOpsData()]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Batch consumable posting failed.');
    } finally {
      setBusyId(null);
    }
  };

  const fuelMonths = useMemo(() => {
    const months = new Set<string>();
    (fleet.fuelEntries || []).forEach(e => {
      if (e.date && e.date.length >= 7) months.add(e.date.slice(0, 7));
    });
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [fleet.fuelEntries]);

  const filteredFuelEntries = useMemo(() => {
    return (fleet.fuelEntries || []).filter(e => {
      if (fuelMonthFilter !== 'ALL' && !String(e.date || '').startsWith(fuelMonthFilter)) {
        return false;
      }
      return true;
    });
  }, [fleet.fuelEntries, fuelMonthFilter]);

  const unpostedFilteredFuel = useMemo(
    () =>
      filteredFuelEntries.filter(
        e => Number(e.totalQAR || 0) > 0 && !recon.activeMap.has(`FLEET_FUEL::fuel_${e.id}`)
      ),
    [filteredFuelEntries, recon.activeMap]
  );

  const selectedUnpostedFuel = useMemo(
    () => unpostedFilteredFuel.filter(e => selectedFuelIds.has(e.id)),
    [unpostedFilteredFuel, selectedFuelIds]
  );

  const fleetJobRows = useMemo(() => {
    const rows: Array<{
      key: string;
      subKind: 'service' | 'maintenance' | 'part';
      baseSourceId: string;
      date: string;
      vehicleLabel: string;
      title: string;
      vendorOrRef: string;
      amountQAR: number;
      deductedFromStock?: boolean;
      record: FleetServiceRecord | FleetMaintenanceRecord | FleetPartReplacement;
    }> = [];

    (fleet.serviceRecords || []).forEach(s => {
      if (s.status === 'Cancelled' || Number(s.totalCostQAR || 0) <= 0) return;
      const veh = assetMap.get(s.vehicleId);
      rows.push({
        key: `srv_${s.id}`,
        subKind: 'service',
        baseSourceId: `srv_${s.id}`,
        date: (s.outDate || s.scheduledDate || '').slice(0, 10),
        vehicleLabel: veh ? `${veh.plateNumber || veh.assetCode}` : s.vehicleId,
        title: `${s.serviceNumber || s.serviceType} — ${s.workDescription || s.serviceType}`,
        vendorOrRef: s.workshopVendor || s.invoiceNumber || '-',
        amountQAR: roundQAR(Number(s.totalCostQAR || 0)),
        record: s,
      });
    });

    (fleet.maintenanceRecords || []).forEach(m => {
      if (m.serviceRecordId || Number(m.costQAR || 0) <= 0) return;
      const veh = assetMap.get(m.vehicleId);
      rows.push({
        key: `mnt_${m.id}`,
        subKind: 'maintenance',
        baseSourceId: `mnt_${m.id}`,
        date: (m.date || '').slice(0, 10),
        vehicleLabel: veh ? `${veh.plateNumber || veh.assetCode}` : m.vehicleId,
        title: `${m.maintenanceType} — ${m.description}`,
        vendorOrRef: m.vendor || m.invoiceNumber || '-',
        amountQAR: roundQAR(Number(m.costQAR || 0)),
        record: m,
      });
    });

    (fleet.partReplacements || []).forEach(p => {
      if (Number(p.totalCostQAR || 0) <= 0) return;
      const veh = assetMap.get(p.vehicleId);
      rows.push({
        key: `prt_${p.id}`,
        subKind: 'part',
        baseSourceId: `prt_${p.id}`,
        date: (p.replacementDate || '').slice(0, 10),
        vehicleLabel: veh ? `${veh.plateNumber || veh.assetCode}` : p.vehicleId,
        title: `Part: ${p.partName} (${p.quantity}x)`,
        vendorOrRef: p.deductedFromStock
          ? `Warehouse Stock (${p.inventoryItemCode || '1141'})`
          : p.supplier || p.partNumber || '-',
        amountQAR: roundQAR(Number(p.totalCostQAR || 0)),
        deductedFromStock: Boolean(p.deductedFromStock),
        record: p,
      });
    });

    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [fleet.serviceRecords, fleet.maintenanceRecords, fleet.partReplacements, assetMap]);

  return (
    <div className="space-y-4">
      {/* Banner */}
      <LiquidCard variant="glass" padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <Sparkles className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>
              <strong>Operational GL Bridge:</strong> Inventory &amp; Fleet records are read-only inputs. Every posting
              writes an atomic JV to General Ledger (<code className="text-cyan-300">acc_journals</code>) and an
              idempotent link (<code className="text-cyan-300">acc_source_postings</code>).
            </span>
          </div>
          <div className="flex items-center gap-2">
            {onSelectSubModule && (
              <button
                type="button"
                onClick={() => onSelectSubModule('acc-settings')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-300 cursor-pointer"
              >
                GL Mappings (1141 / 5113 / 5116 / 6117)
              </button>
            )}
            <button
              type="button"
              onClick={loadOpsData}
              disabled={loading}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh Feed</span>
            </button>
          </div>
        </div>
      </LiquidCard>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-300 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg(null)} className="text-emerald-300 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <LiquidCard variant="glass" padding="sm">
          <div className="text-[11px] font-semibold text-slate-400">Warehouse Stock vs GL 1141</div>
          <div className="text-lg font-black text-white mt-1">{formatQAR(recon.warehouseStockValueQAR)}</div>
          <div className="flex items-center justify-between text-[11px] mt-1">
            <span className="text-slate-400">GL 1141: {formatQAR(recon.glInventoryBalanceQAR)}</span>
            <span
              className={
                Math.abs(recon.inventoryVarianceQAR) < 0.05
                  ? 'text-emerald-300 font-semibold'
                  : 'text-amber-300 font-semibold'
              }
            >
              Δ {formatQAR(recon.inventoryVarianceQAR)}
            </span>
          </div>
        </LiquidCard>

        <LiquidCard variant="glass" padding="sm">
          <div className="text-[11px] font-semibold text-slate-400">Consumable Issues (Dr 5113)</div>
          <div className="text-lg font-black text-white mt-1">
            {recon.pendingConsumableCount} pending
          </div>
          <div className="flex items-center justify-between text-[11px] mt-1">
            <span className="text-amber-300">Unposted: {formatQAR(recon.pendingConsumableValueQAR)}</span>
            <span className="text-emerald-300">Posted: {formatQAR(recon.postedConsumableValueQAR)}</span>
          </div>
        </LiquidCard>

        <LiquidCard variant="glass" padding="sm">
          <div className="text-[11px] font-semibold text-slate-400">Fleet Fuel (Dr 5116)</div>
          <div className="text-lg font-black text-white mt-1">{recon.unpostedFuelCount} unposted</div>
          <div className="flex items-center justify-between text-[11px] mt-1">
            <span className="text-amber-300">Pending: {formatQAR(recon.unpostedFuelValueQAR)}</span>
            <span className="text-cyan-300">GL 5116: {formatQAR(recon.glFuelBalanceQAR)}</span>
          </div>
        </LiquidCard>

        <LiquidCard variant="glass" padding="sm">
          <div className="text-[11px] font-semibold text-slate-400">Fleet Maint / Fines / Accidents</div>
          <div className="text-lg font-black text-white mt-1">
            {recon.unpostedMaintCount + recon.unpostedFinesCount + recon.unpostedAccidentsCount} pending
          </div>
          <div className="flex items-center justify-between text-[11px] mt-1">
            <span className="text-amber-300">
              Queue:{' '}
              {formatQAR(
                recon.unpostedMaintValueQAR + recon.unpostedFinesValueQAR + recon.unpostedAccidentsValueQAR
              )}
            </span>
            <span className="text-cyan-300">GL 6117: {formatQAR(recon.glFleetMaintBalanceQAR)}</span>
          </div>
        </LiquidCard>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('inventory')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'inventory'
              ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
              : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>Inventory &amp; Consumables GL</span>
          {recon.pendingConsumableCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-200 text-[10px]">
              {recon.pendingConsumableCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('fuel')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'fuel'
              ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
              : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
          }`}
        >
          <Fuel className="w-3.5 h-3.5" />
          <span>Fleet Fuel Costs (5116)</span>
          {recon.unpostedFuelCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-200 text-[10px]">
              {recon.unpostedFuelCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('fleet')}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-2 cursor-pointer ${
            activeTab === 'fleet'
              ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
              : 'bg-slate-900/70 text-slate-300 border-slate-800 hover:bg-slate-800'
          }`}
        >
          <Wrench className="w-3.5 h-3.5" />
          <span>Fleet Maint, Parts, Fines &amp; Accidents</span>
          {recon.unpostedMaintCount + recon.unpostedFinesCount + recon.unpostedAccidentsCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-200 text-[10px]">
              {recon.unpostedMaintCount + recon.unpostedFinesCount + recon.unpostedAccidentsCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: INVENTORY & CONSUMABLES */}
      {activeTab === 'inventory' && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <h2 className="text-sm font-black text-white">
                  Consumable &amp; PPE Issuances — Cost of Sales Queue (Dr 5113 / Cr 1141)
                </h2>
                <p className="text-xs text-slate-400">
                  Non-returnable site consumables and PPE issuances are costed at warehouse unit price and charged to
                  project/department cost centres. Returnable custody tools remain fixed assets.
                </p>
              </div>
              {canPost && recon.pendingConsumableCount > 0 && (
                <button
                  type="button"
                  onClick={handlePostAllPendingConsumables}
                  disabled={busyId !== null}
                  className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {busyId === 'batch_iss'
                    ? 'Posting...'
                    : `Post All Pending Consumables (${recon.pendingConsumableCount})`}
                </button>
              )}
            </div>

            {itemIssuances.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No inventory issuances recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3">Voucher</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Item</th>
                      <th className="py-2 pr-3">Type</th>
                      <th className="py-2 pr-3">Cost Centre / Recipient</th>
                      <th className="py-2 pr-3 text-right">Qty</th>
                      <th className="py-2 pr-3 text-right">Est. Cost (QAR)</th>
                      <th className="py-2 text-right">GL Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {itemIssuances.map(iss => {
                      const eligible = isConsumableIssuanceEligible(iss);
                      const val = computeIssuanceValueQAR(iss, inventoryItems);
                      const posted = recon.activeMap.get(`INVENTORY_ISSUE::inv_iss_${iss.id}`);
                      return (
                        <tr key={iss.id} className="hover:bg-slate-900/40">
                          <td className="py-2.5 pr-3 font-semibold text-white whitespace-nowrap">
                            {iss.voucherNumber || iss.voucherNo || iss.id}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                            {formatDDMMYYYY(iss.issueDate)}
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="text-slate-200 font-medium">{iss.itemName}</div>
                            <div className="text-[10px] text-slate-400">{iss.itemCode}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-300">
                            {eligible ? (
                              <span className="px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-200 border border-cyan-500/25 text-[10px]">
                                Consumable/PPE
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-400 text-[10px]">
                                Custody / {iss.status}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-300">
                            <div>{iss.project || iss.department || 'General Site'}</div>
                            <div className="text-[10px] text-slate-400">{iss.employeeName}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-200 whitespace-nowrap">
                            {iss.quantity} {iss.unit}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-white whitespace-nowrap">
                            {formatQAR(val)}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {posted ? (
                              <button
                                type="button"
                                onClick={() => setInspectJournalId(posted.journalId)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-emerald-500/25"
                              >
                                <span>{posted.journalDocNo}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : !eligible ? (
                              <span className="text-[11px] text-slate-500">N/A (Custody)</span>
                            ) : val <= 0 ? (
                              <span className="text-[11px] text-slate-500">Zero Cost</span>
                            ) : canPost ? (
                              <button
                                type="button"
                                onClick={() => handlePostSingleIssuance(iss)}
                                disabled={busyId !== null}
                                className="px-2.5 py-1 rounded-lg bg-cyan-600/85 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                {busyId === `iss_${iss.id}` ? 'Posting...' : 'Post COGS'}
                              </button>
                            ) : (
                              <span className="text-[11px] text-amber-300">Pending Post</span>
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

          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-black text-white">
                  Warehouse Stock Valuation &amp; Restock Bridge (Dr 1141 / Cr Opening Equity or Bank)
                </h2>
                <p className="text-xs text-slate-400">
                  Post initial warehouse stock valuation (Cr 3119 Opening Balance Equity) or cash/bank restocks (Cr
                  1113/1112/2121) so GL 1141 matches physical inventory value.
                </p>
              </div>
            </div>

            {inventoryItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">No inventory SKUs found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3">SKU</th>
                      <th className="py-2 pr-3">Item &amp; Category</th>
                      <th className="py-2 pr-3">Location</th>
                      <th className="py-2 pr-3 text-right">Balance</th>
                      <th className="py-2 pr-3 text-right">Unit Price</th>
                      <th className="py-2 pr-3 text-right">Stock Value</th>
                      <th className="py-2 text-right">GL Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {inventoryItems.map(item => {
                      const val = roundQAR(
                        Number(
                          item.totalStockValueQAR ??
                            Number(item.balanceStock || 0) * Number(item.unitPriceQAR || 0)
                        )
                      );
                      const postedVal = recon.activeMap.get(`INVENTORY_RESTOCK::inv_stock_${item.id}`);
                      return (
                        <tr key={item.id} className="hover:bg-slate-900/40">
                          <td className="py-2.5 pr-3 font-semibold text-cyan-200 whitespace-nowrap">
                            {item.itemCode}
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="text-white font-medium">{item.name}</div>
                            <div className="text-[10px] text-slate-400">{item.category}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-300">{item.storageLocation || '-'}</td>
                          <td className="py-2.5 pr-3 text-right text-slate-200 whitespace-nowrap">
                            {item.balanceStock} {item.unit}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-300 whitespace-nowrap">
                            {formatQAR(item.unitPriceQAR)}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-white whitespace-nowrap">
                            {formatQAR(val)}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {postedVal && (
                                <button
                                  type="button"
                                  onClick={() => setInspectJournalId(postedVal.journalId)}
                                  className="px-2 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <span>{postedVal.journalDocNo}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                              {canPost && !postedVal && val > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPostModal({ kind: 'stock', item, mode: 'valuation' })
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-cyan-600/85 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Post Valuation
                                </button>
                              )}
                              {canPost && postedVal && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openPostModal({ kind: 'stock', item, mode: 'restock' })
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
                                >
                                  + Restock Batch
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </LiquidCard>
        </div>
      )}

      {/* TAB 2: FLEET FUEL */}
      {activeTab === 'fuel' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-black text-white">
                Fleet Fuel Logs — Batch or Per-Fill GL Posting (Dr 5116 Project Fuel / Cr Cash or Accrued)
              </h2>
              <p className="text-xs text-slate-400">
                Groups selected fuel entries by vehicle project/department cost centre into a single balanced JV.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={fuelMonthFilter}
                onChange={e => {
                  setFuelMonthFilter(e.target.value);
                  setSelectedFuelIds(new Set());
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white"
              >
                <option value="ALL">All Months ({fleet.fuelEntries.length})</option>
                {fuelMonths.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              {canPost && unpostedFilteredFuel.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedUnpostedFuel.length === unpostedFilteredFuel.length) {
                        setSelectedFuelIds(new Set());
                      } else {
                        setSelectedFuelIds(new Set(unpostedFilteredFuel.map(e => e.id)));
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    {selectedUnpostedFuel.length === unpostedFilteredFuel.length
                      ? 'Clear Selection'
                      : `Select Unposted (${unpostedFilteredFuel.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target =
                        selectedUnpostedFuel.length > 0 ? selectedUnpostedFuel : unpostedFilteredFuel;
                      const label =
                        fuelMonthFilter === 'ALL'
                          ? `Fuel Batch (${target.length} entries)`
                          : `Fuel ${fuelMonthFilter} (${target.length} entries)`;
                      openPostModal({ kind: 'fuel', entries: target, label });
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
                  >
                    Post {selectedUnpostedFuel.length > 0 ? 'Selected' : 'All Unposted'} (
                    {selectedUnpostedFuel.length > 0
                      ? selectedUnpostedFuel.length
                      : unpostedFilteredFuel.length}
                    )
                  </button>
                </>
              )}
            </div>
          </div>

          {filteredFuelEntries.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">No fleet fuel entries found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-2 w-7">Sel</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Vehicle &amp; Cost Centre</th>
                    <th className="py-2 pr-3">Driver / Station</th>
                    <th className="py-2 pr-3 text-right">Litres</th>
                    <th className="py-2 pr-3 text-right">Total (QAR)</th>
                    <th className="py-2 text-right">GL Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredFuelEntries.map(entry => {
                    const veh = assetMap.get(entry.vehicleId);
                    const cc = veh?.project || veh?.department || 'General Fleet';
                    const posted = recon.activeMap.get(`FLEET_FUEL::fuel_${entry.id}`);
                    const isSelectable = !posted && Number(entry.totalQAR || 0) > 0;
                    return (
                      <tr key={entry.id} className="hover:bg-slate-900/40">
                        <td className="py-2.5 pr-2">
                          {isSelectable && canPost && (
                            <input
                              type="checkbox"
                              checked={selectedFuelIds.has(entry.id)}
                              onChange={e => {
                                const next = new Set(selectedFuelIds);
                                if (e.target.checked) next.add(entry.id);
                                else next.delete(entry.id);
                                setSelectedFuelIds(next);
                              }}
                              className="rounded border-slate-600 bg-slate-900 text-cyan-500"
                            />
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                          {formatDDMMYYYY(entry.date)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="text-white font-semibold">
                            {veh ? `${veh.plateNumber || veh.assetCode} — ${veh.name}` : entry.vehicleId}
                          </div>
                          <div className="text-[10px] text-cyan-300">{cc}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300">
                          <div>{entry.driverName}</div>
                          <div className="text-[10px] text-slate-400">
                            {entry.station || 'Fuel Station'} {entry.fuelCardNo ? `· ${entry.fuelCardNo}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right text-slate-200 whitespace-nowrap">
                          {Number(entry.litres || 0).toFixed(1)} L
                        </td>
                        <td className="py-2.5 pr-3 text-right font-semibold text-white whitespace-nowrap">
                          {formatQAR(entry.totalQAR)}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          {posted ? (
                            <button
                              type="button"
                              onClick={() => setInspectJournalId(posted.journalId)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>{posted.journalDocNo}</span>
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          ) : canPost && Number(entry.totalQAR || 0) > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                openPostModal({
                                  kind: 'fuel',
                                  entries: [entry],
                                  label: `Fuel ${veh?.plateNumber || entry.vehicleId} (${entry.date})`,
                                })
                              }
                              className="px-2.5 py-1 rounded-lg bg-cyan-600/85 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Post
                            </button>
                          ) : (
                            <span className="text-[11px] text-amber-300">Pending</span>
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
      )}

      {/* TAB 3: FLEET MAINT, PARTS, FINES & ACCIDENTS */}
      {activeTab === 'fleet' && (
        <div className="space-y-4">
          {/* Services, Repairs & Spare Parts */}
          <LiquidCard variant="glass" padding="md">
            <div className="flex items-center gap-2 mb-3">
              <Wrench className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-black text-white">
                Service Jobs, Maintenance &amp; Spare Parts (Dr 6117 / Cr Bank, Accrued, or Stock 1141)
              </h2>
            </div>

            {fleetJobRows.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No billable service, maintenance, or parts replacement records found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Vehicle</th>
                      <th className="py-2 pr-3">Work / Part</th>
                      <th className="py-2 pr-3">Vendor / Stock Source</th>
                      <th className="py-2 pr-3 text-right">Amount (QAR)</th>
                      <th className="py-2 text-right">GL Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {fleetJobRows.map(row => {
                      const posted = recon.activeMap.get(`FLEET_MAINT::${row.baseSourceId}`);
                      return (
                        <tr key={row.key} className="hover:bg-slate-900/40">
                          <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                            {formatDDMMYYYY(row.date)}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold text-cyan-200 whitespace-nowrap">
                            {row.vehicleLabel}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-200">{row.title}</td>
                          <td className="py-2.5 pr-3 text-slate-300">{row.vendorOrRef}</td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-white whitespace-nowrap">
                            {formatQAR(row.amountQAR)}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {posted ? (
                              <button
                                type="button"
                                onClick={() => setInspectJournalId(posted.journalId)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span>{posted.journalDocNo}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : canPost ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openPostModal({
                                    kind: 'maint',
                                    subKind: row.subKind,
                                    record: row.record,
                                    label: row.title,
                                    amountQAR: row.amountQAR,
                                    defaultCreditAccountId: row.deductedFromStock
                                      ? settings.defaultMappings.inventoryAccountId || 'acc_1141'
                                      : settings.defaultMappings.defaultBankAccountId || 'acc_1113',
                                    defaultDate: row.date,
                                  })
                                }
                                className="px-2.5 py-1 rounded-lg bg-cyan-600/85 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Post
                              </button>
                            ) : (
                              <span className="text-[11px] text-amber-300">Pending</span>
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

          {/* Traffic Fines */}
          <LiquidCard variant="glass" padding="md">
            <div className="flex items-center gap-2 mb-3">
              <Car className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-black text-white">
                Traffic Fines &amp; Tolls (Dr 1131 Driver Recovery or Dr 6117 Expense / Cr Bank or Accrued)
              </h2>
            </div>

            {fleet.fines.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">No fleet fines or tolls recorded.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Fine # / Violation</th>
                      <th className="py-2 pr-3">Vehicle &amp; Driver</th>
                      <th className="py-2 pr-3">GL Treatment</th>
                      <th className="py-2 pr-3 text-right">Amount</th>
                      <th className="py-2 text-right">GL Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {fleet.fines.map(fine => {
                      const veh = assetMap.get(fine.vehicleId);
                      const posted = recon.activeMap.get(`FLEET_FINE::fine_${fine.id}`);
                      const isDriverRecover = Boolean(
                        fine.deductFromSalaryFlag && (fine.driverEmployeeId || fine.driverName)
                      );
                      return (
                        <tr key={fine.id} className="hover:bg-slate-900/40">
                          <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                            {formatDDMMYYYY(fine.date)}
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="text-white font-semibold">#{fine.fineNumber}</div>
                            <div className="text-[10px] text-slate-400">{fine.violation}</div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="text-cyan-200">{veh?.plateNumber || fine.vehicleId}</div>
                            <div className="text-[10px] text-slate-400">{fine.driverName}</div>
                          </td>
                          <td className="py-2.5 pr-3">
                            {isDriverRecover ? (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[10px]">
                                Dr 1131 Driver Recovery
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[10px]">
                                Dr 6117 Fleet Expense
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-white whitespace-nowrap">
                            {formatQAR(fine.amountQAR)}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {posted ? (
                              <button
                                type="button"
                                onClick={() => setInspectJournalId(posted.journalId)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span>{posted.journalDocNo}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : canPost && Number(fine.amountQAR || 0) > 0 ? (
                              <button
                                type="button"
                                onClick={() => openPostModal({ kind: 'fine', fine })}
                                className="px-2.5 py-1 rounded-lg bg-cyan-600/85 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Post
                              </button>
                            ) : (
                              <span className="text-[11px] text-amber-300">Pending</span>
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

          {/* Accident Cases */}
          <LiquidCard variant="glass" padding="md">
            <div className="flex items-center gap-2 mb-3">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              <h2 className="text-sm font-black text-white">
                Accident Cases (Split: Dr 1131 Driver / Dr 1142 Insurance Claim / Dr 6117 Net Company)
              </h2>
            </div>

            {fleet.accidentCases.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">No fleet accident cases recorded.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-2 pr-3">Case #</th>
                      <th className="py-2 pr-3">Vehicle &amp; Driver</th>
                      <th className="py-2 pr-3 text-right">Repair Cost</th>
                      <th className="py-2 pr-3 text-right">Ins. Recovery (1142)</th>
                      <th className="py-2 pr-3 text-right">Driver (1131)</th>
                      <th className="py-2 pr-3 text-right">Net Co. (6117)</th>
                      <th className="py-2 text-right">GL Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {fleet.accidentCases.map(acc => {
                      const veh = assetMap.get(acc.vehicleId);
                      const repair = roundQAR(
                        Number(acc.actualRepairCostQAR || acc.estimatedDamageQAR || 0)
                      );
                      const drv = roundQAR(Math.min(repair, Math.max(0, Number(acc.recoverableFromDriverQAR || 0))));
                      const ins = roundQAR(
                        Math.min(Math.max(0, repair - drv), Math.max(0, Number(acc.insuranceRecoveryQAR || 0)))
                      );
                      const netCo = roundQAR(Math.max(0, repair - drv - ins));
                      const posted = recon.activeMap.get(`FLEET_ACCIDENT::acc_${acc.id}`);
                      return (
                        <tr key={acc.id} className="hover:bg-slate-900/40">
                          <td className="py-2.5 pr-3">
                            <div className="text-white font-semibold">{acc.caseNumber}</div>
                            <div className="text-[10px] text-slate-400">
                              {formatDDMMYYYY(String(acc.dateTime || '').slice(0, 10))} · {acc.claimStatus}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="text-cyan-200">{veh?.plateNumber || acc.vehicleId}</div>
                            <div className="text-[10px] text-slate-400">{acc.driverName}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-white whitespace-nowrap">
                            {formatQAR(repair)}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-cyan-200 whitespace-nowrap">
                            {formatQAR(ins)}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-amber-200 whitespace-nowrap">
                            {formatQAR(drv)}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-rose-200 whitespace-nowrap">
                            {formatQAR(netCo)}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {posted ? (
                              <button
                                type="button"
                                onClick={() => setInspectJournalId(posted.journalId)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span>{posted.journalDocNo}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : canPost && repair > 0 ? (
                              <button
                                type="button"
                                onClick={() => openPostModal({ kind: 'accident', accident: acc })}
                                className="px-2.5 py-1 rounded-lg bg-cyan-600/85 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Post
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-500">
                                {repair <= 0 ? 'No Cost' : 'Pending'}
                              </span>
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
        </div>
      )}

      {/* Posting Confirmation Modal */}
      {modalState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">
                {modalState.kind === 'stock'
                  ? modalState.mode === 'restock'
                    ? `Post Restock Batch — ${modalState.item.itemCode}`
                    : `Post Stock Valuation — ${modalState.item.itemCode}`
                  : modalState.kind === 'fuel'
                    ? `Post ${modalState.label}`
                    : modalState.kind === 'maint'
                      ? `Post Fleet ${modalState.subKind} — ${modalState.label}`
                      : modalState.kind === 'fine'
                        ? `Post Traffic Fine #${modalState.fine.fineNumber}`
                        : `Post Accident Case ${modalState.accident.caseNumber}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalState(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalState.kind === 'stock' && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                  Amount (QAR)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={modalAmount}
                  onChange={e => setModalAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Posting Date
              </label>
              <input
                type="date"
                value={modalDate}
                onChange={e => setModalDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Credit / Settlement Account
              </label>
              <select
                value={modalCreditAccId}
                onChange={e => setModalCreditAccId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              >
                {creditAccountOptions.map(acc => (
                  <option key={acc.id} value={acc.id}>
                    {acc.code} — {acc.nameEn}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                <span>Creates an immutable Posted JV immediately.</span>
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalState(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmModal}
                disabled={busyId !== null}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                {busyId === 'modal' ? 'Posting to GL...' : 'Confirm & Post JV'}
              </button>
            </div>
          </div>
        </div>
      )}

      {inspectJournal && (
        <JournalDetailModal
          journal={inspectJournal}
          periods={periods}
          settings={settings}
          workflowConfigs={workflowConfigs}
          currentUser={currentUser}
          currentRole={currentRole}
          actor={actor}
          canEdit={false}
          canPostOrReverse={false}
          onClose={() => setInspectJournalId(null)}
          onEditDraft={() => {}}
          onSelectLinkedJournalId={id => setInspectJournalId(id)}
          onActionCompleted={async msg => {
            setSuccessMsg(msg);
            await Promise.all([onRefreshLedger(), loadOpsData()]);
          }}
        />
      )}
    </div>
  );
};
