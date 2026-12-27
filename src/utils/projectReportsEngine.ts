/**
 * Pure engine & exporters (Print, PDF, Excel with formulas) for
 * Task B: Project Dashboard > Reports.
 *
 * Reports:
 * - Monthly project-wise expense matrix (months as columns, categories as rows; per project & all projects)
 * - Project P&L summary
 * - Cost detail register
 * - Budget vs Actual (from acc_budgets)
 */
import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CompanyProject } from '../types';
import type { AccBudget } from '../services/accounting/accountingTypes';
import type { ProjectCostCategoryRecord, ProjectCostRecord } from '../types/projectFinanceTypes';
import type { ProjectPnlReport } from './projectPnlEngine';
import { escapeHtml, formatQAR, roundQAR } from './qatarDateMoney';

export function enumerateMonthsBetween(fromMonth: string, toMonth: string): string[] {
  const startMatch = /^(\d{4})-(\d{2})$/.exec(String(fromMonth || '').trim());
  const endMatch = /^(\d{4})-(\d{2})$/.exec(String(toMonth || '').trim());
  if (!startMatch || !endMatch) return [];
  let y = Number(startMatch[1]);
  let m = Number(startMatch[2]);
  const endY = Number(endMatch[1]);
  const endM = Number(endMatch[2]);
  const out: string[] = [];
  let safety = 0;
  while ((y < endY || (y === endY && m <= endM)) && safety < 60) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    safety += 1;
  }
  return out;
}

export interface ExpenseMatrixRow {
  categoryId: string;
  categoryName: string;
  isOverhead: boolean;
  monthAmounts: Record<string, number>;
  rowTotal: number;
}

export interface ExpenseMatrixReport {
  months: string[];
  projectLabel: string;
  rows: ExpenseMatrixRow[];
  columnTotals: Record<string, number>;
  grandTotal: number;
}

export function buildMonthlyExpenseMatrix(params: {
  costs: ProjectCostRecord[];
  categories: ProjectCostCategoryRecord[];
  fromMonth: string;
  toMonth: string;
  projectId: string; // 'ALL' or projectId
  projectLabel: string;
}): ExpenseMatrixReport {
  const { costs, categories, fromMonth, toMonth, projectId, projectLabel } = params;
  const months = enumerateMonthsBetween(fromMonth, toMonth);
  const monthSet = new Set(months);

  const rowMap = new Map<string, ExpenseMatrixRow>();
  for (const cat of categories) {
    const monthAmounts: Record<string, number> = {};
    for (const m of months) monthAmounts[m] = 0;
    rowMap.set(cat.id, {
      categoryId: cat.id,
      categoryName: cat.name,
      isOverhead: cat.isOverhead,
      monthAmounts,
      rowTotal: 0,
    });
  }

  for (const c of costs) {
    if (!monthSet.has(c.month)) continue;
    if (projectId !== 'ALL' && c.projectId !== projectId) continue;
    let row = rowMap.get(c.categoryId);
    if (!row) {
      const monthAmounts: Record<string, number> = {};
      for (const m of months) monthAmounts[m] = 0;
      row = {
        categoryId: c.categoryId,
        categoryName: c.categoryName || c.categoryId,
        isOverhead: c.isOverhead,
        monthAmounts,
        rowTotal: 0,
      };
      rowMap.set(c.categoryId, row);
    }
    row.monthAmounts[c.month] = roundQAR((row.monthAmounts[c.month] || 0) + Number(c.amountQAR || 0));
  }

  const rows = Array.from(rowMap.values()).map(r => ({
    ...r,
    rowTotal: roundQAR(months.reduce((s, m) => s + (r.monthAmounts[m] || 0), 0)),
  }));

  const columnTotals: Record<string, number> = {};
  for (const m of months) {
    columnTotals[m] = roundQAR(rows.reduce((s, r) => s + (r.monthAmounts[m] || 0), 0));
  }
  const grandTotal = roundQAR(rows.reduce((s, r) => s + r.rowTotal, 0));

  return { months, projectLabel, rows, columnTotals, grandTotal };
}

