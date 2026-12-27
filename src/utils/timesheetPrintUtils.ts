/**
 * A4 Monthly Timesheet Print / PDF generator (single employee & batch print).
 * - Designed to fit one full monthly timesheet (up to 31 days) on a single A4 sheet
 * - Supports A4 Portrait (default) and A4 Landscape
 * - Full employee details, KPI hours summary, daily table, optional pro-rata client summary
 * - Toggleable signature blocks: Employee Signature, Site Supervisor Signature, Client Approval (+ Stamp box)
 * - Company letterhead from Company Settings (blank unknown fields omitted)
 */
import type { CompanyProfile, Employee } from '../types';
import type { ClientSiteRecord, TimesheetRecord } from '../types/operationsTypes';
import { escapeHtml } from './qatarDateMoney';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';
import { filterTimesheetForClient } from './timesheetEngine';
import { printHtmlViaIframe } from './printIframe';
import {
  buildConsolidatedTimesheetGroups,
  buildIndividualTimesheetMatrix,
  LEGAL_TIMESHEET_NOTES,
  type ConsolidatedGroupData,
} from './timesheetMatrixBuilder';

export interface TimesheetPrintOptions {
  orientation?: 'portrait' | 'landscape';
  /** 'grid' = Task A1 horizontal date columns (1..31, Fridays shaded); 'vertical' = row-per-day table */
  layout?: 'vertical' | 'grid';
  filterClientId?: string;
  filterSiteId?: string;
  sites?: ClientSiteRecord[];
  showEmployeeSignature?: boolean;
  showSiteSupervisorSignature?: boolean;
  showClientApproval?: boolean;
  showStampBox?: boolean;
  showProRataSummary?: boolean;
  supervisorNameOverride?: string;
  clientApproverNameOverride?: string;
}

const DEFAULT_PRINT_OPTIONS: Required<
  Pick<
    TimesheetPrintOptions,
    | 'orientation'
    | 'showEmployeeSignature'
    | 'showSiteSupervisorSignature'
    | 'showClientApproval'
    | 'showStampBox'
    | 'showProRataSummary'
  >
> = {
  orientation: 'portrait',
  showEmployeeSignature: true,
  showSiteSupervisorSignature: true,
  showClientApproval: true,
  showStampBox: true,
  showProRataSummary: true,
};

