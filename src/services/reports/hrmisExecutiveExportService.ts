import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatMonthKeyLabel } from './manpowerVarianceService';
import {
  formatCompactQAR,
  formatExactQAR,
  HrmisExecutiveMisReport,
} from './hrmisExecutiveMisService';

function styleHeaderRow(row: ExcelJS.Row, colCount: number) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  for (let i = 1; i <= colCount; i++) {
    const cell = row.getCell(i);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' },
    };
    cell.alignment = { vertical: 'middle', horizontal: i > 3 ? 'right' : 'left' };
  }
  row.height = 22;
}

export async function exportHrmisExecutiveExcelAllSheets(params: {
  report: HrmisExecutiveMisReport;
  companyName: string;
  generatedByName: string;
}): Promise<void> {
  const { report, companyName, generatedByName } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = generatedByName || 'HRMS ERP';
  wb.created = new Date(report.generatedAt);

  const canSeeFin = report.financialsIncluded;
  const periodLabel = `${formatMonthKeyLabel(report.fromMonth)} to ${formatMonthKeyLabel(report.toMonth)}`;

  // Sheet 1: Executive Summary
  const wsSummary = wb.addWorksheet('Executive Summary');
  wsSummary.addRow([`${companyName} — HRMIS Executive Management Report (QAR)`]).font = {
    bold: true,
    size: 14,
    color: { argb: 'FF0F172A' },
  };
  wsSummary.addRow([
    `Report Type: ${report.reportType}`,
    `Scope: ${report.scopeLabel}`,
    `Period: ${periodLabel}`,
  ]);
  wsSummary.addRow([
    `Report ID: ${report.reportId}`,
    `Generated: ${report.generatedAt.slice(0, 19).replace('T', ' ')} UTC`,
    `Last Synced Manpower Planning: ${report.lastSyncedWithManpowerAt.slice(0, 19).replace('T', ' ')}`,
  ]);
  wsSummary.addRow([]);

  const kpiHeader = wsSummary.addRow(['Executive KPI', 'Current Value', 'Benchmark / Reference']);
  styleHeaderRow(kpiHeader, 3);
  wsSummary.addRow([
    'Total Active Headcount',
    report.kpis.totalActiveHeadcount,
    `${report.kpis.headcountChangeVsPrevHalfPct >= 0 ? '+' : ''}${report.kpis.headcountChangeVsPrevHalfPct.toFixed(1)}% vs prev. 6M | ${report.kpis.openPositionsCount} open positions`,
  ]);
  wsSummary.addRow([
    'Monthly Payroll Cost (QAR)',
    canSeeFin ? report.kpis.monthlyPayrollCostQAR ?? 0 : 'Confidential',
    canSeeFin
      ? `${report.kpis.monthlyPayrollVsBudgetPct ?? 0}% vs budget | YTD ${formatExactQAR(report.kpis.ytdPayrollCostQAR)}`
      : 'Restricted',
  ]);
  wsSummary.addRow([
    'YTD Budget Variance (QAR)',
    canSeeFin ? report.kpis.ytdBudgetVarianceQAR ?? 0 : 'Confidential',
    canSeeFin
      ? `${(report.kpis.ytdBudgetVariancePct ?? 0) <= 0 ? 'Under Budget' : 'Over Budget'} (${Math.abs(report.kpis.ytdBudgetVariancePct ?? 0).toFixed(1)}%)`
      : 'Restricted',
  ]);
  wsSummary.addRow([
    'Project Manpower Fulfillment %',
    `${report.kpis.fulfillmentPct.toFixed(1)}%`,
    `Req: ${report.kpis.requiredHeadcount} | Act: ${report.kpis.actualHeadcount} | Deficit: ${report.kpis.deficitHeadcount}`,
  ]);
  wsSummary.addRow([
    'Turnover & Attrition %',
    `${report.kpis.turnoverAttritionPct.toFixed(1)}%`,
    `Target: ${report.kpis.attritionTargetPct.toFixed(1)}% | Voluntary: ${report.kpis.voluntaryAttritionPct.toFixed(1)}%`,
  ]);
  wsSummary.addRow([
    'Qatarization Rate %',
    `${report.keyRatios.qatarizationRatePct.toFixed(1)}%`,
    `${report.keyRatios.qatarisCount} Qatari nationals`,
  ]);
  wsSummary.addRow([
    'Overtime Share %',
    canSeeFin ? `${report.keyRatios.overtimeSharePct.toFixed(1)}%` : 'Restricted',
    canSeeFin ? formatExactQAR(report.keyRatios.overtimeCostQAR) : 'Restricted',
  ]);
  wsSummary.addRow([
    'Average Cost / Employee (QAR)',
    canSeeFin ? report.keyRatios.avgCostPerEmployeeQAR ?? 0 : 'Confidential',
    'Monthly per active employee',
  ]);

  wsSummary.addRow([]);
  const insHeader = wsSummary.addRow(['Insight Category', 'Status', 'Headline', 'Executive Detail']);
  styleHeaderRow(insHeader, 4);
  report.executiveSummaryRows.forEach(r => {
    wsSummary.addRow([r.category, r.statusLabel, r.headlineMetric, r.insightDetail]);
  });
  wsSummary.addRow([]);
  wsSummary.addRow([report.dataSourceNote]);
  wsSummary.addRow([`CONFIDENTIAL — Prepared by ${generatedByName}`]);
  wsSummary.columns = [{ width: 32 }, { width: 24 }, { width: 38 }, { width: 64 }];

  // Sheet 2: Project Manpower
  const wsProjects = wb.addWorksheet('Project Manpower');
  const projHeaders = [
    'Project Code',
    'Project Name',
    'Division',
    'Status',
    'Required (Approved)',
    'Actual Active',
    'Gap (Actual - Req)',
    'Fulfillment %',
    ...(canSeeFin ? ['Budgeted Cost (QAR)', 'Actual Payroll Cost (QAR)', 'Cost Impact (QAR)'] : []),
  ];
  styleHeaderRow(wsProjects.addRow(projHeaders), projHeaders.length);
  report.projectsBreakdown.forEach(p => {
    wsProjects.addRow([
      p.project_code,
      p.project_name,
      p.division,
      p.status,
      p.required_headcount,
      p.actual_headcount,
      p.gap,
      p.fulfillment_pct,
      ...(canSeeFin ? [p.budgeted_cost_qar ?? 0, p.actual_cost_qar ?? 0, p.qar_cost_impact ?? 0] : []),
    ]);
  });
  wsProjects.addRow([
    'TOTAL',
    `${report.projectsBreakdown.length} Projects`,
    '',
    '',
    report.projectChart.totalRequired,
    report.projectChart.totalActual,
    report.projectChart.overallGap,
    report.kpis.fulfillmentPct,
    ...(canSeeFin
      ? [
          report.varianceReport.totals.budgeted_cost_qar ?? 0,
          report.varianceReport.totals.actual_cost_qar ?? 0,
          report.varianceReport.totals.qar_cost_impact ?? 0,
        ]
      : []),
  ]).font = { bold: true };
  wsProjects.columns = projHeaders.map((_, idx) => ({ width: idx === 1 ? 30 : 20 }));

  // Sheet 3: 6M Payroll Breakdown
  const wsSixM = wb.addWorksheet('6M Payroll Breakdown');
  const sixHeaders = canSeeFin
    ? [
        'Month',
        'Active HC',
        'Base Salary (QAR)',
        'Overtime & Allowances (QAR)',
        'EOSB Gratuity & Benefits (QAR)',
        'Pension & Qatarization Social Ins. (QAR)',
        'Total Payroll (QAR)',
        'Budget Baseline (QAR)',
      ]
    : ['Month', 'Active HC', 'Financial Breakdown'];
  styleHeaderRow(wsSixM.addRow(sixHeaders), sixHeaders.length);
  report.payrollSixMonths.months.forEach(m => {
    wsSixM.addRow(
      canSeeFin
        ? [
            m.monthLabel,
            m.headcount,
            m.baseSalaryQAR,
            m.overtimeAndAllowancesQAR,
            m.eosbAndBenefitsQAR,
            m.pensionAndSocialInsQAR,
            m.totalPayrollQAR,
            m.budgetBaselineQAR,
          ]
        : [m.monthLabel, m.headcount, 'Restricted']
    );
  });
  wsSixM.columns = sixHeaders.map(() => ({ width: 24 }));

  // Sheet 4: YTD Budget Variance
  const wsYtd = wb.addWorksheet('YTD Budget Variance');
  const ytdHeaders = canSeeFin
    ? ['Month', 'Actual Payroll (QAR)', 'Approved Budget (QAR)', 'Variance (QAR)', 'Variance %']
    : ['Month', 'Financial Variance'];
  styleHeaderRow(wsYtd.addRow(ytdHeaders), ytdHeaders.length);
  report.ytdVarianceSeries.months.forEach(m => {
    wsYtd.addRow(
      canSeeFin
        ? [m.monthLabel, m.actualCostQAR, m.budgetCostQAR, m.varianceQAR, `${m.variancePct}%`]
        : [m.monthLabel, 'Restricted']
    );
  });
  wsYtd.columns = ytdHeaders.map(() => ({ width: 24 }));

  // Sheet 5: Designation / Role Breakdown
  const wsRoles = wb.addWorksheet('Role Breakdown');
  const roleHeaders = [
    'Project Code',
    'Project Name',
    'Designation / Role',
    'Category',
    'Required HC',
    'Actual HC',
    'Gap',
  ];
  styleHeaderRow(wsRoles.addRow(roleHeaders), roleHeaders.length);
  report.projectsBreakdown.forEach(p => {
    p.roles.forEach(r => {
      wsRoles.addRow([
        p.project_code,
        p.project_name,
        r.roleOrDesignation,
        r.category,
        r.required_headcount,
        r.actual_headcount,
        r.gap,
      ]);
    });
  });
  wsRoles.columns = roleHeaders.map((_, idx) => ({ width: idx === 1 || idx === 2 ? 28 : 18 }));

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${report.reportId}_Executive_MIS.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportHrmisExecutivePdf(params: {
  report: HrmisExecutiveMisReport;
  companyName: string;
  generatedByName: string;
}): void {
  const { report, companyName, generatedByName } = params;
  const canSeeFin = report.financialsIncluded;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 842, 68, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(`${companyName} — HRMIS Executive Management Report (QAR)`, 36, 28);
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${report.reportType}  |  Scope: ${report.scopeLabel}  |  Period: ${formatMonthKeyLabel(report.fromMonth)} – ${formatMonthKeyLabel(report.toMonth)}`,
    36,
    46
  );
  doc.text(`Report ID: ${report.reportId}  |  Generated: ${report.generatedAt.slice(0, 10)}`, 36, 60);

  // KPI Strip Table
  autoTable(doc, {
    startY: 82,
    head: [
      [
        'Active Headcount',
        'Monthly Payroll (QAR)',
        'YTD Budget Variance',
        'Manpower Fulfillment',
        'Turnover & Attrition',
      ],
    ],
    body: [
      [
        `${report.kpis.totalActiveHeadcount} (${report.kpis.headcountChangeVsPrevHalfPct >= 0 ? '+' : ''}${report.kpis.headcountChangeVsPrevHalfPct.toFixed(1)}% vs 6M | ${report.kpis.openPositionsCount} Open)`,
        canSeeFin
          ? `${formatCompactQAR(report.kpis.monthlyPayrollCostQAR)} (${formatExactQAR(report.kpis.monthlyPayrollCostQAR)})`
          : 'Confidential',
        canSeeFin
          ? `${formatCompactQAR(report.kpis.ytdBudgetVarianceQAR)} (${(report.kpis.ytdBudgetVariancePct ?? 0).toFixed(1)}%)`
          : 'Confidential',
        `${report.kpis.fulfillmentPct.toFixed(1)}% (Req ${report.kpis.requiredHeadcount} / Act ${report.kpis.actualHeadcount})`,
        `${report.kpis.turnoverAttritionPct.toFixed(1)}% (Target ${report.kpis.attritionTargetPct.toFixed(1)}%)`,
      ],
    ],
    styles: { fontSize: 8.5, cellPadding: 6 },
    headStyles: { fillColor: [30, 41, 59], textColor: 255 },
  });

  // Project Manpower Actual vs Required
  const projStartY = ((doc as any).lastAutoTable?.finalY || 140) + 14;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text('Project Manpower Report: Actual vs. Required Staffing', 36, projStartY);

  autoTable(doc, {
    startY: projStartY + 6,
    head: [
      [
        'Code',
        'Project Name',
        'Division',
        'Required',
        'Actual',
        'Gap',
        'Fulfillment %',
        ...(canSeeFin ? ['Budget (QAR)', 'Actual Payroll (QAR)', 'Variance (QAR)'] : []),
      ],
    ],
    body: report.projectsBreakdown.map(p => [
      p.project_code,
      p.project_name,
      p.division,
      String(p.required_headcount),
      String(p.actual_headcount),
      p.gap > 0 ? `+${p.gap}` : String(p.gap),
      `${p.fulfillment_pct.toFixed(1)}%`,
      ...(canSeeFin
        ? [
            formatExactQAR(p.budgeted_cost_qar),
            formatExactQAR(p.actual_cost_qar),
            formatExactQAR(p.qar_cost_impact),
          ]
        : []),
    ]),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  // Management Insight & Executive Summary
  const sumStartY = ((doc as any).lastAutoTable?.finalY || 320) + 16;
  doc.setFontSize(11);
  doc.text('Management Insight & Executive Summary', 36, sumStartY);

  autoTable(doc, {
    startY: sumStartY + 6,
    head: [['Category', 'Status', 'Key Metric', 'Board Insight']],
    body: report.executiveSummaryRows.map(r => [
      r.category,
      r.statusLabel,
      r.headlineMetric,
      r.insightDetail,
    ]),
    styles: { fontSize: 8, cellPadding: 5 },
    headStyles: { fillColor: [15, 23, 42] },
    columnStyles: { 0: { cellWidth: 135 }, 1: { cellWidth: 90 }, 2: { cellWidth: 110 } },
  });

  const footerY = Math.min(570, ((doc as any).lastAutoTable?.finalY || 500) + 18);
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${report.dataSourceNote}  |  CONFIDENTIAL — BOARD USE ONLY  |  Generated by ${generatedByName}`,
    36,
    footerY,
    { maxWidth: 770 }
  );

  doc.save(`${report.reportId}_Executive_MIS.pdf`);
}