export interface BudgetVsActualRow {
  projectKey: string;
  projectName: string;
  budgetQAR: number;
  actualQAR: number;
  varianceQAR: number; // budget - actual (positive = under budget)
  utilizationPct: number;
  hasApprovedBudget: boolean;
}

export function buildBudgetVsActualReport(params: {
  projects: CompanyProject[];
  budgets: AccBudget[];
  costs: ProjectCostRecord[];
  fromMonth: string;
  toMonth: string;
  projectId: string; // 'ALL' or projectId
}): BudgetVsActualRow[] {
  const { projects, budgets, costs, fromMonth, toMonth, projectId } = params;
  const activeMonths = new Set(enumerateMonthsBetween(fromMonth, toMonth));
  const selectedYear = Number(String(fromMonth || '').slice(0, 4));
  const prorationRatio = activeMonths.size > 0 ? Math.min(1, activeMonths.size / 12) : 1;

  // Pick approved budgets matching the selected fiscal year (or latest approved)
  const relevantBudgets = budgets.filter(b => b.status === 'Approved');
  const yearBudgets = relevantBudgets.filter(b => String(b.fiscalYearCode || '').includes(String(selectedYear)));
  const useBudgets = yearBudgets.length > 0 ? yearBudgets : relevantBudgets;

  const actualByProject = new Map<string, number>();
  for (const c of costs) {
    if (!activeMonths.has(c.month)) continue;
    actualByProject.set(c.projectId, roundQAR((actualByProject.get(c.projectId) || 0) + Number(c.amountQAR || 0)));
  }

  const budgetByProject = new Map<string, number>();
  for (const b of useBudgets) {
    for (const line of b.lines || []) {
      const hint = String(line.project || line.costCentre || '').trim().toLowerCase();
      if (!hint) continue;
      const match = projects.find(
        p =>
          p.id.toLowerCase() === hint ||
          p.code.toLowerCase() === hint ||
          p.name.toLowerCase() === hint ||
          hint.includes(p.code.toLowerCase()) ||
          p.name.toLowerCase().includes(hint)
      );
      if (!match) continue;
      const lineAnnual =
        Array.isArray(line.months) && line.months.length === 12
          ? line.months.reduce((s, v) => s + Number(v || 0), 0)
          : Number(line.annualTotalQAR || 0);
      budgetByProject.set(match.id, roundQAR((budgetByProject.get(match.id) || 0) + lineAnnual * prorationRatio));
    }
  }

  const targetProjects = projectId === 'ALL' ? projects : projects.filter(p => p.id === projectId);
  return targetProjects.map(p => {
    const budgetQAR = roundQAR(budgetByProject.get(p.id) || 0);
    const actualQAR = roundQAR(actualByProject.get(p.id) || 0);
    const varianceQAR = roundQAR(budgetQAR - actualQAR);
    const utilizationPct = budgetQAR > 0 ? roundQAR((actualQAR / budgetQAR) * 100) : 0;
    return {
      projectKey: p.id,
      projectName: `${p.code} — ${p.name}`,
      budgetQAR,
      actualQAR,
      varianceQAR,
      utilizationPct,
      hasApprovedBudget: budgetQAR > 0,
    };
  });
}