function renderSingleTimesheetPage(
  sheet: TimesheetRecord,
  company: CompanyProfile | null | undefined,
  options: TimesheetPrintOptions = {},
  employee?: Employee | null
): string {
  const opts = { ...DEFAULT_PRINT_OPTIONS, ...options };
  if (opts.layout === 'grid') {
    return renderIndividualGridPage(sheet, company, opts, employee);
  }
  const filterClientId = opts.filterClientId || undefined;
  const isPortrait = opts.orientation === 'portrait';

  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const logoSrc = company?.logoUrl || '';
  const filtered = filterClientId
    ? filterTimesheetForClient(sheet.lines, filterClientId)
    : { lines: sheet.lines, totals: sheet.totals };

  const clientMeta = filterClientId
    ? sheet.clientSummaries.find(s => s.clientId === filterClientId)?.clientName || sheet.primaryClientName || '-'
    : sheet.primaryClientName ||
      (sheet.clientSummaries.length > 0
        ? Array.from(new Set(sheet.clientSummaries.map(s => s.clientName))).join(' / ')
        : '-');

  const siteMeta = filterClientId
    ? sheet.clientSummaries
        .filter(s => s.clientId === filterClientId)
        .map(s => s.siteName)
        .filter(Boolean)
        .join(' / ') || '-'
    : sheet.primarySiteName ||
      (sheet.clientSummaries.length > 0
        ? Array.from(new Set(sheet.clientSummaries.map(s => s.siteName).filter(Boolean))).join(' / ')
        : '-');

  const designationDisplay =
    sheet.billingDesignation || employee?.billingDesignation || sheet.designation || employee?.designation || '-';
  const nationalityDisplay = employee?.nationality || '';
  const departmentDisplay = employee?.department || '';
  const sponsorDisplay = employee?.sponsor || '';
  const payTypeDisplay = sheet.payType || employee?.payType || 'Hourly';

  const showNight = filtered.totals.nightOtHours > 0;
  const contactParts = [
    company?.crNumber ? `CR No.: ${escapeHtml(company.crNumber)}` : '',
    company?.address ? escapeHtml(company.address) : '',
    company?.phone ? `Tel: ${escapeHtml(company.phone)}` : '',
    company?.email ? escapeHtml(company.email) : '',
  ].filter(Boolean);

  const clientApproval = filterClientId ? sheet.clientApprovals?.[filterClientId] : undefined;
  const employeeSignerName = sheet.employeeSignedBy || sheet.employeeName;
  const employeeSignDate = sheet.employeeSignedAt ? sheet.employeeSignedAt.slice(0, 10) : '';
  const supervisorName =
    (opts.supervisorNameOverride || '').trim() || sheet.supervisorApprovedBy || '';
  const supervisorDate = sheet.supervisorApprovedAt ? sheet.supervisorApprovedAt.slice(0, 10) : '';
  const clientApproverName =
    (opts.clientApproverNameOverride || '').trim() ||
    clientApproval?.approvedBy ||
    sheet.contractorApprovedBy ||
    '';
  const clientApprovalDate = clientApproval?.approvedAt
    ? clientApproval.approvedAt.slice(0, 10)
    : sheet.contractorApprovedAt
    ? sheet.contractorApprovedAt.slice(0, 10)
    : '';
  const clientApprovalStatus =
    clientApproval?.status || (sheet.status === 'Contractor Approved' || sheet.status === 'Locked' ? 'Approved' : sheet.status);

  const rowsHtml = filtered.lines
    .map(ln => {
      const rowBg =
        ln.dayType === 'Public Holiday'
          ? 'background:#fef3c7;'
          : ln.dayType === 'Friday'
          ? 'background:#f1f5f9;'
          : ln.attendanceFlag === 'Absent'
          ? 'background:#fee2e2;'
          : ln.attendanceFlag === 'Leave'
          ? 'background:#e0f2fe;'
          : '';
      const timeInDisplay =
        ln.attendanceFlag !== 'Work' ? ln.attendanceFlag : ln.directEntry ? 'Direct' : ln.timeIn || '-';
      const timeOutDisplay =
        ln.attendanceFlag !== 'Work'
          ? '-'
          : ln.directEntry
          ? '-'
          : `${ln.timeOut || '-'}${ln.crossesMidnight ? ' (+1d)' : ''}`;
      const siteCell = isPortrait
        ? escapeHtml(ln.siteName || ln.clientName || '-')
        : escapeHtml(ln.clientName || '-');
      const remarksText = ln.remarks || (ln.exceedsDailyWarning ? '>10h Warning' : '');
      return `
        <tr style="${rowBg}">
          <td>${escapeHtml(ln.date)}</td>
          <td>${escapeHtml(ln.dayLabel)}</td>
          ${
            isPortrait
              ? `<td style="text-align:left;" class="ts-ellipsis">${siteCell}</td>`
              : `<td style="text-align:left;" class="ts-ellipsis">${escapeHtml(ln.clientName || '-')}</td>
                 <td style="text-align:left;" class="ts-ellipsis">${escapeHtml(ln.siteName || '-')}</td>`
          }
          <td>${escapeHtml(timeInDisplay)}</td>
          <td>${escapeHtml(timeOutDisplay)}</td>
          <td>${ln.breakHours.toFixed(2)}</td>
          <td style="font-weight:700;">${ln.totalHours.toFixed(2)}</td>
          <td>${ln.normalHours.toFixed(2)}</td>
          <td>${ln.normalOtHours.toFixed(2)}</td>
          ${showNight ? `<td>${ln.nightOtHours.toFixed(2)}</td>` : ''}
          <td>${ln.fridayOtHours.toFixed(2)}</td>
          <td>${ln.holidayOtHours.toFixed(2)}</td>
          <td style="text-align:left;" class="ts-ellipsis">${escapeHtml(remarksText)}</td>
        </tr>`;
    })
    .join('');

  const footerColSpan = isPortrait ? 6 : 7;

  // Build enabled signature cards dynamically
  const sigCards: string[] = [];
  if (opts.showEmployeeSignature) {
    sigCards.push(`
      <div class="ts-sig-box">
        <div class="ts-sig-title">Employee Signature</div>
        <div class="ts-sig-pad">
          ${
            sheet.employeeSignatureDataUrl
              ? `<img src="${escapeHtml(sheet.employeeSignatureDataUrl)}" alt="Employee Signature" class="ts-sig-img" />`
              : ''
          }
        </div>
        <div class="ts-sig-line"></div>
        <div class="ts-sig-row"><span>Name:</span><strong class="ts-sig-val">${escapeHtml(employeeSignerName)}</strong></div>
        <div class="ts-sig-row"><span>Date:</span><span>${escapeHtml(employeeSignDate || '________________')}</span></div>
      </div>`);
  }

  if (opts.showSiteSupervisorSignature) {
    sigCards.push(`
      <div class="ts-sig-box">
        <div class="ts-sig-title">Site Supervisor Signature</div>
        <div class="ts-sig-pad">
          ${
            sheet.supervisorSignatureDataUrl
              ? `<img src="${escapeHtml(sheet.supervisorSignatureDataUrl)}" alt="Site Supervisor Signature" class="ts-sig-img" />`
              : ''
          }
        </div>
        <div class="ts-sig-line"></div>
        <div class="ts-sig-row"><span>Name:</span><strong class="ts-sig-val">${escapeHtml(supervisorName || '________________')}</strong></div>
        <div class="ts-sig-row"><span>Date:</span><span>${escapeHtml(supervisorDate || '________________')}</span></div>
      </div>`);
  }

  if (opts.showClientApproval) {
    sigCards.push(`
      <div class="ts-sig-box ${opts.showStampBox ? 'ts-sig-stamp' : ''}">
        <div class="ts-sig-title">Client Approval</div>
        <div class="ts-sig-with-stamp">
          <div class="ts-sig-left">
            <div class="ts-sig-pad">
              ${
                sheet.contractorSignatureDataUrl
                  ? `<img src="${escapeHtml(sheet.contractorSignatureDataUrl)}" alt="Client Approval Signature" class="ts-sig-img" />`
                  : ''
              }
            </div>
            <div class="ts-sig-line"></div>
            <div class="ts-sig-row"><span>Name:</span><strong class="ts-sig-val">${escapeHtml(clientApproverName || '________________')}</strong></div>
            <div class="ts-sig-row"><span>Date:</span><span>${escapeHtml(clientApprovalDate || '________________')}</span></div>
            <div class="ts-sig-row"><span>Status:</span><span>${escapeHtml(clientApprovalStatus)}</span></div>
          </div>
          ${opts.showStampBox ? `<div class="ts-stamp-box">Client /<br/>Company Stamp</div>` : ''}
        </div>
      </div>`);
  }

  const sigGridTemplate =
    sigCards.length === 3
      ? opts.showStampBox
        ? '1fr 1fr 1.38fr'
        : '1fr 1fr 1fr'
      : sigCards.length === 2
      ? opts.showClientApproval && opts.showStampBox
        ? '1fr 1.35fr'
        : '1fr 1fr'
      : '1fr';

  return `
    <section class="ts-page">
      <header class="ts-letterhead">
        <div class="ts-brand">
          ${
            logoSrc
              ? `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(companyName)}" class="ts-logo" />`
              : `<div class="ts-logo-placeholder">ATC</div>`
          }
          <div>
            <div class="ts-company-name">${escapeHtml(companyName)}</div>
            ${company?.nameArabic ? `<div class="ts-company-ar">${escapeHtml(company.nameArabic)}</div>` : ''}
            ${contactParts.length > 0 ? `<div class="ts-company-meta">${contactParts.join(' &nbsp;|&nbsp; ')}</div>` : ''}
          </div>
        </div>
        <div class="ts-title-box">
          <div class="ts-doc-title">Monthly Timesheet</div>
          <div class="ts-doc-period">${escapeHtml(sheet.periodLabel)}</div>
          <div class="ts-doc-status">Status: <strong>${escapeHtml(sheet.status)}</strong>${filterClientId ? ' &bull; Client Copy' : ''}</div>
        </div>
      </header>

      <div class="ts-meta-grid">
        <div><span>Employee Name</span><strong>${escapeHtml(sheet.employeeName)}</strong></div>
        <div><span>Employee ID</span><strong>${escapeHtml(sheet.empNo)}</strong></div>
        <div><span>QID Number</span><strong>${escapeHtml(sheet.qid || '-')}</strong></div>
        <div><span>Designation / Trade</span><strong>${escapeHtml(designationDisplay)}</strong></div>
        <div><span>Client / Contractor</span><strong>${escapeHtml(clientMeta)}</strong></div>
        <div><span>Project / Site</span><strong>${escapeHtml(siteMeta)}</strong></div>
        <div><span>Performance Period</span><strong>${escapeHtml(sheet.periodLabel)}</strong></div>
        <div><span>Pay Type</span><strong>${escapeHtml(payTypeDisplay)}</strong></div>
        ${nationalityDisplay ? `<div><span>Nationality</span><strong>${escapeHtml(nationalityDisplay)}</strong></div>` : ''}
        ${departmentDisplay ? `<div><span>Department</span><strong>${escapeHtml(departmentDisplay)}</strong></div>` : ''}
        ${sponsorDisplay ? `<div class="ts-meta-wide"><span>Sponsor</span><strong>${escapeHtml(sponsorDisplay)}</strong></div>` : ''}
      </div>

      <div class="ts-kpi-strip">
        <div><span>Worked</span><strong>${filtered.totals.workedDays}d</strong></div>
        <div><span>Absent</span><strong>${filtered.totals.absentDays}d</strong></div>
        <div><span>Leave</span><strong>${filtered.totals.leaveDays}d</strong></div>
        <div><span>Normal Hrs</span><strong>${filtered.totals.normalHours.toFixed(2)}</strong></div>
        <div><span>Normal OT</span><strong>${filtered.totals.normalOtHours.toFixed(2)}</strong></div>
        ${showNight ? `<div><span>Night OT</span><strong>${filtered.totals.nightOtHours.toFixed(2)}</strong></div>` : ''}
        <div><span>Friday OT</span><strong>${filtered.totals.fridayOtHours.toFixed(2)}</strong></div>
        <div><span>Holiday OT</span><strong>${filtered.totals.holidayOtHours.toFixed(2)}</strong></div>
        <div class="ts-kpi-total"><span>Total Hours</span><strong>${filtered.totals.totalHours.toFixed(2)}</strong></div>
      </div>

      <table class="ts-table">
        <thead>
          <tr>
            <th style="width:${isPortrait ? '56px' : '72px'};">Date</th>
            <th style="width:${isPortrait ? '28px' : '34px'};">Day</th>
            ${
              isPortrait
                ? `<th style="text-align:left;width:96px;">Site / Client</th>`
                : `<th style="text-align:left;">Contractor / Client</th>
                   <th style="text-align:left;">Site / Project</th>`
            }
            <th style="width:${isPortrait ? '36px' : '44px'};">In</th>
            <th style="width:${isPortrait ? '40px' : '54px'};">Out</th>
            <th style="width:${isPortrait ? '30px' : '40px'};">Brk</th>
            <th style="width:${isPortrait ? '38px' : '48px'};">Total</th>
            <th style="width:${isPortrait ? '38px' : '52px'};">Normal</th>
            <th style="width:${isPortrait ? '40px' : '52px'};">Norm OT</th>
            ${showNight ? `<th style="width:${isPortrait ? '36px' : '48px'};">Night OT</th>` : ''}
            <th style="width:${isPortrait ? '38px' : '52px'};">Fri OT</th>
            <th style="width:${isPortrait ? '38px' : '52px'};">Hol OT</th>
            <th style="text-align:left;">Remarks</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr class="ts-total-row">
            <td colspan="${footerColSpan}" style="text-align:right;">PERIOD TOTALS (Worked: ${filtered.totals.workedDays}d | Absent: ${filtered.totals.absentDays}d | Leave: ${filtered.totals.leaveDays}d)</td>
            <td>${filtered.totals.totalHours.toFixed(2)}</td>
            <td>${filtered.totals.normalHours.toFixed(2)}</td>
            <td>${filtered.totals.normalOtHours.toFixed(2)}</td>
            ${showNight ? `<td>${filtered.totals.nightOtHours.toFixed(2)}</td>` : ''}
            <td>${filtered.totals.fridayOtHours.toFixed(2)}</td>
            <td>${filtered.totals.holidayOtHours.toFixed(2)}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>

      ${
        opts.showProRataSummary && !filterClientId && sheet.clientSummaries.length > 1
          ? `<div class="ts-sub-block">
              <div class="ts-sub-title">Pro-Rata Client / Project Summary</div>
              <table class="ts-table">
                <thead>
                  <tr>
                    <th style="text-align:left;">Client / Contractor</th>
                    <th style="text-align:left;">Project / Site</th>
                    <th style="width:44px;">Share %</th>
                    <th style="width:44px;">Total</th>
                    <th style="width:44px;">Normal</th>
                    <th style="width:44px;">Norm OT</th>
                    ${showNight ? '<th style="width:44px;">Night OT</th>' : ''}
                    <th style="width:44px;">Fri OT</th>
                    <th style="width:44px;">Hol OT</th>
                  </tr>
                </thead>
                <tbody>
                  ${sheet.clientSummaries
                    .map(s => {
                      const pct = sheet.totals.totalHours > 0 ? (s.totalHours / sheet.totals.totalHours) * 100 : 0;
                      return `<tr>
                        <td style="text-align:left;font-weight:600;">${escapeHtml(s.clientName)}</td>
                        <td style="text-align:left;">${escapeHtml(s.siteName)}</td>
                        <td>${pct.toFixed(1)}%</td>
                        <td style="font-weight:700;">${s.totalHours.toFixed(2)}</td>
                        <td>${s.normalHours.toFixed(2)}</td>
                        <td>${s.normalOtHours.toFixed(2)}</td>
                        ${showNight ? `<td>${s.nightOtHours.toFixed(2)}</td>` : ''}
                        <td>${s.fridayOtHours.toFixed(2)}</td>
                        <td>${s.holidayOtHours.toFixed(2)}</td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>`
          : ''
      }

      ${
        sigCards.length > 0
          ? `<div class="ts-signatures" style="grid-template-columns:${sigGridTemplate};">${sigCards.join('')}</div>`
          : ''
      }

      <footer class="ts-doc-footer">
        <span>Generated for monthly verification &amp; billing &bull; Ref: ${escapeHtml(sheet.id)}</span>
        <span>${escapeHtml(companyName)} &bull; All hours in decimals (e.g. 8.00 = 8h 00m)</span>
      </footer>
    </section>`;
}

