import React, { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Download,
  FileText,
  HardDrive,
  Package,
  Printer,
  ShieldAlert,
  TrendingDown,
  UserCheck
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { AssetRegisterSection } from '../../types';
import { calculateAssetDepreciation } from '../../utils/assetDepreciation';
import {
  buildCompanyLetterheadHtml,
  classifyAssetSection,
  exportRowsToCsv,
  formatQAR,
  getAssetCurrentUser,
  getAssetCustodian,
  getAssetPurchaseValueQAR,
  getFiscalYearBounds,
  getQatarTodayISO,
  printHtmlSafely
} from '../../utils/assetManagementUtils';
import { escapeHtml, parseISODateParts } from '../../utils/qatarDateMoney';

type ReportKind =
  | 'register'
  | 'depreciation'
  | 'custody'
  | 'disposals'
  | 'audits'
  | 'stock';

export const AssetReportsTab: React.FC = () => {
  const {
    assets,
    inventoryItems,
    itemIssuances,
    assetDisposals,
    assetAudits,
    assetAuditLines,
    company
  } = useHR();

  const today = useMemo(() => getQatarTodayISO(), []);
  const currentYear = useMemo(() => parseISODateParts(today)?.year || 2026, [today]);
  const fyStartMonth = company?.fiscalYearStartMonth || 1;

  const [reportKind, setReportKind] = useState<ReportKind>('register');
  const [sectionFilter, setSectionFilter] = useState<AssetRegisterSection | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [fiscalYear, setFiscalYear] = useState<number>(currentYear);

  const fyBounds = useMemo(() => getFiscalYearBounds(fiscalYear, fyStartMonth), [fiscalYear, fyStartMonth]);

  const filteredAssets = useMemo(() => {
    return assets.filter(a => {
      if (sectionFilter !== 'All' && classifyAssetSection(a) !== sectionFilter) return false;
      if (statusFilter !== 'All' && a.status !== statusFilter) return false;
      return true;
    });
  }, [assets, sectionFilter, statusFilter]);

  const totals = useMemo(() => {
    return filteredAssets.reduce(
      (acc, a) => {
        const pv = getAssetPurchaseValueQAR(a);
        const dep = calculateAssetDepreciation(a);
        acc.purchase += pv;
        acc.nbv += dep.currentValue;
        acc.dep += dep.accumulatedDepreciation;
        return acc;
      },
      { purchase: 0, nbv: 0, dep: 0 }
    );
  }, [filteredAssets]);

  const issuedAssets = useMemo(() => filteredAssets.filter(a => a.status === 'Issued'), [filteredAssets]);

  const fyPurchases = useMemo(
    () =>
      filteredAssets.filter(
        a => a.purchaseDate && a.purchaseDate >= fyBounds.startISO && a.purchaseDate <= fyBounds.endISO
      ),
    [filteredAssets, fyBounds]
  );

  const handlePrint = () => {
    if (reportKind === 'register' || reportKind === 'depreciation') {
      const rowsHtml = filteredAssets
        .map(a => {
          const pv = getAssetPurchaseValueQAR(a);
          const dep = calculateAssetDepreciation(a);
          const cust = getAssetCustodian(a);
          return `<tr>
            <td class="mono">${escapeHtml(a.assetCode)}</td>
            <td>${escapeHtml(a.name)}</td>
            <td>${escapeHtml(classifyAssetSection(a).toUpperCase())} / ${escapeHtml(a.category)}</td>
            <td>${escapeHtml(a.storageLocation || '—')}</td>
            <td>${escapeHtml(cust.name || 'Store')}</td>
            <td class="mono">${escapeHtml(a.purchaseDate || '—')}</td>
            <td class="num">${formatQAR(pv)}</td>
            <td class="num">${dep.annualDepreciationPct}%</td>
            <td class="num">${formatQAR(dep.accumulatedDepreciation)}</td>
            <td class="num"><strong>${formatQAR(dep.currentValue)}</strong></td>
          </tr>`;
        })
        .join('');
      printHtmlSafely(
        buildCompanyLetterheadHtml({
          company,
          title: reportKind === 'depreciation' ? 'Asset Depreciation & Net Book Value Schedule' : 'Master Fixed Asset Register & Valuation Report',
          subtitle: `Section: ${sectionFilter} | Status: ${statusFilter} | Valuation Date: ${today}`,
          bodyHtml: `
            <div class="kpi-row">
              <div class="kpi"><div class="kpi-label">Assets</div><div class="kpi-val">${filteredAssets.length}</div></div>
              <div class="kpi"><div class="kpi-label">Purchase Value</div><div class="kpi-val">${formatQAR(totals.purchase)}</div></div>
              <div class="kpi"><div class="kpi-label">Accumulated Dep.</div><div class="kpi-val">${formatQAR(totals.dep)}</div></div>
              <div class="kpi"><div class="kpi-label">Net Book Value</div><div class="kpi-val">${formatQAR(totals.nbv)}</div></div>
            </div>
            <table>
              <thead><tr><th>Tag</th><th>Asset</th><th>Category</th><th>Location</th><th>Custodian</th><th>Purchased</th><th class="num">Cost (QAR)</th><th class="num">Rate</th><th class="num">Accum. Dep</th><th class="num">NBV (QAR)</th></tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          `
        })
      );
      return;
    }

    if (reportKind === 'custody') {
      const rowsHtml = issuedAssets
        .map(a => {
          const cust = getAssetCustodian(a);
          const usr = getAssetCurrentUser(a);
          return `<tr>
            <td class="mono">${escapeHtml(a.assetCode)}</td>
            <td>${escapeHtml(a.name)}</td>
            <td>${escapeHtml(a.storageLocation || '—')}</td>
            <td><strong>${escapeHtml(cust.name || '—')}</strong> (${escapeHtml(cust.empNo || '')})</td>
            <td>${escapeHtml(usr.name || 'Same as Custodian')}</td>
            <td class="mono">${escapeHtml(a.issueDate || a.ownershipSince || '—')}</td>
            <td class="mono">${escapeHtml(a.expectedReturnDate || 'Permanent')}</td>
          </tr>`;
        })
        .join('');
      printHtmlSafely(
        buildCompanyLetterheadHtml({
          company,
          title: 'Asset Custody & Accountability Report',
          subtitle: `Active Issued Assets: ${issuedAssets.length}`,
          bodyHtml: `<table><thead><tr><th>Tag</th><th>Asset</th><th>Location</th><th>Accountable Custodian</th><th>Current User</th><th>Issued On</th><th>Expected Return</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="7">No issued assets.</td></tr>'}</tbody></table>`
        })
      );
      return;
    }

    if (reportKind === 'disposals') {
      const rowsHtml = assetDisposals
        .map(
          d => `<tr>
            <td class="mono">${escapeHtml(d.disposalNumber)}</td>
            <td class="mono">${escapeHtml(d.assetCode)}</td>
            <td>${escapeHtml(d.assetName)}</td>
            <td>${escapeHtml(d.reason)}</td>
            <td class="mono">${escapeHtml(d.disposalDate)}</td>
            <td class="num">${formatQAR(d.bookValueQAR)}</td>
            <td class="num">${formatQAR(d.saleValueQAR)}</td>
            <td>${escapeHtml(d.status)}</td>
          </tr>`
        )
        .join('');
      printHtmlSafely(
        buildCompanyLetterheadHtml({
          company,
          title: 'Asset Disposals, Write-Offs & Recovery Report',
          subtitle: `Total Requests: ${assetDisposals.length}`,
          bodyHtml: `<table><thead><tr><th>Ref</th><th>Tag</th><th>Asset</th><th>Reason</th><th>Date</th><th class="num">NBV (QAR)</th><th class="num">Proceeds (QAR)</th><th>Status</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="8">No disposals logged.</td></tr>'}</tbody></table>`
        })
      );
      return;
    }

    if (reportKind === 'audits') {
      const discrepancies = assetAuditLines.filter(l => l.result !== 'Found' && l.result !== 'Pending');
      const rowsHtml = discrepancies
        .map(
          l => `<tr>
            <td class="mono">${escapeHtml(l.assetCode)}</td>
            <td>${escapeHtml(l.assetName)}</td>
            <td>${escapeHtml(l.expectedLocation)}</td>
            <td>${escapeHtml(l.expectedCustodian || 'Store')}</td>
            <td><strong>${escapeHtml(l.result)}</strong></td>
            <td>${escapeHtml(l.notes || '—')}</td>
          </tr>`
        )
        .join('');
      printHtmlSafely(
        buildCompanyLetterheadHtml({
          company,
          title: 'Physical Verification & Audit Discrepancy Report',
          subtitle: `Audit Sessions: ${assetAudits.length} | Discrepancies: ${discrepancies.length}`,
          bodyHtml: `<table><thead><tr><th>Tag</th><th>Asset</th><th>Expected Location</th><th>Expected Custodian</th><th>Audit Finding</th><th>Notes</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="6">Zero discrepancies found across audits.</td></tr>'}</tbody></table>`
        })
      );
      return;
    }

    const stockRows = inventoryItems
      .map(
        i => `<tr>
          <td class="mono">${escapeHtml(i.itemCode)}</td>
          <td>${escapeHtml(i.name)}</td>
          <td>${escapeHtml(i.category)}</td>
          <td>${escapeHtml(i.storageLocation)}</td>
          <td class="num">${i.balanceStock} ${escapeHtml(i.unit)}</td>
          <td class="num">${formatQAR(i.unitPriceQAR)}</td>
          <td class="num">${formatQAR(i.balanceStock * i.unitPriceQAR)}</td>
          <td>${escapeHtml(i.status)}</td>
        </tr>`
      )
      .join('');
    printHtmlSafely(
      buildCompanyLetterheadHtml({
        company,
        title: 'Consumables, PPE & Warehouse Stock Valuation Report',
        subtitle: `Items: ${inventoryItems.length} | Active Issuance Vouchers: ${itemIssuances.filter(v => v.status === 'Issued / In Use').length}`,
        bodyHtml: `<table><thead><tr><th>Code</th><th>Item</th><th>Category</th><th>Location</th><th class="num">Balance</th><th class="num">Unit Cost</th><th class="num">Valuation (QAR)</th><th>Status</th></tr></thead><tbody>${stockRows}</tbody></table>`
      })
    );
  };

  const handleCsv = () => {
    if (reportKind === 'register' || reportKind === 'depreciation') {
      exportRowsToCsv(
        `ATC_Asset_${reportKind}_${today}.csv`,
        ['Tag', 'Section', 'Name', 'Category', 'Location', 'Custodian', 'Purchase Date', 'Purchase QAR', 'Dep %', 'Accum Dep QAR', 'Net Book Value QAR', 'Status'],
        filteredAssets.map(a => {
          const dep = calculateAssetDepreciation(a);
          return [
            a.assetCode,
            classifyAssetSection(a).toUpperCase(),
            a.name,
            a.category,
            a.storageLocation || '',
            getAssetCustodian(a).name || '',
            a.purchaseDate || '',
            getAssetPurchaseValueQAR(a).toFixed(2),
            dep.annualDepreciationPct,
            dep.accumulatedDepreciation.toFixed(2),
            dep.currentValue.toFixed(2),
            a.status
          ];
        })
      );
    } else if (reportKind === 'custody') {
      exportRowsToCsv(
        `ATC_Asset_Custody_${today}.csv`,
        ['Tag', 'Asset', 'Location', 'Custodian', 'EmpNo', 'Current User', 'Issued Date', 'Expected Return'],
        issuedAssets.map(a => {
          const cust = getAssetCustodian(a);
          const usr = getAssetCurrentUser(a);
          return [a.assetCode, a.name, a.storageLocation || '', cust.name || '', cust.empNo || '', usr.name || '', a.issueDate || a.ownershipSince || '', a.expectedReturnDate || ''];
        })
      );
    } else if (reportKind === 'disposals') {
      exportRowsToCsv(
        `ATC_Asset_Disposals_${today}.csv`,
        ['Ref', 'Tag', 'Asset', 'Reason', 'Date', 'NBV QAR', 'Sale Value QAR', 'Buyer', 'Status'],
        assetDisposals.map(d => [d.disposalNumber, d.assetCode, d.assetName, d.reason, d.disposalDate, d.bookValueQAR, d.saleValueQAR, d.buyerOrRecipient || '', d.status])
      );
    } else if (reportKind === 'audits') {
      exportRowsToCsv(
        `ATC_Asset_Audits_${today}.csv`,
        ['Audit ID', 'Tag', 'Asset', 'Expected Location', 'Expected Custodian', 'Result', 'Notes'],
        assetAuditLines.map(l => [l.auditId, l.assetCode, l.assetName, l.expectedLocation, l.expectedCustodian || '', l.result, l.notes || ''])
      );
    } else {
      exportRowsToCsv(
        `ATC_Stock_Valuation_${today}.csv`,
        ['Code', 'Item', 'Category', 'Location', 'Balance', 'Unit', 'Unit Price QAR', 'Total Value QAR', 'Status'],
        inventoryItems.map(i => [i.itemCode, i.name, i.category, i.storageLocation, i.balanceStock, i.unit, i.unitPriceQAR, (i.balanceStock * i.unitPriceQAR).toFixed(2), i.status])
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'register' as const, label: 'Fixed Asset Register', icon: HardDrive },
            { id: 'depreciation' as const, label: 'Depreciation Schedule', icon: TrendingDown },
            { id: 'custody' as const, label: 'Custody & Accountability', icon: UserCheck },
            { id: 'disposals' as const, label: 'Disposals & Write-Offs', icon: ShieldAlert },
            { id: 'audits' as const, label: 'Audit Discrepancies', icon: ClipboardCheck },
            { id: 'stock' as const, label: 'Stock & PPE Valuation', icon: Package }
          ].map(r => {
            const Icon = r.icon;
            const active = reportKind === r.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => setReportKind(r.id)}
                className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  active ? 'bg-cyan-500/20 border border-cyan-400/50 text-white font-bold' : 'text-slate-300 hover:text-white hover:bg-slate-800 border border-transparent'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span>{r.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(reportKind === 'register' || reportKind === 'depreciation' || reportKind === 'custody') && (
            <>
              <select value={sectionFilter} onChange={e => setSectionFilter(e.target.value as AssetRegisterSection | 'All')} className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white">
                <option value="All">All Asset Groups</option>
                <option value="vehicles">Vehicles</option>
                <option value="office">Office Assets</option>
                <option value="it">IT Equipment</option>
                <option value="tools">Tools &amp; Other</option>
              </select>
              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white">
                <option value="All">All Statuses</option>
                <option value="Available">Available</option>
                <option value="Issued">Issued</option>
                <option value="Under Maintenance">Under Maintenance</option>
                <option value="Retired">Retired</option>
                <option value="Disposed">Disposed</option>
              </select>
            </>
          )}
          <select value={fiscalYear} onChange={e => setFiscalYear(Number(e.target.value))} className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono">
            {[currentYear + 1, currentYear, currentYear - 1, currentYear - 2].map(y => (
              <option key={y} value={y}>FY {y}</option>
            ))}
          </select>
          <button type="button" onClick={handleCsv} className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Export CSV</span>
          </button>
          <button type="button" onClick={handlePrint} className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Printer className="w-3.5 h-3.5" />
            <span>Print A4 Letterhead</span>
          </button>
        </div>
      </div>

      {/* Report Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400">FY Purchases ({fyBounds.label})</div>
          <div className="text-lg font-bold text-white font-mono tabular-nums mt-0.5">
            {fyPurchases.length} · {formatQAR(fyPurchases.reduce((s, a) => s + getAssetPurchaseValueQAR(a), 0))}
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400">Filtered Purchase Value</div>
          <div className="text-lg font-bold text-cyan-300 font-mono tabular-nums mt-0.5">{formatQAR(totals.purchase)}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400">Filtered Current NBV</div>
          <div className="text-lg font-bold text-emerald-400 font-mono tabular-nums mt-0.5">{formatQAR(totals.nbv)}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400">Accumulated Depreciation</div>
          <div className="text-lg font-bold text-amber-300 font-mono tabular-nums mt-0.5">{formatQAR(totals.dep)}</div>
        </div>
      </div>

      {/* Preview Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto max-h-[540px]">
          {(reportKind === 'register' || reportKind === 'depreciation') && (
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold sticky top-0">
                <tr>
                  <th className="py-3 px-4">Tag</th>
                  <th className="py-3 px-4">Asset</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Custodian</th>
                  <th className="py-3 px-4">Purchased</th>
                  <th className="py-3 px-4 text-right">Purchase (QAR)</th>
                  <th className="py-3 px-4 text-right">Dep %</th>
                  <th className="py-3 px-4 text-right">Current NBV (QAR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredAssets.map(a => {
                  const dep = calculateAssetDepreciation(a);
                  return (
                    <tr key={a.id} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-bold text-cyan-300">{a.assetCode}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-white">{a.name}</div>
                        <div className="text-[10px] text-slate-400">{a.category}</div>
                      </td>
                      <td className="py-2.5 px-4">{a.storageLocation || '—'}</td>
                      <td className="py-2.5 px-4">{getAssetCustodian(a).name || 'Store'}</td>
                      <td className="py-2.5 px-4 font-mono">{a.purchaseDate || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatQAR(getAssetPurchaseValueQAR(a))}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{dep.annualDepreciationPct}%</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-400">{formatQAR(dep.currentValue)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {reportKind === 'custody' && (
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold sticky top-0">
                <tr>
                  <th className="py-3 px-4">Tag</th>
                  <th className="py-3 px-4">Asset</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Accountable Custodian</th>
                  <th className="py-3 px-4">Current User</th>
                  <th className="py-3 px-4">Issued On</th>
                  <th className="py-3 px-4">Expected Return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {issuedAssets.map(a => {
                  const cust = getAssetCustodian(a);
                  const usr = getAssetCurrentUser(a);
                  return (
                    <tr key={a.id} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-bold text-cyan-300">{a.assetCode}</td>
                      <td className="py-2.5 px-4 font-semibold text-white">{a.name}</td>
                      <td className="py-2.5 px-4">{a.storageLocation || '—'}</td>
                      <td className="py-2.5 px-4">{cust.name || '—'} ({cust.empNo || ''})</td>
                      <td className="py-2.5 px-4">{usr.name || 'Same'}</td>
                      <td className="py-2.5 px-4 font-mono">{a.issueDate || a.ownershipSince || '—'}</td>
                      <td className="py-2.5 px-4 font-mono">{a.expectedReturnDate || 'Permanent'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {reportKind === 'disposals' && (
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold sticky top-0">
                <tr>
                  <th className="py-3 px-4">Ref</th>
                  <th className="py-3 px-4">Asset</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">NBV (QAR)</th>
                  <th className="py-3 px-4 text-right">Proceeds (QAR)</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {assetDisposals.map(d => (
                  <tr key={d.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-bold text-rose-300">{d.disposalNumber}</td>
                    <td className="py-2.5 px-4">{d.assetCode} — {d.assetName}</td>
                    <td className="py-2.5 px-4">{d.reason}</td>
                    <td className="py-2.5 px-4 font-mono">{d.disposalDate}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatQAR(d.bookValueQAR)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-400">{formatQAR(d.saleValueQAR)}</td>
                    <td className="py-2.5 px-4">{d.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {reportKind === 'audits' && (
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold sticky top-0">
                <tr>
                  <th className="py-3 px-4">Audit No</th>
                  <th className="py-3 px-4">Title &amp; Cycle</th>
                  <th className="py-3 px-4">Scope</th>
                  <th className="py-3 px-4 text-right">Verified</th>
                  <th className="py-3 px-4 text-right">Missing</th>
                  <th className="py-3 px-4 text-right">Damaged / Wrong Loc</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {assetAudits.map(au => (
                  <tr key={au.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-bold text-cyan-300">{au.auditNumber}</td>
                    <td className="py-2.5 px-4">{au.title} ({au.cycleName})</td>
                    <td className="py-2.5 px-4">{au.scopeType}: {au.scopeValue}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{au.foundCount + au.missingCount + au.damagedCount + au.wrongLocationCount}/{au.totalExpected}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-rose-400">{au.missingCount}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-300">{au.damagedCount + au.wrongLocationCount}</td>
                    <td className="py-2.5 px-4">{au.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {reportKind === 'stock' && (
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold sticky top-0">
                <tr>
                  <th className="py-3 px-4">Item Code</th>
                  <th className="py-3 px-4">Item Name</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4 text-right">Balance</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4 text-right">Valuation (QAR)</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {inventoryItems.map(i => (
                  <tr key={i.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-bold text-amber-300">{i.itemCode}</td>
                    <td className="py-2.5 px-4">{i.name}</td>
                    <td className="py-2.5 px-4">{i.storageLocation}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{i.balanceStock} {i.unit}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatQAR(i.unitPriceQAR)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-400">{formatQAR(i.balanceStock * i.unitPriceQAR)}</td>
                    <td className="py-2.5 px-4">{i.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