function colLetter(index1Based: number): string {
  let n = index1Based;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export async function downloadProjectReportsExcel(params: {
  companyName: string;
  matrix: ExpenseMatrixReport;
  pnl: ProjectPnlReport;
  costDetails: ProjectCostRecord[];
  budgetRows: BudgetVsActualRow[];
  fileName: string;
}): Promise<void> {
  const { companyName, matrix, pnl, costDetails, budgetRows, fileName } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = companyName;

  // Sheet 1: Monthly Expense Matrix (with SUM formulas)
  const ws1 = wb.addWorksheet('Monthly Expense Matrix');
  ws1.addRow([`${companyName} — Monthly Project-Wise Expense Matrix (${matrix.projectLabel})`]).font = { bold: true, size: 13 };
  ws1.addRow([`Period: ${matrix.months[0] || ''} to ${matrix.months[matrix.months.length - 1] || ''} | Currency: QAR`]).font = { italic: true, size: 10 };
  ws1.addRow([]);

  const headerRow = ws1.addRow(['Category', 'Type', ...matrix.months, 'Total (QAR)']);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };

  const startDataRow = headerRow.number + 1;
  const totalColIdx = 2 + matrix.months.length + 1;
  const firstMonthCol = colLetter(3);
  const lastMonthCol = colLetter(2 + matrix.months.length);

  for (const r of matrix.rows) {
    const row = ws1.addRow([
      r.categoryName,
      r.isOverhead ? 'Overhead' : 'Direct',
      ...matrix.months.map(m => Number(r.monthAmounts[m] || 0)),
      0,
    ]);
    row.getCell(totalColIdx).value = {
      formula: matrix.months.length > 0 ? `SUM(${firstMonthCol}${row.number}:${lastMonthCol}${row.number})` : '0',
      result: r.rowTotal,
    };
    for (let c = 3; c <= totalColIdx; c++) row.getCell(c).numFmt = '#,##0.00';
  }

  const endDataRow = ws1.rowCount;
  const totalsRow = ws1.addRow(['GRAND TOTAL', '', ...matrix.months.map(() => 0), 0]);
  totalsRow.font = { bold: true };
  for (let c = 3; c <= totalColIdx; c++) {
    const letter = colLetter(c);
    totalsRow.getCell(c).value = {
      formula: endDataRow >= startDataRow ? `SUM(${letter}${startDataRow}:${letter}${endDataRow})` : '0',
      result: c === totalColIdx ? matrix.grandTotal : Number(matrix.columnTotals[matrix.months[c - 3]] || 0),
    };
    totalsRow.getCell(c).numFmt = '#,##0.00';
  }
  ws1.columns.forEach((col, idx) => { col.width = idx === 0 ? 28 : idx === 1 ? 12 : 14; });

  // Sheet 2: Project P&L (with Profit & Margin formulas)
  const ws2 = wb.addWorksheet('Project P&L');
  const h2 = ws2.addRow(['Project', 'Code', 'Issued Invoices', 'Credit Notes', 'Net Revenue', 'Direct Costs', 'Overhead', 'Net Profit', 'Margin %', 'Unbilled Hrs (Memo)']);
  h2.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  for (const r of pnl.rows) {
    const row = ws2.addRow([
      r.projectName, r.projectCode, r.grossInvoicedQAR, r.creditNotesQAR, 0, r.directCostsQAR, r.allocatedOverheadQAR, 0, 0, r.unbilledApprovedHours,
    ]);
    row.getCell(5).value = { formula: `C${row.number}-D${row.number}`, result: r.revenueQAR };
    row.getCell(8).value = { formula: `E${row.number}-F${row.number}-G${row.number}`, result: r.netProfitQAR };
    row.getCell(9).value = { formula: `IF(E${row.number}=0,0,H${row.number}/E${row.number}*100)`, result: r.marginPct };
    for (let c = 3; c <= 10; c++) row.getCell(c).numFmt = '#,##0.00';
  }
  ws2.columns.forEach((col, i) => { col.width = i === 0 ? 30 : 15; });

  // Sheet 3: Cost Detail
  const ws3 = wb.addWorksheet('Cost Detail');
  const h3 = ws3.addRow(['Date', 'Month', 'Project', 'Site', 'Category', 'Type', 'Description', 'Supplier', 'Source', 'Reference', 'Status', 'Amount (QAR)']);
  h3.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  for (const c of costDetails) {
    const row = ws3.addRow([
      c.date, c.month, c.projectName, c.siteName || '', c.categoryName, c.isOverhead ? 'Overhead' : 'Direct',
      c.description, c.supplierName || '', c.sourceType, c.reference, c.paidStatus, c.amountQAR,
    ]);
    row.getCell(12).numFmt = '#,##0.00';
  }
  ws3.columns.forEach((col, i) => { col.width = i === 6 ? 38 : 16; });

  // Sheet 4: Budget vs Actual
  const ws4 = wb.addWorksheet('Budget vs Actual');
  const h4 = ws4.addRow(['Project', 'Budget (QAR)', 'Actual (QAR)', 'Variance (QAR)', 'Utilization %']);
  h4.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h4.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  for (const b of budgetRows) {
    const row = ws4.addRow([b.projectName, b.budgetQAR, b.actualQAR, 0, 0]);
    row.getCell(4).value = { formula: `B${row.number}-C${row.number}`, result: b.varianceQAR };
    row.getCell(5).value = { formula: `IF(B${row.number}=0,0,C${row.number}/B${row.number}*100)`, result: b.utilizationPct };
    for (let c = 2; c <= 5; c++) row.getCell(c).numFmt = '#,##0.00';
  }
  ws4.columns.forEach((col, i) => { col.width = i === 0 ? 32 : 16; });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadProjectReportsPdf(params: {
  companyName: string;
  matrix: ExpenseMatrixReport;
  pnl: ProjectPnlReport;
  budgetRows: BudgetVsActualRow[];
  fileName: string;
}): void {
  const { companyName, matrix, pnl, budgetRows, fileName } = params;
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  pdf.setFontSize(13);
  pdf.text(`${companyName} — Monthly Project Expense Matrix`, 12, 14);
  pdf.setFontSize(9);
  pdf.text(`Scope: ${matrix.projectLabel} | Period: ${matrix.months[0] || ''} to ${matrix.months[matrix.months.length - 1] || ''} | All amounts in QAR`, 12, 20);

  autoTable(pdf, {
    startY: 25,
    head: [['Category', 'Type', ...matrix.months, 'Total']],
    body: [
      ...matrix.rows.map(r => [
        r.categoryName,
        r.isOverhead ? 'Overhead' : 'Direct',
        ...matrix.months.map(m => (r.monthAmounts[m] || 0).toFixed(2)),
        r.rowTotal.toFixed(2),
      ]),
      [
        'GRAND TOTAL',
        '',
        ...matrix.months.map(m => (matrix.columnTotals[m] || 0).toFixed(2)),
        matrix.grandTotal.toFixed(2),
      ],
    ],
    styles: { fontSize: 7.5, cellPadding: 1.5 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  pdf.addPage();
  pdf.setFontSize(12);
  pdf.text('Project Profit & Loss Summary (QAR)', 12, 14);
  autoTable(pdf, {
    startY: 20,
    head: [['Project', 'Net Revenue', 'Direct Costs', 'Overhead', 'Net Profit', 'Margin %', 'Unbilled Hrs (Memo)']],
    body: pnl.rows.map(r => [
      r.projectName,
      r.revenueQAR.toFixed(2),
      r.directCostsQAR.toFixed(2),
      r.allocatedOverheadQAR.toFixed(2),
      r.netProfitQAR.toFixed(2),
      `${r.marginPct.toFixed(2)}%`,
      r.unbilledApprovedHours.toFixed(2),
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  pdf.addPage();
  pdf.setFontSize(12);
  pdf.text('Budget vs Actual (QAR)', 12, 14);
  autoTable(pdf, {
    startY: 20,
    head: [['Project', 'Budget (QAR)', 'Actual (QAR)', 'Variance (QAR)', 'Utilization %']],
    body: budgetRows.map(b => [
      b.projectName,
      b.budgetQAR.toFixed(2),
      b.actualQAR.toFixed(2),
      b.varianceQAR.toFixed(2),
      `${b.utilizationPct.toFixed(2)}%`,
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  pdf.save(fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`);
}

export function buildProjectReportPrintHtml(params: {
  companyName: string;
  matrix: ExpenseMatrixReport;
  pnl: ProjectPnlReport;
  budgetRows: BudgetVsActualRow[];
}): string {
  const { companyName, matrix, pnl, budgetRows } = params;
  const matrixRowsHtml = matrix.rows
    .map(
      r =>
        `<tr><td>${escapeHtml(r.categoryName)}</td><td>${r.isOverhead ? 'Overhead' : 'Direct'}</td>${matrix.months
          .map(m => `<td class="num">${(r.monthAmounts[m] || 0).toFixed(2)}</td>`)
          .join('')}<td class="num strong">${r.rowTotal.toFixed(2)}</td></tr>`
    )
    .join('');

  const pnlHtml = pnl.rows
    .map(
      r =>
        `<tr><td>${escapeHtml(r.projectName)}</td><td class="num">${formatQAR(r.revenueQAR)}</td><td class="num">${formatQAR(
          r.directCostsQAR
        )}</td><td class="num">${formatQAR(r.allocatedOverheadQAR)}</td><td class="num strong">${formatQAR(
          r.netProfitQAR
        )}</td><td class="num">${r.marginPct.toFixed(2)}%</td><td class="num">${r.unbilledApprovedHours.toFixed(2)} hrs</td></tr>`
    )
    .join('');

  const budgetHtml = budgetRows
    .map(
      b =>
        `<tr><td>${escapeHtml(b.projectName)}</td><td class="num">${formatQAR(b.budgetQAR)}</td><td class="num">${formatQAR(
          b.actualQAR
        )}</td><td class="num">${formatQAR(b.varianceQAR)}</td><td class="num">${b.utilizationPct.toFixed(2)}%</td></tr>`
    )
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Project Reports</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    body { font-family: Arial, sans-serif; font-size: 10px; color: #0f172a; margin: 0; }
    h1 { font-size: 14px; margin: 0 0 2px; }
    h2 { font-size: 12px; margin: 14px 0 4px; page-break-after: avoid; }
    .sub { color: #475569; font-size: 9px; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; }
    th { background: #0f172a; color: #fff; font-size: 9px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .strong { font-weight: bold; }
    tfoot td { background: #f1f5f9; font-weight: bold; }
  </style></head><body>
    <h1>${escapeHtml(companyName)} — Project Financial Reports</h1>
    <div class="sub">Scope: ${escapeHtml(matrix.projectLabel)} | Period: ${escapeHtml(matrix.months[0] || '')} to ${escapeHtml(
      matrix.months[matrix.months.length - 1] || ''
    )} | Currency: QAR</div>
    <h2>1. Monthly Project-Wise Expense Matrix</h2>
    <table><thead><tr><th>Category</th><th>Type</th>${matrix.months.map(m => `<th class="num">${escapeHtml(m)}</th>`).join('')}<th class="num">Total</th></tr></thead>
      <tbody>${matrixRowsHtml}</tbody>
      <tfoot><tr><td>GRAND TOTAL</td><td></td>${matrix.months
        .map(m => `<td class="num">${(matrix.columnTotals[m] || 0).toFixed(2)}</td>`)
        .join('')}<td class="num">${matrix.grandTotal.toFixed(2)}</td></tr></tfoot>
    </table>
    <h2>2. Project Profit &amp; Loss</h2>
    <table><thead><tr><th>Project</th><th class="num">Net Revenue</th><th class="num">Direct Costs</th><th class="num">Overhead</th><th class="num">Net Profit</th><th class="num">Margin %</th><th class="num">Unbilled Hrs (Memo)</th></tr></thead><tbody>${pnlHtml}</tbody></table>
    <h2>3. Budget vs Actual</h2>
    <table><thead><tr><th>Project</th><th class="num">Budget</th><th class="num">Actual</th><th class="num">Variance</th><th class="num">Utilization %</th></tr></thead><tbody>${budgetHtml}</tbody></table>
  </body></html>`;
}