/**
 * Task A1: Individual Monthly Time Sheet (A4 Landscape, 1..31 horizontal date grid, Fridays shaded,
 * 5-point legal Note block, Employee Signature, Remarks, Supervisor Signature, Client Approval + Stamp).
 */
function renderIndividualGridPage(
  sheet: TimesheetRecord,
  company: CompanyProfile | null | undefined,
  opts: TimesheetPrintOptions,
  employee?: Employee | null
): string {
  const matrix = buildIndividualTimesheetMatrix(sheet, {
    filterClientId: opts.filterClientId,
    employee,
    sites: opts.sites,
  });
  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const logoSrc = company?.logoUrl || '';
  const clientApproval = opts.filterClientId ? sheet.clientApprovals?.[opts.filterClientId] : undefined;
  const supName = (opts.supervisorNameOverride || '').trim() || sheet.supervisorApprovedBy || '';
  const supDate = sheet.supervisorApprovedAt ? sheet.supervisorApprovedAt.slice(0, 10) : '';
  const cliName =
    (opts.clientApproverNameOverride || '').trim() ||
    clientApproval?.signatoryName ||
    clientApproval?.approvedBy ||
    sheet.contractorApprovedBy ||
    '';
  const cliDate =
    clientApproval?.approvalDate ||
    (clientApproval?.approvedAt ? clientApproval.approvedAt.slice(0, 10) : '') ||
    (sheet.contractorApprovedAt ? sheet.contractorApprovedAt.slice(0, 10) : '');

  const dateHeaders = matrix.dateColumns
    .map(
      c =>
        `<th class="${c.isFriday ? 'fri-th' : ''}"><div>${c.dayNum}</div><div class="day-lbl">${escapeHtml(
          c.dayShort
        )}</div></th>`
    )
    .join('');

  const bodyRows = matrix.rows
    .map(r => {
      const isTotal = r.key === 'total';
      const cells = r.cells
        .map((v, idx) => {
          const isFri = matrix.dateColumns[idx]?.isFriday;
          const cls = `${isFri ? 'fri-td' : ''} ${v === 'A' ? 'abs-cell' : ''}`;
          return `<td class="${cls}">${escapeHtml(v)}</td>`;
        })
        .join('');
      return `<tr class="${isTotal ? 'grid-total-row' : ''}">
        <td class="type-col">${escapeHtml(r.label)}</td>
        ${cells}
        <td class="tot-col">${escapeHtml(r.totalValue)}</td>
      </tr>`;
    })
    .join('');

  const remarksList = sheet.lines
    .map(l => l.remarks)
    .filter((r): r is string => Boolean(r && !r.startsWith('Shift:')))
    .slice(0, 4)
    .join('; ');

  const notesHtml = LEGAL_TIMESHEET_NOTES.map(
    (txt, i) => `<tr><td class="note-num">${i + 1}</td><td class="note-txt">${escapeHtml(txt)}</td></tr>`
  ).join('');

  return `
    <section class="ts-page grid-frame">
      <div class="grid-banner">
        <div class="grid-logo-wrap">
          ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(companyName)}" class="ts-logo" />` : ''}
        </div>
        <div class="grid-title-wrap">
          <div class="grid-comp">${escapeHtml(companyName.toUpperCase())}</div>
          <div class="grid-doc-title">Employee Monthly Time Sheet</div>
        </div>
        <div class="grid-logo-wrap"></div>
      </div>

      <table class="meta-tbl">
        <tr>
          <td><span>Client</span><strong>${escapeHtml(matrix.clientName)}</strong></td>
          <td><span>Project</span><strong>${escapeHtml(matrix.projectName)}</strong></td>
          <td><span>Location</span><strong>${escapeHtml(matrix.location)}</strong></td>
          <td><span>Period</span><strong>${escapeHtml(matrix.periodDisplay)}</strong></td>
        </tr>
      </table>
      <table class="meta-tbl meta-5">
        <tr>
          <td><span>Employee No</span><strong>${escapeHtml(sheet.empNo)}</strong></td>
          <td colspan="2"><span>Name of Employee</span><strong>${escapeHtml(sheet.employeeName)}</strong></td>
          <td><span>QID</span><strong>${escapeHtml(sheet.qid || '-')}</strong></td>
          <td><span>Department</span><strong>${escapeHtml(matrix.department)}</strong></td>
          <td><span>Designation</span><strong>${escapeHtml(matrix.designation)}</strong></td>
        </tr>
      </table>

      <table class="grid-tbl">
        <thead>
          <tr>
            <th class="type-th">Type Hours</th>
            ${dateHeaders}
            <th class="tot-th">Total</th>
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
      </table>

      <div class="grid-summary">
        <div><span>Regular Hours</span><strong>${matrix.regularTotal.toFixed(2)} hrs</strong></div>
        <div><span>Total OT</span><strong>${matrix.totalOt.toFixed(2)} hrs</strong></div>
        <div class="sum-dark"><span>Total</span><strong>${matrix.grandTotal.toFixed(2)} hrs</strong></div>
      </div>

      <div class="grid-sigs">
        ${
          opts.showEmployeeSignature !== false
            ? `<div class="ts-sig-box">
                <div class="ts-sig-title">Employee Signature</div>
                <div class="ts-sig-pad">${
                  sheet.employeeSignatureDataUrl
                    ? `<img src="${escapeHtml(sheet.employeeSignatureDataUrl)}" alt="Employee Signature" class="ts-sig-img" />`
                    : ''
                }</div>
                <div class="ts-sig-line"></div>
                <div class="ts-sig-row"><span>Name:</span><strong class="ts-sig-val">${escapeHtml(sheet.employeeSignedBy || sheet.employeeName)}</strong></div>
                <div class="ts-sig-row"><span>Date:</span><span>${escapeHtml(sheet.employeeSignedAt ? sheet.employeeSignedAt.slice(0, 10) : '____________')}</span></div>
              </div>`
            : ''
        }
        <div class="ts-sig-box">
          <div class="ts-sig-title">Remarks</div>
          <div class="grid-rem-txt">Absent: ${matrix.absentDays}d &bull; Sick Leave: ${matrix.sickLeaveDays}d &bull; LWOP: ${matrix.lwopDays}d &bull; Holiday: ${matrix.holidayDays}d${
            remarksList ? `<br/>${escapeHtml(remarksList)}` : ''
          }</div>
        </div>
        ${
          opts.showSiteSupervisorSignature !== false
            ? `<div class="ts-sig-box">
                <div class="ts-sig-title">Supervisor Signature</div>
                <div class="ts-sig-pad">${
                  sheet.supervisorSignatureDataUrl
                    ? `<img src="${escapeHtml(sheet.supervisorSignatureDataUrl)}" alt="Supervisor Signature" class="ts-sig-img" />`
                    : ''
                }</div>
                <div class="ts-sig-line"></div>
                <div class="ts-sig-row"><span>Name:</span><strong class="ts-sig-val">${escapeHtml(supName || '________________')}</strong></div>
                <div class="ts-sig-row"><span>Date:</span><span>${escapeHtml(supDate || '____________')}</span></div>
              </div>`
            : ''
        }
        ${
          opts.showClientApproval !== false
            ? `<div class="ts-sig-box">
                <div class="ts-sig-title">Client Approval</div>
                <div class="ts-sig-with-stamp">
                  <div class="ts-sig-left">
                    <div class="ts-sig-pad">${
                      sheet.contractorSignatureDataUrl
                        ? `<img src="${escapeHtml(sheet.contractorSignatureDataUrl)}" alt="Client Approval" class="ts-sig-img" />`
                        : ''
                    }</div>
                    <div class="ts-sig-line"></div>
                    <div class="ts-sig-row"><span>Name:</span><strong class="ts-sig-val">${escapeHtml(cliName || '________________')}</strong></div>
                    <div class="ts-sig-row"><span>Date:</span><span>${escapeHtml(cliDate || '____________')}</span></div>
                  </div>
                  ${opts.showStampBox !== false ? `<div class="ts-stamp-box">Client /<br/>Stamp</div>` : ''}
                </div>
              </div>`
            : ''
        }
      </div>

      <table class="note-tbl">
        <thead><tr><th colspan="2">Note:</th></tr></thead>
        <tbody>${notesHtml}</tbody>
      </table>
    </section>`;
}

/**
 * Task A2: Consolidated Monthly Time Sheet HTML (A4 Landscape, repeating headers on every page,
 * never splits an employee's NH/OT/H.OT/FOT/(N.OT) block across pages).
 */
function renderConsolidatedGroupSection(
  group: ConsolidatedGroupData,
  company: CompanyProfile | null | undefined
): string {
  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const logoSrc = company?.logoUrl || '';
  const nDays = group.dateColumns.length;

  const dateHeaders = group.dateColumns
    .map(
      c =>
        `<th class="${c.isFriday ? 'fri-th' : ''}"><div>${c.dayNum}</div><div class="day-lbl">${escapeHtml(
          c.dayShort
        )}</div></th>`
    )
    .join('');

  const empBodies = group.employees
    .map(emp => {
      const span = emp.rows.length;
      const rowsHtml = emp.rows
        .map((r, rIdx) => {
          const cells = r.cells
            .map((v, cIdx) => {
              const isFri = group.dateColumns[cIdx]?.isFriday;
              const cls = `${isFri ? 'fri-td' : ''} ${v === 'A' ? 'abs-cell' : v === 'H-DAY' ? 'hday-cell' : ''}`;
              return `<td class="${cls}">${escapeHtml(v)}</td>`;
            })
            .join('');
          return `<tr>
            ${
              rIdx === 0
                ? `<td rowspan="${span}" class="con-name">${escapeHtml(emp.employeeName)}</td>
                   <td rowspan="${span}" class="con-desig">${escapeHtml(emp.designation)}</td>`
                : ''
            }
            <td class="con-type">${escapeHtml(r.code)}</td>
            ${cells}
            <td class="tot-col">${r.total > 0 ? (Number.isInteger(r.total) ? r.total : r.total.toFixed(2)) : '0'}</td>
          </tr>`;
        })
        .join('');
      return `<tbody class="emp-group">${rowsHtml}</tbody>`;
    })
    .join('');

  const gtCodes: Array<'NH' | 'OT' | 'H.OT' | 'FOT' | 'N.OT'> = group.hasNightOt
    ? ['NH', 'OT', 'H.OT', 'FOT', 'N.OT']
    : ['NH', 'OT', 'H.OT', 'FOT'];
  const gtRows = gtCodes
    .map(
      (code, idx) => `<tr>
        ${
          idx === 0
            ? `<td colspan="${2 + nDays}" rowspan="${gtCodes.length}" class="con-total-lbl">TOTAL</td>`
            : ''
        }
        <td class="con-type">${code}</td>
        <td class="tot-col">${group.grandTotals[code].toFixed(2)}</td>
      </tr>`
    )
    .join('');

  return `
    <section class="ts-page con-section">
      <div class="grid-banner">
        <div class="grid-logo-wrap"></div>
        <div class="grid-title-wrap">
          <div class="grid-comp">${escapeHtml(companyName.toUpperCase())}</div>
          <div class="grid-doc-title">Employee Monthly Time Sheet — Consolidated</div>
        </div>
        <div class="grid-logo-wrap">
          ${logoSrc ? `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(companyName)}" class="ts-logo" />` : ''}
        </div>
      </div>

      <table class="meta-tbl">
        <tr>
          <td><span>Project</span><strong>${escapeHtml(group.projectName)}</strong></td>
          <td><span>Job</span><strong>${escapeHtml(group.job || '-')}</strong></td>
          <td><span>Contract / PO Reference</span><strong>${escapeHtml(group.contractPoRef || '-')}</strong></td>
          <td><span>Month</span><strong>${escapeHtml(group.monthLabel)}</strong></td>
        </tr>
      </table>

      <table class="grid-tbl con-tbl">
        <thead>
          <tr>
            <th class="con-name-th">Name of Employee</th>
            <th class="con-desig-th">Designation</th>
            <th class="con-type-th">Hours</th>
            ${dateHeaders}
            <th class="tot-th">Total</th>
          </tr>
        </thead>
        ${empBodies}
        <tbody class="con-totals-body">${gtRows}</tbody>
      </table>

      <div class="con-bottom">
        <div class="con-rem">
          <strong>REMARKS:</strong>
        </div>
        <div class="con-sup">
          <strong>Supervisor Signature</strong>
          <div class="ts-sig-line" style="margin-top:18px;"></div>
        </div>
      </div>

      <div class="con-dual-sigs">
        <div class="con-dual-box">
          <div class="con-dual-title">${escapeHtml(companyName.toUpperCase())}</div>
          <div>Name / Designation: ____________________________</div>
          <div>Date: ________________________</div>
          <div>Signature &amp; Stamp: ____________________________</div>
        </div>
        <div class="con-dual-box">
          <div class="con-dual-title">${escapeHtml((group.clientName || 'CLIENT').toUpperCase())}</div>
          <div>Name / Designation: ____________________________</div>
          <div>Date: ________________________</div>
          <div>Signature &amp; Stamp: ____________________________</div>
        </div>
      </div>
    </section>`;
}

function buildPrintableDocument(
  pagesHtml: string,
  title: string,
  orientation: 'portrait' | 'landscape' = 'portrait'
): string {
  const isPortrait = orientation === 'portrait';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 ${orientation}; margin: ${isPortrait ? '6mm 6mm' : '6mm 6mm'}; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; font-size: ${isPortrait ? '8px' : '8.2px'}; background: #fff; }
    .ts-page { page-break-after: always; display: flex; flex-direction: column; gap: ${isPortrait ? '4px' : '4px'}; }
    .ts-page:last-child { page-break-after: auto; }
    .ts-letterhead { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: ${isPortrait ? '4px' : '5px'}; }
    .ts-brand { display: flex; align-items: center; gap: 8px; }
    .ts-logo { max-height: ${isPortrait ? '36px' : '38px'}; max-width: ${isPortrait ? '90px' : '96px'}; object-fit: contain; }
    .ts-logo-placeholder { width: ${isPortrait ? '36px' : '42px'}; height: ${isPortrait ? '36px' : '42px'}; border: 1.5px solid #0f172a; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 11px; letter-spacing: 0.08em; }
    .ts-company-name { font-size: ${isPortrait ? '13px' : '15px'}; font-weight: 800; color: #0f172a; line-height: 1.15; }
    .ts-company-ar { font-size: ${isPortrait ? '10px' : '12px'}; color: #334155; font-weight: 600; }
    .ts-company-meta { font-size: ${isPortrait ? '7.2px' : '8px'}; color: #475569; margin-top: 1px; }
    .ts-title-box { text-align: right; }
    .ts-doc-title { font-size: ${isPortrait ? '13px' : '15px'}; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #0f172a; }
    .ts-doc-period { font-size: ${isPortrait ? '9px' : '10px'}; font-weight: 700; color: #1e293b; }
    .ts-doc-status { font-size: ${isPortrait ? '7.5px' : '8.2px'}; color: #475569; margin-top: 1px; }
    .ts-meta-grid { display: grid; grid-template-columns: ${isPortrait ? 'repeat(4, 1fr)' : 'repeat(6, 1fr)'}; gap: ${isPortrait ? '3px 8px' : '4px 8px'}; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; padding: ${isPortrait ? '4px 7px' : '5px 8px'}; }
    .ts-meta-grid span { display: block; font-size: ${isPortrait ? '6.6px' : '7px'}; text-transform: uppercase; color: #64748b; font-weight: 700; letter-spacing: 0.03em; }
    .ts-meta-grid strong { display: block; font-size: ${isPortrait ? '8px' : '9px'}; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ts-meta-wide { grid-column: span 2; }
    .ts-kpi-strip { display: flex; flex-wrap: nowrap; gap: 4px; }
    .ts-kpi-strip > div { flex: 1; border: 1px solid #cbd5e1; border-radius: 3px; background: #fff; padding: ${isPortrait ? '2.5px 4px' : '3px 6px'}; text-align: center; }
    .ts-kpi-strip span { display: block; font-size: ${isPortrait ? '6.4px' : '6.8px'}; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .ts-kpi-strip strong { font-size: ${isPortrait ? '8.5px' : '9.5px'}; color: #0f172a; font-family: ui-monospace, SFMono-Regular, monospace; }
    .ts-kpi-total { background: #0f172a !important; border-color: #0f172a !important; }
    .ts-kpi-total span { color: #cbd5e1 !important; }
    .ts-kpi-total strong { color: #fbbf24 !important; }
    .ts-table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${isPortrait ? '6.9px' : '7.7px'}; }
    .ts-table th, .ts-table td { border: 1px solid #94a3b8; padding: ${isPortrait ? '1.8px 2.5px' : '2.1px 3.5px'}; text-align: center; line-height: 1.22; }
    .ts-table thead th { background: #0f172a; color: #fff; font-weight: 700; font-size: ${isPortrait ? '6.4px' : '7.2px'}; text-transform: uppercase; }
    .ts-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ts-total-row td { background: #e2e8f0; font-weight: 800; font-size: ${isPortrait ? '7.2px' : '8px'}; border-top: 2px solid #0f172a; }
    .ts-sub-block { margin-top: 2px; }
    .ts-sub-title { font-size: 7px; font-weight: 800; text-transform: uppercase; margin-bottom: 1.5px; color: #0f172a; }
    .ts-signatures { display: grid; gap: ${isPortrait ? '7px' : '10px'}; margin-top: ${isPortrait ? '5px' : '6px'}; page-break-inside: avoid; }
    .ts-sig-box { border: 1px solid #64748b; border-radius: 4px; padding: ${isPortrait ? '5px 7px' : '5px 6px'}; background: #fff; }
    .ts-sig-title { font-size: ${isPortrait ? '7.2px' : '7.2px'}; font-weight: 800; text-transform: uppercase; color: #0f172a; letter-spacing: 0.04em; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px; }
    .ts-sig-pad { height: ${isPortrait ? '30px' : '26px'}; display: flex; align-items: flex-end; justify-content: flex-start; padding-bottom: 2px; }
    .ts-sig-img { max-height: 24px; max-width: 120px; object-fit: contain; }
    .ts-sig-line { border-top: 1px solid #334155; margin-bottom: 3px; }
    .ts-sig-row { display: flex; justify-content: space-between; gap: 4px; font-size: ${isPortrait ? '6.9px' : '6.8px'}; color: #334155; margin-top: 1.5px; }
    .ts-sig-val { color: #0f172a; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ts-sig-with-stamp { display: flex; gap: 6px; align-items: flex-end; }
    .ts-sig-left { flex: 1; min-width: 0; }
    .ts-stamp-box { width: ${isPortrait ? '66px' : '64px'}; height: ${isPortrait ? '54px' : '52px'}; border: 1px dashed #64748b; border-radius: 4px; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 6px; color: #64748b; font-weight: 600; flex-shrink: 0; padding: 2px; }
    .ts-doc-footer { display: flex; justify-content: space-between; font-size: 6.5px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 2px; margin-top: 1px; }

    /* Task A1 & A2 Horizontal Grid Styles */
    .grid-frame { border: 1.5px solid #0f172a; padding: 4px; gap: 3px; }
    .grid-banner { display: grid; grid-template-columns: 78px 1fr 78px; align-items: center; background: #f8fafc; border: 1px solid #0f172a; padding: 4px 8px; }
    .grid-logo-wrap { display: flex; align-items: center; justify-content: center; min-height: 32px; }
    .grid-title-wrap { text-align: center; }
    .grid-comp { font-size: 13px; font-weight: 800; color: #0f172a; }
    .grid-doc-title { font-size: 11px; font-weight: 700; color: #1e293b; }
    .meta-tbl { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .meta-tbl td { border: 1px solid #64748b; padding: 2.5px 5px; background: #f8fafc; }
    .meta-tbl span { display: block; font-size: 5.8px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .meta-tbl strong { display: block; font-size: 7.6px; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .grid-tbl { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 6.3px; }
    .grid-tbl thead { display: table-header-group; }
    .grid-tbl th, .grid-tbl td { border: 1px solid #64748b; padding: 2.2px 1.2px; text-align: center; }
    .grid-tbl thead th { background: #0f172a; color: #fff; font-weight: 700; font-size: 6px; }
    .grid-tbl .day-lbl { font-size: 4.9px; font-weight: 600; margin-top: 1px; }
    .grid-tbl .fri-th { background: #94a3b8 !important; color: #0f172a !important; }
    .grid-tbl .fri-td { background: #cbd5e1 !important; }
    .grid-tbl .type-th { width: 92px; }
    .grid-tbl .type-col { text-align: left !important; padding-left: 4px !important; font-weight: 600; background: #f8fafc; }
    .grid-tbl .tot-th { width: 46px; }
    .grid-tbl .tot-col { font-weight: 800; background: #f1f5f9; }
    .grid-total-row td { background: #e2e8f0; font-weight: 800; border-top: 1.5px solid #0f172a; }
    .grid-total-row .tot-col { background: #0f172a !important; color: #fff !important; }
    .abs-cell { color: #b91c1c !important; font-weight: 800; }
    .hday-cell { color: #92400e !important; font-size: 4.5px !important; font-weight: 700; }
    .grid-summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
    .grid-summary > div { border: 1px solid #64748b; background: #f8fafc; padding: 3px 8px; display: flex; justify-content: space-between; align-items: center; }
    .grid-summary span { font-size: 6.8px; text-transform: uppercase; font-weight: 700; color: #475569; }
    .grid-summary strong { font-size: 9.5px; font-family: ui-monospace, SFMono-Regular, monospace; }
    .grid-summary .sum-dark { background: #0f172a !important; color: #fbbf24 !important; border-color: #0f172a !important; }
    .grid-summary .sum-dark span { color: #cbd5e1 !important; }
    .grid-sigs { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 5px; page-break-inside: avoid; }
    .grid-rem-txt { font-size: 6.4px; color: #334155; padding-top: 4px; line-height: 1.35; }
    .note-tbl { width: 100%; border-collapse: collapse; font-size: 6px; page-break-inside: avoid; }
    .note-tbl th { background: #f1f5f9; border: 1px solid #64748b; text-align: left; padding: 2px 5px; font-size: 6.5px; }
    .note-tbl td { border: 1px solid #94a3b8; padding: 1.5px 4px; }
    .note-num { width: 18px; text-align: center; font-weight: 800; }
    .con-tbl .con-name-th { width: 118px; }
    .con-tbl .con-desig-th { width: 72px; }
    .con-tbl .con-type-th { width: 28px; }
    .con-tbl .con-name { text-align: left !important; padding-left: 4px !important; font-weight: 700; font-size: 6.4px; }
    .con-tbl .con-desig { text-align: left !important; padding-left: 3px !important; font-size: 6px; color: #334155; }
    .con-tbl .con-type { font-weight: 700; background: #f8fafc; font-size: 5.7px; }
    .con-tbl tbody.emp-group { break-inside: avoid; page-break-inside: avoid; }
    .con-totals-body { break-inside: avoid; page-break-inside: avoid; }
    .con-total-lbl { text-align: right !important; padding-right: 12px !important; font-weight: 800; font-size: 9px; background: #e2e8f0; }
    .con-bottom { display: grid; grid-template-columns: 2fr 1fr; gap: 6px; margin-top: 4px; break-inside: avoid; page-break-inside: avoid; }
    .con-rem, .con-sup { border: 1px solid #64748b; padding: 4px 6px; min-height: 36px; font-size: 6.8px; }
    .con-dual-sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px; break-inside: avoid; page-break-inside: avoid; }
    .con-dual-box { border: 1px solid #64748b; padding: 6px 8px; font-size: 6.8px; line-height: 1.7; }
    .con-dual-title { font-weight: 800; font-size: 7.6px; margin-bottom: 2px; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px; }
    @media print {
      body { margin: 0; }
    }
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;
}

export function buildSingleTimesheetPrintHtml(
  sheet: TimesheetRecord,
  company: CompanyProfile | null | undefined,
  options: TimesheetPrintOptions | string = {},
  employee?: Employee | null
): string {
  const opts: TimesheetPrintOptions =
    typeof options === 'string' ? { filterClientId: options || undefined } : options;
  const orientation = opts.layout === 'grid' ? 'landscape' : opts.orientation || 'portrait';
  return buildPrintableDocument(
    renderSingleTimesheetPage(sheet, company, opts, employee),
    `Monthly Timesheet - ${sheet.empNo} - ${sheet.periodLabel}`,
    orientation
  );
}

export function buildBatchTimesheetsPrintHtml(
  sheets: TimesheetRecord[],
  company: CompanyProfile | null | undefined,
  options: TimesheetPrintOptions | string = {},
  employeesById?: Map<string, Employee>
): string {
  const opts: TimesheetPrintOptions =
    typeof options === 'string' ? { filterClientId: options || undefined } : options;
  const orientation = opts.layout === 'grid' ? 'landscape' : opts.orientation || 'portrait';
  const pages = sheets
    .map(s => renderSingleTimesheetPage(s, company, opts, employeesById?.get(s.employeeId)))
    .join('\n');
  return buildPrintableDocument(
    pages,
    `Monthly Timesheets Batch (${sheets.length})`,
    orientation
  );
}

export function buildConsolidatedTimesheetPrintHtml(
  sheets: TimesheetRecord[],
  company: CompanyProfile | null | undefined,
  options: TimesheetPrintOptions = {},
  employeesById?: Map<string, Employee>
): string {
  const groups = buildConsolidatedTimesheetGroups({
    sheets,
    sites: options.sites,
    employeesById,
    filterClientId: options.filterClientId,
    filterSiteId: options.filterSiteId,
  });
  const pages = groups.map(g => renderConsolidatedGroupSection(g, company)).join('\n');
  return buildPrintableDocument(
    pages,
    `Consolidated Monthly Timesheet (${groups.length})`,
    'landscape'
  );
}

export function printSingleTimesheetA4(
  sheet: TimesheetRecord,
  company: CompanyProfile | null | undefined,
  options: TimesheetPrintOptions | string = {},
  employee?: Employee | null
): boolean {
  const html = buildSingleTimesheetPrintHtml(sheet, company, options, employee);
  return printHtmlViaIframe(html, 'atc-timesheet-print');
}

export function printBatchTimesheetsA4(
  sheets: TimesheetRecord[],
  company: CompanyProfile | null | undefined,
  options: TimesheetPrintOptions | string = {},
  employeesById?: Map<string, Employee>
): boolean {
  if (sheets.length === 0) return false;
  const html = buildBatchTimesheetsPrintHtml(sheets, company, options, employeesById);
  return printHtmlViaIframe(html, 'atc-timesheet-batch-print');
}

export function printConsolidatedTimesheetsA4(
  sheets: TimesheetRecord[],
  company: CompanyProfile | null | undefined,
  options: TimesheetPrintOptions = {},
  employeesById?: Map<string, Employee>
): boolean {
  if (sheets.length === 0) return false;
  const html = buildConsolidatedTimesheetPrintHtml(sheets, company, options, employeesById);
  return printHtmlViaIframe(html, 'atc-timesheet-consolidated-print');
}
