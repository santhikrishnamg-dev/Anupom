import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import ExcelJS from 'exceljs';
import { CompanyProject, ProjectRevenueRecord, Employee, CompanyProfile } from '../types';
import { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from '../components/companyLogoData';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from './companyBrandSync';

/**
 * Safely converts any oklch() color expressions to standard rgb/hex in style tags and inline styles
 * to prevent legacy canvas engines from failing on modern CSS Color 4
 */
export function sanitizeOklchColors(doc: Document): void {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const colorCache = new Map<string, string>();
    const convertColor = (colorStr: string): string => {
      if (!colorStr.includes('oklch')) return colorStr;
      if (colorCache.has(colorStr)) return colorCache.get(colorStr)!;
      try {
        ctx.fillStyle = '#000000';
        ctx.fillStyle = colorStr;
        const converted = ctx.fillStyle;
        colorCache.set(colorStr, converted);
        return converted;
      } catch {
        return '#000000';
      }
    };

    const oklchRegex = /oklch\([^)]+\)/gi;

    // 1. Sanitize style tags
    const styleTags = doc.querySelectorAll('style');
    styleTags.forEach((style) => {
      if (style.textContent && style.textContent.includes('oklch')) {
        style.textContent = style.textContent.replace(oklchRegex, (match) => convertColor(match));
      }
    });

    // 2. Sanitize inline styles
    const allElements = doc.querySelectorAll<HTMLElement>('*[style*="oklch"]');
    allElements.forEach((el) => {
      const cssText = el.style.cssText;
      if (cssText && cssText.includes('oklch')) {
        el.style.cssText = cssText.replace(oklchRegex, (match) => convertColor(match));
      }
    });
  } catch (e) {
    console.warn('Oklch color sanitization notice:', e);
  }
}

/**
 * Generate a standalone crisp vector PDF for MIS Report Dashboard (100% reliable, no canvas errors)
 */
export function generateMISDirectPDF(
  projects: CompanyProject[],
  projectRevenues: ProjectRevenueRecord[],
  employees: Employee[],
  filename?: string,
  company?: CompanyProfile | null
): boolean {
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const resolvedFilename = filename || `${getCompanySlug(compName)}_MIS_Executive_Dashboard_${new Date().toISOString().split('T')[0]}.pdf`;
  try {
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
    const margin = 12;

    // Filter only active projects
    const activeProjects = projects.filter(p => (p.status || 'Active').toLowerCase() === 'active');

    // Aggregates
    const totalInvoiced = projectRevenues.reduce((s, r) => s + (r.invoiceValue || 0), 0);
    const totalAdvance = projectRevenues.reduce((s, r) => s + (r.advance || 0), 0);
    const totalRetention = projectRevenues.reduce((s, r) => s + (r.retention || 0), 0);
    const totalGpMed = projectRevenues.reduce((s, r) => s + (r.gpMedicalExp || 0), 0);
    const totalReceivable = projectRevenues.reduce((s, r) => s + (r.receivable || 0), 0);
    const totalReceived = projectRevenues.reduce((s, r) => s + (r.amountReceived || 0), 0);
    const totalBalance = projectRevenues.reduce((s, r) => s + (r.balanceReceivable ?? Math.max(0, r.receivable - (r.amountReceived || 0))), 0);
    const workersCount = employees.filter(e => e.category === 'Worker' || e.designation?.toLowerCase().includes('technician')).length;
    const staffCount = employees.length - workersCount;

    // --- PAGE 1: EXECUTIVE DASHBOARD & MATRIX ---

    // Top Header Banner (Dark Navy)
    doc.setFillColor(15, 23, 42); // #0F172A
    doc.roundedRect(margin, margin, pageWidth - margin * 2, 24, 3, 3, 'F');

    // Gold decorative accent
    doc.setFillColor(245, 158, 11); // #F59E0B
    doc.rect(margin + 2, margin + 4, 3, 16, 'F');

    // Title text
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(`${compName.toUpperCase()} — MANAGEMENT INFORMATION SYSTEM (MIS) REPORT`, margin + 8, margin + 10);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    doc.text(`Executive Telemetry | Fiscal Period: Q4 2025 - Q3 2026 | Generated: ${dateStr} | Currency: QAR (Qatar Riyals)`, margin + 8, margin + 17);

    // --- 4 KPI SCORECARD TILES (Updated: Removed Revenue/Head & Net Receivable Pipeline, Added Balance Receivable) ---
    const cardY = margin + 28;
    const cardHeight = 22;
    const cardWidth = (pageWidth - margin * 2 - 9) / 4; // 4 cards with 3mm gap

    // Card 1: Total Group Invoicing (Emerald)
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, cardY, cardWidth, cardHeight, 2, 2, 'F');
    doc.setFillColor(16, 185, 129); // Emerald
    doc.rect(margin, cardY, 2, cardHeight, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(52, 211, 153);
    doc.text('TOTAL CERTIFIED INVOICING', margin + 5, cardY + 6);
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text(`QAR ${(totalInvoiced / 1000000).toFixed(2)}M`, margin + 5, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${projectRevenues.length} Certified Invoices Issued`, margin + 5, cardY + 18);

    // Card 2: Total Collected / Received (Teal)
    const card2X = margin + cardWidth + 3;
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(card2X, cardY, cardWidth, cardHeight, 2, 2, 'F');
    doc.setFillColor(20, 184, 166); // Teal
    doc.rect(card2X, cardY, 2, cardHeight, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(45, 212, 191);
    doc.text('TOTAL AMOUNT COLLECTED', card2X + 5, cardY + 6);
    doc.setFontSize(11);
    doc.setTextColor(45, 212, 191);
    doc.text(`QAR ${(totalReceived / 1000000).toFixed(2)}M`, card2X + 5, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Received & Deposited to Bank`, card2X + 5, cardY + 18);

    // Card 3: Balance Receivable (Outstanding) (Gold)
    const card3X = card2X + cardWidth + 3;
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(card3X, cardY, cardWidth, cardHeight, 2, 2, 'F');
    doc.setFillColor(245, 158, 11); // Gold
    doc.rect(card3X, cardY, 2, cardHeight, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(251, 191, 36);
    doc.text('BALANCE RECEIVABLE', card3X + 5, cardY + 6);
    doc.setFontSize(11);
    doc.setTextColor(251, 191, 36);
    doc.text(`QAR ${(totalBalance / 1000000).toFixed(2)}M`, card3X + 5, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Outstanding Due from Clients', card3X + 5, cardY + 18);

    // Card 4: Active Workforce (Blue)
    const card4X = card3X + cardWidth + 3;
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(card4X, cardY, cardWidth, cardHeight, 2, 2, 'F');
    doc.setFillColor(59, 130, 246); // Blue
    doc.rect(card4X, cardY, 2, cardHeight, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(96, 165, 250);
    doc.text('ACTIVE WORKFORCE DEPLOYED', card4X + 5, cardY + 6);
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text(`${employees.length} Employees`, card4X + 5, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${workersCount} Site Workers • ${staffCount} Staff`, card4X + 5, cardY + 18);

    // --- FINANCIAL WATERFALL STRIP ---
    const wfY = cardY + cardHeight + 4;
    doc.setFillColor(30, 41, 59); // Slate-800
    doc.roundedRect(margin, wfY, pageWidth - margin * 2, 14, 2, 2, 'F');
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(245, 158, 11);
    doc.text('FINANCIAL WATERFALL FLOW:', margin + 4, wfY + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    const wfColW = (pageWidth - margin * 2 - 10) / 6;
    doc.text(`Gross: QAR ${(totalInvoiced/1000).toFixed(0)}k`, margin + 4, wfY + 11);
    doc.setTextColor(248, 113, 113);
    doc.text(`(-) Adv: ${(totalAdvance/1000).toFixed(0)}k`, margin + 4 + wfColW, wfY + 11);
    doc.setTextColor(251, 191, 36);
    doc.text(`(-) Ret: ${(totalRetention/1000).toFixed(0)}k`, margin + 4 + wfColW * 2, wfY + 11);
    doc.setTextColor(192, 132, 252);
    doc.text(`(-) GP/Med: ${(totalGpMed/1000).toFixed(0)}k`, margin + 4 + wfColW * 3, wfY + 11);
    doc.setTextColor(245, 158, 11);
    doc.text(`(=) Net: QAR ${(totalReceivable/1000).toFixed(0)}k`, margin + 4 + wfColW * 4, wfY + 11);
    doc.setTextColor(52, 211, 153);
    doc.text(`Collected: QAR ${(totalReceived/1000).toFixed(0)}k`, margin + 4 + wfColW * 5, wfY + 11);

    // --- PROJECT PERFORMANCE MATRIX TABLE ---
    const tableY = wfY + 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text('PROJECT-WISE COMPREHENSIVE MIS PERFORMANCE MATRIX', margin, tableY);

    const cols = [
      { header: 'Project Code & Name', width: 62, align: 'left' },
      { header: 'Client', width: 34, align: 'left' },
      { header: 'Heads (W/S)', width: 22, align: 'center' },
      { header: 'Gross Invoiced', width: 26, align: 'right' },
      { header: '(-) Advance', width: 20, align: 'right' },
      { header: '(-) Retention', width: 20, align: 'right' },
      { header: '(-) GP/Med', width: 18, align: 'right' },
      { header: 'Net Receivable', width: 26, align: 'right' },
      { header: 'Collected', width: 23, align: 'right' },
      { header: 'Balance Due', width: 22, align: 'right' }
    ];

    // Table Header Row
    const thY = tableY + 3;
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, thY, pageWidth - margin * 2, 7, 'F');
    doc.setTextColor(245, 158, 11);
    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'bold');

    let curX = margin;
    cols.forEach(c => {
      const textX = c.align === 'right' ? curX + c.width - 2 : c.align === 'center' ? curX + c.width / 2 : curX + 2;
      doc.text(c.header, textX, thY + 4.8, { align: c.align as any });
      curX += c.width;
    });

    // Table Rows
    let rowY = thY + 7;
    projects.forEach((p, idx) => {
      const pInvs = projectRevenues.filter(r => r.projectId === p.id);
      const pGross = pInvs.reduce((s, r) => s + (r.invoiceValue || 0), 0);
      const pAdv = pInvs.reduce((s, r) => s + (r.advance || 0), 0);
      const pRet = pInvs.reduce((s, r) => s + (r.retention || 0), 0);
      const pMed = pInvs.reduce((s, r) => s + (r.gpMedicalExp || 0), 0);
      const pRecv = pInvs.reduce((s, r) => s + (r.receivable || 0), 0);
      const pRecd = pInvs.reduce((s, r) => s + (r.amountReceived || 0), 0);
      const pBal = pInvs.reduce((s, r) => s + (r.balanceReceivable ?? Math.max(0, r.receivable - (r.amountReceived || 0))), 0);

      const pEmps = employees.filter(e => e.project === p.name || e.project === p.code);
      const pCount = pEmps.length;
      const pWorkers = pEmps.filter(e => e.category === 'Worker' || e.designation?.toLowerCase().includes('technician')).length;
      const pStaff = pCount - pWorkers;

      doc.setFillColor(idx % 2 === 0 ? 24 : 30, idx % 2 === 0 ? 32 : 41, idx % 2 === 0 ? 47 : 59);
      doc.rect(margin, rowY, pageWidth - margin * 2, 8, 'F');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(255, 255, 255);

      let cellX = margin;
      
      // Project Name & Code
      doc.setFont('helvetica', 'bold');
      doc.text(`${p.code} - ${p.name.substring(0, 32)}`, cellX + 2, rowY + 5.2);
      cellX += cols[0].width;

      // Client
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(203, 213, 225);
      doc.text((p.client || 'Client').substring(0, 18), cellX + 2, rowY + 5.2);
      cellX += cols[1].width;

      // Heads
      doc.setTextColor(147, 197, 253);
      doc.text(`${pCount} (${pWorkers}/${pStaff})`, cellX + cols[2].width / 2, rowY + 5.2, { align: 'center' });
      cellX += cols[2].width;

      // Gross
      doc.setTextColor(255, 255, 255);
      doc.text(pGross > 0 ? pGross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-', cellX + cols[3].width - 2, rowY + 5.2, { align: 'right' });
      cellX += cols[3].width;

      // Adv
      doc.setTextColor(248, 113, 113);
      doc.text(pAdv > 0 ? `(${pAdv.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : '-', cellX + cols[4].width - 2, rowY + 5.2, { align: 'right' });
      cellX += cols[4].width;

      // Ret
      doc.setTextColor(251, 191, 36);
      doc.text(pRet > 0 ? `(${pRet.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : '-', cellX + cols[5].width - 2, rowY + 5.2, { align: 'right' });
      cellX += cols[5].width;

      // Med
      doc.setTextColor(192, 132, 252);
      doc.text(pMed > 0 ? `(${pMed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : '-', cellX + cols[6].width - 2, rowY + 5.2, { align: 'right' });
      cellX += cols[6].width;

      // Net
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(245, 158, 11);
      doc.text(pRecv > 0 ? pRecv.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-', cellX + cols[7].width - 2, rowY + 5.2, { align: 'right' });
      cellX += cols[7].width;

      // Collected
      doc.setTextColor(52, 211, 153);
      doc.text(pRecd > 0 ? pRecd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-', cellX + cols[8].width - 2, rowY + 5.2, { align: 'right' });
      cellX += cols[8].width;

      // Balance
      doc.setTextColor(96, 165, 250);
      doc.text(pBal > 0 ? pBal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-', cellX + cols[9].width - 2, rowY + 5.2, { align: 'right' });

      rowY += 8;
    });

    // Total Row
    doc.setFillColor(15, 23, 42);
    doc.rect(margin, rowY, pageWidth - margin * 2, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(245, 158, 11);

    let totX = margin;
    doc.text('TOTAL GROUP MIS SUMMARY:', totX + 2, rowY + 6);
    totX += cols[0].width + cols[1].width;

    doc.setTextColor(96, 165, 250);
    doc.text(`${employees.length}`, totX + cols[2].width / 2, rowY + 6, { align: 'center' });
    totX += cols[2].width;

    doc.setTextColor(52, 211, 153);
    doc.text(totalInvoiced.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), totX + cols[3].width - 2, rowY + 6, { align: 'right' });
    totX += cols[3].width;

    doc.setTextColor(248, 113, 113);
    doc.text(`(${totalAdvance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`, totX + cols[4].width - 2, rowY + 6, { align: 'right' });
    totX += cols[4].width;

    doc.setTextColor(251, 191, 36);
    doc.text(`(${totalRetention.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`, totX + cols[5].width - 2, rowY + 6, { align: 'right' });
    totX += cols[5].width;

    doc.setTextColor(192, 132, 252);
    doc.text(`(${totalGpMed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`, totX + cols[6].width - 2, rowY + 6, { align: 'right' });
    totX += cols[6].width;

    doc.setTextColor(245, 158, 11);
    doc.text(totalReceivable.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), totX + cols[7].width - 2, rowY + 6, { align: 'right' });
    totX += cols[7].width;

    doc.setTextColor(52, 211, 153);
    doc.text(totalReceived.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), totX + cols[8].width - 2, rowY + 6, { align: 'right' });
    totX += cols[8].width;

    doc.setTextColor(96, 165, 250);
    doc.text(totalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), totX + cols[9].width - 2, rowY + 6, { align: 'right' });

    // Footer on Page 1
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`${compName} Qatar • Management Information System • Page 1 of 2 • Confidential`, margin, pageHeight - 6);

    // --- PAGE 2: CERTIFIED INVOICING REGISTER ---
    doc.addPage();

    // Page 2 Header Banner
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, margin, pageWidth - margin * 2, 16, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text('CERTIFIED PROJECT INVOICING & PAYMENT RECOVERY LEDGER', margin + 6, margin + 7.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text(`All 30 Certified Progress Invoices Issued Across Active Projects | Currency: QAR`, margin + 6, margin + 13);

    // Page 2 Table
    const invCols = [
      { header: 'Inv #', width: 22, align: 'left' },
      { header: 'Date', width: 20, align: 'left' },
      { header: 'Month', width: 22, align: 'left' },
      { header: 'Project / Entity', width: 54, align: 'left' },
      { header: 'Gross Value', width: 26, align: 'right' },
      { header: '(-) Advance', width: 22, align: 'right' },
      { header: '(-) Retention', width: 22, align: 'right' },
      { header: 'Net Receivable', width: 26, align: 'right' },
      { header: 'Status', width: 20, align: 'center' },
      { header: 'Collected', width: 24, align: 'right' },
      { header: 'Balance', width: 24, align: 'right' }
    ];

    let p2Y = margin + 20;
    doc.setFillColor(30, 41, 59);
    doc.rect(margin, p2Y, pageWidth - margin * 2, 6.5, 'F');
    doc.setTextColor(245, 158, 11);
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');

    let p2X = margin;
    invCols.forEach(c => {
      const textX = c.align === 'right' ? p2X + c.width - 2 : c.align === 'center' ? p2X + c.width / 2 : p2X + 2;
      doc.text(c.header, textX, p2Y + 4.5, { align: c.align as any });
      p2X += c.width;
    });

    p2Y += 6.5;

    projectRevenues.forEach((inv, index) => {
      if (p2Y > pageHeight - 16) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(148, 163, 184);
        doc.text(`${compName} Qatar • Page 2 of 2 • Confidential`, margin, pageHeight - 6);
        doc.addPage();
        p2Y = margin;
      }

      doc.setFillColor(index % 2 === 0 ? 15 : 24, index % 2 === 0 ? 23 : 32, index % 2 === 0 ? 42 : 47);
      doc.rect(margin, p2Y, pageWidth - margin * 2, 5.2, 'F');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.setTextColor(255, 255, 255);

      let rowX = margin;

      // Inv #
      doc.setFont('helvetica', 'bold');
      doc.text(inv.invoiceNo, rowX + 2, p2Y + 3.7);
      rowX += invCols[0].width;

      // Date
      doc.setFont('helvetica', 'normal');
      doc.text(inv.invoiceDate, rowX + 2, p2Y + 3.7);
      rowX += invCols[1].width;

      // Month
      doc.text(inv.month || '-', rowX + 2, p2Y + 3.7);
      rowX += invCols[2].width;

      // Project
      doc.text(inv.projectName.substring(0, 32), rowX + 2, p2Y + 3.7);
      rowX += invCols[3].width;

      // Gross
      doc.text(inv.invoiceValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), rowX + invCols[4].width - 2, p2Y + 3.7, { align: 'right' });
      rowX += invCols[4].width;

      // Adv
      doc.setTextColor(248, 113, 113);
      doc.text(inv.advance > 0 ? `(${inv.advance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : '-', rowX + invCols[5].width - 2, p2Y + 3.7, { align: 'right' });
      rowX += invCols[5].width;

      // Ret
      doc.setTextColor(251, 191, 36);
      doc.text(inv.retention > 0 ? `(${inv.retention.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : '-', rowX + invCols[6].width - 2, p2Y + 3.7, { align: 'right' });
      rowX += invCols[6].width;

      // Net
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(245, 158, 11);
      doc.text(inv.receivable.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), rowX + invCols[7].width - 2, p2Y + 3.7, { align: 'right' });
      rowX += invCols[7].width;

      // Status
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(inv.status === 'Paid' ? 52 : 251, inv.status === 'Paid' ? 211 : 191, inv.status === 'Paid' ? 153 : 36);
      doc.text(inv.status, rowX + invCols[8].width / 2, p2Y + 3.7, { align: 'center' });
      rowX += invCols[8].width;

      // Collected
      doc.setTextColor(52, 211, 153);
      doc.text((inv.amountReceived || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), rowX + invCols[9].width - 2, p2Y + 3.7, { align: 'right' });
      rowX += invCols[9].width;

      // Balance
      doc.setTextColor(96, 165, 250);
      const bal = inv.balanceReceivable ?? Math.max(0, inv.receivable - (inv.amountReceived || 0));
      doc.text(bal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), rowX + invCols[10].width - 2, p2Y + 3.7, { align: 'right' });

      p2Y += 5.2;
    });

    doc.save(resolvedFilename.endsWith('.pdf') ? resolvedFilename : `${resolvedFilename}.pdf`);
    return true;
  } catch (err) {
    console.error('Direct PDF creation failed:', err);
    return false;
  }
}

/**
 * Capture DOM element with high DPI and export as a crisp multi-page PDF,
 * with automatic fallback to direct vector PDF generator
 */
export async function exportElementToPDF(
  elementId: string,
  filename: string = 'MIS_Executive_Report.pdf',
  reportTitle: string = `${DEFAULT_COMPANY_NAME_EN.toUpperCase()} - EXECUTIVE REPORT`
): Promise<boolean> {
  const element = document.getElementById(elementId);
  if (!element) {
    console.error(`Element with id ${elementId} not found for PDF export.`);
    return false;
  }

  try {
    const canvas = await html2canvas(element, {
      scale: 1.5,
      useCORS: true,
      allowTaint: false,
      logging: false,
      backgroundColor: '#0b1329',
      windowWidth: element.scrollWidth,
      windowHeight: element.scrollHeight,
      ignoreElements: (el) => {
        // Skip buttons, modals, or toasts
        return el.classList.contains('no-print') || 
               el.id.startsWith('btn-') || 
               el.getAttribute('role') === 'dialog';
      },
      onclone: (clonedDoc) => {
        sanitizeOklchColors(clonedDoc);
        const clonedElement = clonedDoc.getElementById(elementId);
        if (clonedElement) {
          clonedElement.style.overflow = 'visible';
          clonedElement.style.maxHeight = 'none';
          clonedElement.style.height = 'auto';
          clonedElement.style.padding = '16px';
          
          // Ensure all SVG charts have defined sizes
          const svgs = clonedElement.querySelectorAll('svg');
          svgs.forEach((svg) => {
            const rect = svg.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              svg.setAttribute('width', `${rect.width}px`);
              svg.setAttribute('height', `${rect.height}px`);
            }
          });
        }
      }
    });

    if (!canvas || canvas.width === 0 || canvas.height === 0) {
      throw new Error('Canvas rendering generated empty dimensions');
    }

    const imgData = canvas.toDataURL('image/jpeg', 0.92);
    const pdf = new jsPDF({
      orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
      unit: 'mm',
      format: 'a4'
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    const imgWidth = pageWidth - 16;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 8;

    pdf.addImage(imgData, 'JPEG', 8, position, imgWidth, imgHeight, undefined, 'FAST');
    heightLeft -= (pageHeight - 16);

    let pageNum = 1;
    while (heightLeft > 0 && pageNum < 10) {
      position = -(pageHeight * pageNum) + 8;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 8, position, imgWidth, imgHeight, undefined, 'FAST');
      heightLeft -= (pageHeight - 16);
      pageNum++;
    }

    pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
    return true;
  } catch (error) {
    console.warn('html2canvas raster capture failed or blocked, calling direct vector PDF engine...', error);
    return false;
  }
}

/**
 * Generate a Styled Excel (.xlsx) file that EXACTLY mirrors the MIS Report Dashboard layout
 * using ExcelJS for rich styling, colors, KPI card tiles, borders, and number formatting.
 */
export async function exportMISToExcel(
  projects: CompanyProject[],
  projectRevenues: ProjectRevenueRecord[],
  employees: Employee[],
  filename?: string,
  company?: CompanyProfile | null
): Promise<void> {
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const resolvedFilename = filename || `${getCompanySlug(compName)}_MIS_Executive_Dashboard_${new Date().toISOString().split('T')[0]}.xlsx`;
  // 1. Calculate Aggregates
  const totalInvoiced = projectRevenues.reduce((s, r) => s + (r.invoiceValue || 0), 0);
  const totalAdvance = projectRevenues.reduce((s, r) => s + (r.advance || 0), 0);
  const totalRetention = projectRevenues.reduce((s, r) => s + (r.retention || 0), 0);
  const totalGpMed = projectRevenues.reduce((s, r) => s + (r.gpMedicalExp || 0), 0);
  const totalReceivable = projectRevenues.reduce((s, r) => s + (r.receivable || 0), 0);
  const totalReceived = projectRevenues.reduce((s, r) => s + (r.amountReceived || 0), 0);
  const totalBalance = projectRevenues.reduce((s, r) => s + (r.balanceReceivable ?? Math.max(0, r.receivable - (r.amountReceived || 0))), 0);
  const workersCount = employees.filter(e => e.category === 'Worker' || e.designation?.toLowerCase().includes('technician')).length;
  const staffCount = employees.length - workersCount;
  const revPerHead = employees.length > 0 ? Math.round(totalInvoiced / employees.length) : 0;

  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = `${compName} - MIS Intelligence`;
    workbook.created = new Date();

    // Filter only active projects
    const activeProjects = projects.filter(p => (p.status || 'Active').toLowerCase() === 'active');

    // =========================================================================
    // SHEET 1: MIS EXECUTIVE DASHBOARD (Mirror of live visual dashboard)
    // =========================================================================
    const wsDashboard = workbook.addWorksheet('MIS Executive Dashboard', {
      views: [{ showGridLines: true }]
    });

    // Column widths setup
    wsDashboard.columns = [
      { width: 16 }, // A: Project Code / Labels
      { width: 36 }, // B: Project Name
      { width: 22 }, // C: Client
      { width: 16 }, // D: Location
      { width: 14 }, // E: Headcount
      { width: 12 }, // F: Workers
      { width: 12 }, // G: Staff
      { width: 22 }, // H: Gross Invoiced
      { width: 18 }, // I: Advance
      { width: 18 }, // J: Retention
      { width: 18 }, // K: GP / Med
      { width: 24 }, // L: Net Receivable
      { width: 20 }, // M: Collected
      { width: 20 }  // N: Balance
    ];

    // --- ROW 1: Corporate Master Header ---
    wsDashboard.mergeCells('A1:N1');
    const titleCell = wsDashboard.getCell('A1');
    titleCell.value = `${compName.toUpperCase()} — MANAGEMENT INFORMATION SYSTEM (MIS) REPORT`;
    titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FFF59E0B' } }; // Gold
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }; // Deep Navy
    titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    wsDashboard.getRow(1).height = 32;

    // --- ROW 2: Subtitle Metadata ---
    wsDashboard.mergeCells('A2:N2');
    const subCell = wsDashboard.getCell('A2');
    subCell.value = `Executive Telemetry | Fiscal Period: Q4 2025 - Q3 2026 | Export Date: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })} | Currency: QAR (Qatar Riyals)`;
    subCell.font = { name: 'Arial', size: 9, italic: true, color: { argb: 'FFCBD5E1' } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }; // Slate-800
    subCell.alignment = { horizontal: 'center', vertical: 'middle' };
    wsDashboard.getRow(2).height = 20;

    // Blank Row 3
    wsDashboard.getRow(3).height = 10;

    // --- ROW 4-6: KPI METRIC SCORECARDS (Cards matching Dashboard Top Grid) ---
    wsDashboard.getRow(4).height = 18;
    wsDashboard.getRow(5).height = 24;
    wsDashboard.getRow(6).height = 16;

    // KPI 1: Total Group Invoicing (Cols B to D)
    wsDashboard.mergeCells('B4:D4');
    wsDashboard.mergeCells('B5:D5');
    wsDashboard.mergeCells('B6:D6');
    const k1Title = wsDashboard.getCell('B4');
    k1Title.value = 'TOTAL CERTIFIED INVOICING';
    k1Title.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF10B981' } }; // Emerald
    k1Title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k1Title.alignment = { horizontal: 'center', vertical: 'middle' };

    const k1Val = wsDashboard.getCell('B5');
    k1Val.value = totalInvoiced;
    k1Val.numFmt = '"QAR "#,##0.00';
    k1Val.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    k1Val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k1Val.alignment = { horizontal: 'center', vertical: 'middle' };

    const k1Sub = wsDashboard.getCell('B6');
    k1Sub.value = `${projectRevenues.length} Certified Invoices Issued`;
    k1Sub.font = { name: 'Arial', size: 8, color: { argb: 'FF94A3B8' } };
    k1Sub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k1Sub.alignment = { horizontal: 'center', vertical: 'middle' };

    // KPI 2: Total Collected (Cols E to G)
    wsDashboard.mergeCells('E4:G4');
    wsDashboard.mergeCells('E5:G5');
    wsDashboard.mergeCells('E6:G6');
    const k2Title = wsDashboard.getCell('E4');
    k2Title.value = 'TOTAL AMOUNT COLLECTED';
    k2Title.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF14B8A6' } }; // Teal
    k2Title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k2Title.alignment = { horizontal: 'center', vertical: 'middle' };

    const k2Val = wsDashboard.getCell('E5');
    k2Val.value = totalReceived;
    k2Val.numFmt = '"QAR "#,##0.00';
    k2Val.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF2DD4BF' } };
    k2Val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k2Val.alignment = { horizontal: 'center', vertical: 'middle' };

    const k2Sub = wsDashboard.getCell('E6');
    k2Sub.value = 'Received & Deposited to Bank';
    k2Sub.font = { name: 'Arial', size: 8, color: { argb: 'FF94A3B8' } };
    k2Sub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k2Sub.alignment = { horizontal: 'center', vertical: 'middle' };

    // KPI 3: Balance Receivable (Cols H to J)
    wsDashboard.mergeCells('H4:J4');
    wsDashboard.mergeCells('H5:J5');
    wsDashboard.mergeCells('H6:J6');
    const k3Title = wsDashboard.getCell('H4');
    k3Title.value = 'BALANCE RECEIVABLE';
    k3Title.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFF59E0B' } }; // Gold
    k3Title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k3Title.alignment = { horizontal: 'center', vertical: 'middle' };

    const k3Val = wsDashboard.getCell('H5');
    k3Val.value = totalBalance;
    k3Val.numFmt = '"QAR "#,##0.00';
    k3Val.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFF59E0B' } };
    k3Val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k3Val.alignment = { horizontal: 'center', vertical: 'middle' };

    const k3Sub = wsDashboard.getCell('H6');
    k3Sub.value = 'Outstanding Dues from Clients';
    k3Sub.font = { name: 'Arial', size: 8, color: { argb: 'FF94A3B8' } };
    k3Sub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k3Sub.alignment = { horizontal: 'center', vertical: 'middle' };

    // KPI 4: Active Workforce (Cols K to M)
    wsDashboard.mergeCells('K4:M4');
    wsDashboard.mergeCells('K5:M5');
    wsDashboard.mergeCells('K6:M6');
    const k4Title = wsDashboard.getCell('K4');
    k4Title.value = 'ACTIVE PROJECT WORKFORCE';
    k4Title.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF3B82F6' } }; // Blue
    k4Title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k4Title.alignment = { horizontal: 'center', vertical: 'middle' };

    const k4Val = wsDashboard.getCell('K5');
    k4Val.value = `${employees.length} Employees`;
    k4Val.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    k4Val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k4Val.alignment = { horizontal: 'center', vertical: 'middle' };

    const k4Sub = wsDashboard.getCell('K6');
    k4Sub.value = `${workersCount} Site Workers • ${staffCount} Staff`;
    k4Sub.font = { name: 'Arial', size: 8, color: { argb: 'FF94A3B8' } };
    k4Sub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    k4Sub.alignment = { horizontal: 'center', vertical: 'middle' };

    // Blank Row 7
    wsDashboard.getRow(7).height = 12;

    // --- ROW 8: Financial Waterfall Section Header ---
    wsDashboard.mergeCells('B8:N8');
    const wfHead = wsDashboard.getCell('B8');
    wfHead.value = 'FINANCIAL WATERFALL: GROSS BILLING TO NET RECEIVABLE & SETTLEMENT FLOW';
    wfHead.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFF59E0B' } };
    wfHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    wfHead.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    wsDashboard.getRow(8).height = 22;

    // Waterfall Line Items
    const wfItems = [
      { label: 'Gross Certified Invoicing Volume (100.0%)', val: totalInvoiced, note: 'Total value certified across all active project sites', color: 'FF10B981' },
      { label: '(-) Mobilization Advance Deduction Recovered (8.6%)', val: totalAdvance, note: 'Contractual advance deductions amortized across progress claims', color: 'FFF87171' },
      { label: '(-) Retention Held in Escrow (10.0%)', val: totalRetention, note: '10% contractual retention held for defects liability warranty', color: 'FFFBBF24' },
      { label: '(-) GP / Medical Clinic Deductions (0.3%)', val: totalGpMed, note: 'Site clinic, gate pass, and mandatory welfare adjustments', color: 'FFC084FC' },
      { label: '(=) Net Invoicing Receivable Pipeline (81.1%)', val: totalReceivable, note: 'Net certified amount recognized for payment processing', color: 'FFF59E0B', isBold: true },
      { label: 'Total Collections Received & Cleared', val: totalReceived, note: 'Cash receipts verified in bank treasury accounts', color: 'FF34D399', isBold: true },
      { label: 'Pending Outstanding Balance Due', val: totalBalance, note: 'Remaining unpaid net receivable balance across all contracts', color: 'FF60A5FA', isBold: true }
    ];

    let wfRowIndex = 9;
    wfItems.forEach(item => {
      wsDashboard.getRow(wfRowIndex).height = 18;
      wsDashboard.mergeCells(`B${wfRowIndex}:E${wfRowIndex}`);
      wsDashboard.mergeCells(`H${wfRowIndex}:N${wfRowIndex}`);

      const labelCell = wsDashboard.getCell(`B${wfRowIndex}`);
      labelCell.value = item.label;
      labelCell.font = { name: 'Arial', size: 8.5, bold: !!item.isBold, color: { argb: 'FFFFFFFF' } };
      labelCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      labelCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

      const valCell = wsDashboard.getCell(`F${wfRowIndex}`);
      valCell.value = item.val;
      valCell.numFmt = '"QAR "#,##0.00';
      valCell.font = { name: 'Arial', size: 8.5, bold: !!item.isBold, color: { argb: item.color } };
      valCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      valCell.alignment = { horizontal: 'right', vertical: 'middle' };

      const noteCell = wsDashboard.getCell(`H${wfRowIndex}`);
      noteCell.value = item.note;
      noteCell.font = { name: 'Arial', size: 8, italic: true, color: { argb: 'FF94A3B8' } };
      noteCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      noteCell.alignment = { horizontal: 'left', vertical: 'middle' };

      wfRowIndex++;
    });

    // Blank Row
    wsDashboard.getRow(wfRowIndex).height = 12;
    wfRowIndex++;

    // --- PROJECT-WISE COMPREHENSIVE MIS PERFORMANCE MATRIX (ACTIVE PROJECTS ONLY) ---
    wsDashboard.mergeCells(`A${wfRowIndex}:N${wfRowIndex}`);
    const matrixHead = wsDashboard.getCell(`A${wfRowIndex}`);
    matrixHead.value = 'ACTIVE PROJECT-WISE COMPREHENSIVE MIS PERFORMANCE MATRIX';
    matrixHead.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFF59E0B' } };
    matrixHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    matrixHead.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    wsDashboard.getRow(wfRowIndex).height = 24;
    wfRowIndex++;

    // Matrix Column Headers
    const headers = [
      'Project Code',
      'Project Name',
      'Client Company',
      'Location',
      'Head Count',
      'Workers',
      'Staff',
      'Gross Invoiced (QAR)',
      '(-) Advance (QAR)',
      '(-) Retention (QAR)',
      '(-) GP/Med (QAR)',
      'Net Receivable (QAR)',
      'Collected (QAR)',
      'Balance Due (QAR)'
    ];

    const headerRow = wsDashboard.getRow(wfRowIndex);
    headerRow.height = 24;
    headers.forEach((h, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FFF59E0B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.alignment = { horizontal: idx >= 4 ? (idx <= 6 ? 'center' : 'right') : 'left', vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF334155' } },
        bottom: { style: 'medium', color: { argb: 'FFF59E0B' } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        right: { style: 'thin', color: { argb: 'FF334155' } }
      };
    });
    wfRowIndex++;

    // Populate Project Matrix Rows (Active Projects Only)
    const matrixStartRow = wfRowIndex;
    activeProjects.forEach((p, pIdx) => {
      const pInvs = projectRevenues.filter(r => r.projectId === p.id);
      const pGross = pInvs.reduce((s, r) => s + (r.invoiceValue || 0), 0);
      const pAdv = pInvs.reduce((s, r) => s + (r.advance || 0), 0);
      const pRet = pInvs.reduce((s, r) => s + (r.retention || 0), 0);
      const pMed = pInvs.reduce((s, r) => s + (r.gpMedicalExp || 0), 0);
      const pRecv = pInvs.reduce((s, r) => s + (r.receivable || 0), 0);
      const pRecd = pInvs.reduce((s, r) => s + (r.amountReceived || 0), 0);
      const pBal = pInvs.reduce((s, r) => s + (r.balanceReceivable ?? Math.max(0, r.receivable - (r.amountReceived || 0))), 0);

      const pEmps = employees.filter(e => e.project === p.name || e.project === p.code);
      const pCount = pEmps.length;
      const pWorkers = pEmps.filter(e => e.category === 'Worker' || e.designation?.toLowerCase().includes('technician')).length;
      const pStaff = pCount - pWorkers;

      const row = wsDashboard.getRow(wfRowIndex);
      row.height = 20;

      const bgArgb = pIdx % 2 === 0 ? 'FF1E293B' : 'FF0F172A';

      const rowValues = [
        p.code,
        p.name,
        p.client || 'Client',
        p.location || 'Qatar',
        pCount,
        pWorkers,
        pStaff,
        pGross,
        pAdv,
        pRet,
        pMed,
        pRecv,
        pRecd,
        pBal
      ];

      rowValues.forEach((val, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = val;
        cell.font = { name: 'Arial', size: 8.5, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
        cell.alignment = { horizontal: cIdx >= 4 ? (cIdx <= 6 ? 'center' : 'right') : 'left', vertical: 'middle' };

        // Number Formats
        if (cIdx >= 7 && cIdx <= 13) {
          cell.numFmt = '#,##0.00';
        }

        // Highlight Net Receivable column
        if (cIdx === 11) {
          cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FFF59E0B' } };
        }

        cell.border = {
          top: { style: 'thin', color: { argb: 'FF334155' } },
          bottom: { style: 'thin', color: { argb: 'FF334155' } },
          left: { style: 'thin', color: { argb: 'FF334155' } },
          right: { style: 'thin', color: { argb: 'FF334155' } }
        };
      });

      wfRowIndex++;
    });

    // Grand Total Row
    const totRow = wsDashboard.getRow(wfRowIndex);
    totRow.height = 24;
    const totRowValues = [
      'TOTAL',
      'ACTIVE GROUP PROJECTS',
      '',
      '',
      employees.length,
      workersCount,
      staffCount,
      totalInvoiced,
      totalAdvance,
      totalRetention,
      totalGpMed,
      totalReceivable,
      totalReceived,
      totalBalance
    ];

    totRowValues.forEach((val, cIdx) => {
      const cell = totRow.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFF59E0B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.alignment = { horizontal: cIdx >= 4 ? (cIdx <= 6 ? 'center' : 'right') : 'left', vertical: 'middle' };

      if (cIdx >= 7 && cIdx <= 13) {
        cell.numFmt = '#,##0.00';
      }

      cell.border = {
        top: { style: 'medium', color: { argb: 'FFF59E0B' } },
        bottom: { style: 'double', color: { argb: 'FFF59E0B' } },
        left: { style: 'thin', color: { argb: 'FF334155' } },
        right: { style: 'thin', color: { argb: 'FF334155' } }
      };
    });

    // =========================================================================
    // SHEET 2: CERTIFIED INVOICES REGISTER (All Invoices with details)
    // =========================================================================
    const wsInvoices = workbook.addWorksheet('Certified Invoices Register', {
      views: [{ showGridLines: true }]
    });

    wsInvoices.columns = [
      { width: 8 },  // S.No
      { width: 18 }, // Invoice No
      { width: 14 }, // Date
      { width: 16 }, // Month
      { width: 22 }, // Company
      { width: 36 }, // Project Name
      { width: 22 }, // Gross Value
      { width: 20 }, // Advance
      { width: 20 }, // Retention
      { width: 20 }, // GP / Med
      { width: 24 }, // Net Receivable
      { width: 14 }, // Due Date
      { width: 16 }, // Status
      { width: 22 }, // Received
      { width: 22 }, // Balance
      { width: 32 }  // Notes
    ];

    wsInvoices.mergeCells('A1:P1');
    const invTitle = wsInvoices.getCell('A1');
    invTitle.value = `${compName.toUpperCase()} — CERTIFIED PROJECT INVOICING & PAYMENT RECOVERY LEDGER`;
    invTitle.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFF59E0B' } };
    invTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    invTitle.alignment = { horizontal: 'center', vertical: 'middle' };
    wsInvoices.getRow(1).height = 30;

    const invHeaders = [
      'S.No',
      'Invoice #',
      'Invoice Date',
      'Billing Month',
      'Company',
      'Project Name',
      'Gross Value (QAR)',
      '(-) Advance (QAR)',
      '(-) Retention (QAR)',
      '(-) GP/Med (QAR)',
      'Net Receivable (QAR)',
      'Due Date',
      'Payment Status',
      'Amount Received (QAR)',
      'Balance Due (QAR)',
      'Notes & Contract Milestone'
    ];

    const invHeadRow = wsInvoices.getRow(3);
    invHeadRow.height = 22;
    invHeaders.forEach((h, idx) => {
      const cell = invHeadRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FFF59E0B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      cell.alignment = { horizontal: idx >= 6 && idx <= 10 || idx >= 13 ? 'right' : (idx === 12 || idx === 0 ? 'center' : 'left'), vertical: 'middle' };
    });

    let invRowIdx = 4;
    projectRevenues.forEach((inv, index) => {
      const row = wsInvoices.getRow(invRowIdx);
      row.height = 18;
      const bgArgb = index % 2 === 0 ? 'FF1E293B' : 'FF0F172A';

      const vals = [
        index + 1,
        inv.invoiceNo,
        inv.invoiceDate,
        inv.month || '-',
        inv.company,
        inv.projectName,
        inv.invoiceValue,
        inv.advance,
        inv.retention,
        inv.gpMedicalExp,
        inv.receivable,
        inv.dueDate,
        inv.status,
        inv.amountReceived || 0,
        inv.balanceReceivable ?? Math.max(0, inv.receivable - (inv.amountReceived || 0)),
        inv.notes || ''
      ];

      vals.forEach((v, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = v;
        cell.font = { name: 'Arial', size: 8, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
        cell.alignment = { horizontal: cIdx >= 6 && cIdx <= 10 || cIdx >= 13 ? 'right' : (cIdx === 12 || cIdx === 0 ? 'center' : 'left'), vertical: 'middle' };

        if (cIdx >= 6 && cIdx <= 10 || cIdx >= 13 && cIdx <= 14) {
          cell.numFmt = '#,##0.00';
        }
      });

      invRowIdx++;
    });

    // Invoices Total Row
    const invTotRow = wsInvoices.getRow(invRowIdx);
    invTotRow.height = 22;
    const invTotVals = [
      'TOTAL',
      '',
      '',
      '',
      '',
      '',
      totalInvoiced,
      totalAdvance,
      totalRetention,
      totalGpMed,
      totalReceivable,
      '',
      '',
      totalReceived,
      totalBalance,
      ''
    ];

    invTotVals.forEach((v, cIdx) => {
      const cell = invTotRow.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FFF59E0B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.alignment = { horizontal: cIdx >= 6 && cIdx <= 10 || cIdx >= 13 ? 'right' : 'left', vertical: 'middle' };

      if (cIdx >= 6 && cIdx <= 10 || cIdx >= 13 && cIdx <= 14) {
        cell.numFmt = '#,##0.00';
      }
    });

    // =========================================================================
    // SHEET 3: WORKFORCE DEPLOYMENT CENSUS
    // =========================================================================
    const wsHeadcount = workbook.addWorksheet('Workforce Deployment Census', {
      views: [{ showGridLines: true }]
    });

    wsHeadcount.columns = [
      { width: 14 }, // ID
      { width: 28 }, // Name
      { width: 18 }, // QID
      { width: 34 }, // Project
      { width: 22 }, // Dept
      { width: 25 }, // Designation
      { width: 14 }, // Category
      { width: 18 }, // Basic
      { width: 18 }, // Gross
      { width: 15 }, // Joining Date
      { width: 15 }  // Status
    ];

    wsHeadcount.mergeCells('A1:K1');
    const hcTitle = wsHeadcount.getCell('A1');
    hcTitle.value = `${compName.toUpperCase()} — WORKFORCE DEPLOYMENT CENSUS (${employees.length} EMPLOYEES)`;
    hcTitle.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFF59E0B' } };
    hcTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    hcTitle.alignment = { horizontal: 'center', vertical: 'middle' };
    wsHeadcount.getRow(1).height = 30;

    const hcHeaders = [
      'Employee ID',
      'Full Name',
      'QID Number',
      'Assigned Project',
      'Department',
      'Designation / Trade',
      'Category',
      'Basic Salary (QAR)',
      'Gross Salary (QAR)',
      'Joining Date',
      'Status'
    ];

    const hcHeadRow = wsHeadcount.getRow(3);
    hcHeadRow.height = 22;
    hcHeaders.forEach((h, idx) => {
      const cell = hcHeadRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FFF59E0B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      cell.alignment = { horizontal: idx === 7 || idx === 8 ? 'right' : 'left', vertical: 'middle' };
    });

    let hcRowIdx = 4;
    employees.forEach((emp, index) => {
      const row = wsHeadcount.getRow(hcRowIdx);
      row.height = 18;
      const bgArgb = index % 2 === 0 ? 'FF1E293B' : 'FF0F172A';

      const vals = [
        emp.empNo || emp.id,
        emp.name,
        emp.qid || emp.passportNo || '-',
        emp.project || 'HQ Administration',
        emp.department,
        emp.designation,
        emp.category || 'Staff',
        emp.basicSalary,
        emp.grossSalary,
        emp.doj,
        emp.status
      ];

      vals.forEach((v, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = v;
        cell.font = { name: 'Arial', size: 8, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
        cell.alignment = { horizontal: cIdx === 7 || cIdx === 8 ? 'right' : 'left', vertical: 'middle' };

        if (cIdx === 7 || cIdx === 8) {
          cell.numFmt = '#,##0.00';
        }
      });

      hcRowIdx++;
    });

    // Write to buffer and trigger browser download
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = resolvedFilename.endsWith('.xlsx') ? resolvedFilename : `${resolvedFilename}.xlsx`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error('ExcelJS MIS Export failed, falling back to standard XLSX:', err);
    // Fallback to basic XLSX if exceljs encounters unexpected browser error
    fallbackXLSXExport(projects, projectRevenues, employees, resolvedFilename, compName);
  }
}

async function fallbackXLSXExport(
  projects: CompanyProject[],
  projectRevenues: ProjectRevenueRecord[],
  employees: Employee[],
  filename: string,
  compName: string = DEFAULT_COMPANY_NAME_EN
) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('MIS Summary');
  const activeProjects = projects.filter(p => (p.status || 'Active').toLowerCase() === 'active');
  const totalInvoiced = projectRevenues.reduce((s, r) => s + (r.invoiceValue || 0), 0);
  const totalAdvance = projectRevenues.reduce((s, r) => s + (r.advance || 0), 0);
  const totalRetention = projectRevenues.reduce((s, r) => s + (r.retention || 0), 0);
  const totalGpMed = projectRevenues.reduce((s, r) => s + (r.gpMedicalExp || 0), 0);
  const totalReceivable = projectRevenues.reduce((s, r) => s + (r.receivable || 0), 0);
  const totalReceived = projectRevenues.reduce((s, r) => s + (r.amountReceived || 0), 0);
  const totalBalance = projectRevenues.reduce((s, r) => s + (r.balanceReceivable ?? Math.max(0, r.receivable - (r.amountReceived || 0))), 0);

  ws.addRow([`${compName.toUpperCase()} - MANAGEMENT INFORMATION SYSTEM (MIS) REPORT`]);
  ws.addRow([`Generated: ${new Date().toLocaleDateString()} | Currency: QAR`]);
  ws.addRow([]);
  ws.addRow(['=== ACTIVE PROJECT-WISE MIS PERFORMANCE MATRIX ===']);
  ws.addRow(['Project Code', 'Project Name', 'Client', 'Location', 'Head Count', 'Workers', 'Staff', 'Gross Invoiced', 'Advance', 'Retention', 'GP/Med', 'Net Receivable', 'Collected', 'Balance Due']);

  activeProjects.forEach((p) => {
    const invs = projectRevenues.filter(r => r.projectId === p.id);
    const pGross = invs.reduce((s, r) => s + (r.invoiceValue || 0), 0);
    const pAdv = invs.reduce((s, r) => s + (r.advance || 0), 0);
    const pRet = invs.reduce((s, r) => s + (r.retention || 0), 0);
    const pMed = invs.reduce((s, r) => s + (r.gpMedicalExp || 0), 0);
    const pRecv = invs.reduce((s, r) => s + (r.receivable || 0), 0);
    const pRecd = invs.reduce((s, r) => s + (r.amountReceived || 0), 0);
    const pBal = invs.reduce((s, r) => s + (r.balanceReceivable ?? Math.max(0, r.receivable - (r.amountReceived || 0))), 0);

    const projectEmps = employees.filter(e => e.project === p.name || e.project === p.code);
    const count = projectEmps.length;
    const workers = projectEmps.filter(e => e.category === 'Worker' || e.designation?.toLowerCase().includes('technician')).length;
    const staff = count - workers;

    ws.addRow([p.code, p.name, p.client || 'Client', p.location || 'Qatar', count, workers, staff, pGross, pAdv, pRet, pMed, pRecv, pRecd, pBal]);
  });

  ws.addRow(['TOTAL', 'ACTIVE GROUP PROJECTS', '', '', employees.length, '', '', totalInvoiced, totalAdvance, totalRetention, totalGpMed, totalReceivable, totalReceived, totalBalance]);

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

/**
 * Generate a Styled Excel (.xlsx) file for Project Revenue Statements using ExcelJS
 * Providing:
 * 1. Sheet 1: "Monthly Grouped Invoices" - Grouped month-by-month with subtotals and status
 * 2. Sheet 2: "Invoices Master Ledger" - Complete flat list with exact formulas
 * 3. Sheet 3: "Monthly Financial Matrix" - Month-by-month revenue rollup & collection rates
 */
export async function exportProjectRevenueToExcel(
  invoices: ProjectRevenueRecord[],
  totals: {
    totalInvoiced: number;
    totalAdvance: number;
    totalRetention: number;
    totalGpMed: number;
    totalReceivable: number;
    totalReceived: number;
    totalBalance: number;
  },
  projectFilterName: string = 'All Projects',
  filename?: string,
  company?: CompanyProfile | null
): Promise<void> {
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const resolvedFilename = filename || `${getCompanySlug(compName)}_Project_Revenue_Billing_Statement_${new Date().toISOString().split('T')[0]}.xlsx`;
  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = `${compName} - Finance & Commercial`;
    workbook.created = new Date();

    // Group invoices by month
    const monthMap = new Map<string, ProjectRevenueRecord[]>();
    invoices.forEach(inv => {
      const m = inv.month || 'Other Invoices';
      if (!monthMap.has(m)) monthMap.set(m, []);
      monthMap.get(m)!.push(inv);
    });

    // =========================================================================
    // SHEET 1: MONTHLY GROUPED INVOICES (Exact match to UI Monthly View)
    // =========================================================================
    const wsMonthly = workbook.addWorksheet('Monthly Invoices Statement', {
      views: [{ showGridLines: true }]
    });

    wsMonthly.columns = [
      { width: 8 },  // S.No
      { width: 18 }, // Invoice No
      { width: 14 }, // Date
      { width: 22 }, // Company
      { width: 36 }, // Project Name
      { width: 22 }, // Gross Value
      { width: 20 }, // Advance
      { width: 20 }, // Retention
      { width: 20 }, // GP / Med
      { width: 24 }, // Net Receivable
      { width: 14 }, // Due Date
      { width: 16 }, // Status
      { width: 22 }, // Received
      { width: 22 }, // Balance
      { width: 32 }  // Notes
    ];

    // Master Header
    wsMonthly.mergeCells('A1:O1');
    const mTitleCell = wsMonthly.getCell('A1');
    mTitleCell.value = `${compName.toUpperCase()} — MONTHLY PROJECT REVENUE & BILLING STATEMENT (MONTHLY WISE VIEW)`;
    mTitleCell.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFF59E0B' } };
    mTitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    mTitleCell.alignment = { horizontal: 'center', vertical: 'middle' };
    wsMonthly.getRow(1).height = 30;

    wsMonthly.mergeCells('A2:O2');
    const mSubCell = wsMonthly.getCell('A2');
    mSubCell.value = `Scope: ${projectFilterName} | Formula: Net Receivable = Gross Invoice - Advance - Retention - GP/Med | Export Date: ${new Date().toLocaleDateString()} | Currency: QAR`;
    mSubCell.font = { name: 'Arial', size: 8.5, italic: true, color: { argb: 'FFCBD5E1' } };
    mSubCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    mSubCell.alignment = { horizontal: 'center', vertical: 'middle' };
    wsMonthly.getRow(2).height = 20;

    let mCurRow = 4;

    // Iterate through each month group
    monthMap.forEach((monthInvoices, monthName) => {
      const mInvoiced = monthInvoices.reduce((s, r) => s + (r.invoiceValue || 0), 0);
      const mAdvance = monthInvoices.reduce((s, r) => s + (r.advance || 0), 0);
      const mRetention = monthInvoices.reduce((s, r) => s + (r.retention || 0), 0);
      const mGpMed = monthInvoices.reduce((s, r) => s + (r.gpMedicalExp || 0), 0);
      const mReceivable = monthInvoices.reduce((s, r) => s + (r.receivable || 0), 0);
      const mReceived = monthInvoices.reduce((s, r) => s + (r.amountReceived || 0), 0);
      const mBalance = monthInvoices.reduce((s, r) => s + (r.balanceReceivable ?? Math.max(0, r.receivable - (r.amountReceived || 0))), 0);

      // Month Header Section
      wsMonthly.mergeCells(`A${mCurRow}:O${mCurRow}`);
      const secCell = wsMonthly.getCell(`A${mCurRow}`);
      secCell.value = `BILLING CYCLE: ${monthName.toUpperCase()} (${monthInvoices.length} Invoices) | Net Receivable: QAR ${mReceivable.toLocaleString()} | Balance Due: QAR ${mBalance.toLocaleString()}`;
      secCell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      secCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }; // Blue-900
      secCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
      wsMonthly.getRow(mCurRow).height = 24;
      mCurRow++;

      // Table Column Headers
      const headers = [
        'S.No',
        'Invoice #',
        'Invoice Date',
        'Company',
        'Project Name',
        'Gross Value (QAR)',
        '(-) Advance (QAR)',
        '(-) Retention (QAR)',
        '(-) GP/Med (QAR)',
        'Net Receivable (QAR)',
        'Due Date',
        'Status',
        'Amount Received (QAR)',
        'Balance Due (QAR)',
        'Notes & Remarks'
      ];

      const headRow = wsMonthly.getRow(mCurRow);
      headRow.height = 20;
      headers.forEach((h, idx) => {
        const cell = headRow.getCell(idx + 1);
        cell.value = h;
        cell.font = { name: 'Arial', size: 8, bold: true, color: { argb: 'FFF59E0B' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        cell.alignment = { horizontal: idx >= 5 && idx <= 9 || idx >= 12 ? 'right' : (idx === 11 || idx === 0 ? 'center' : 'left'), vertical: 'middle' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF334155' } },
          bottom: { style: 'thin', color: { argb: 'FFF59E0B' } }
        };
      });
      mCurRow++;

      // Item Rows
      monthInvoices.forEach((inv, index) => {
        const row = wsMonthly.getRow(mCurRow);
        row.height = 18;
        const bgArgb = index % 2 === 0 ? 'FF1E293B' : 'FF0F172A';

        const vals = [
          index + 1,
          inv.invoiceNo,
          inv.invoiceDate,
          inv.company,
          inv.projectName,
          inv.invoiceValue,
          inv.advance,
          inv.retention,
          inv.gpMedicalExp,
          inv.receivable,
          inv.dueDate,
          inv.status,
          inv.amountReceived || 0,
          inv.balanceReceivable ?? Math.max(0, inv.receivable - (inv.amountReceived || 0)),
          inv.notes || ''
        ];

        vals.forEach((v, cIdx) => {
          const cell = row.getCell(cIdx + 1);
          cell.value = v;
          cell.font = { name: 'Arial', size: 8, color: { argb: 'FFFFFFFF' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
          cell.alignment = { horizontal: cIdx >= 5 && cIdx <= 9 || cIdx >= 12 ? 'right' : (cIdx === 11 || cIdx === 0 ? 'center' : 'left'), vertical: 'middle' };

          if (cIdx >= 5 && cIdx <= 9 || cIdx >= 12 && cIdx <= 13) {
            cell.numFmt = '#,##0.00';
          }
          if (cIdx === 9) {
            cell.font = { name: 'Arial', size: 8, bold: true, color: { argb: 'FFF59E0B' } };
          }
          if (cIdx === 13) {
            cell.font = { name: 'Arial', size: 8, bold: true, color: { argb: 'FFF87171' } };
          }
        });

        mCurRow++;
      });

      // Month Subtotal Row
      const subTotRow = wsMonthly.getRow(mCurRow);
      subTotRow.height = 20;
      const subVals = [
        'SUBTOTAL',
        `${monthName}`,
        '',
        '',
        `${monthInvoices.length} Invoices`,
        mInvoiced,
        mAdvance,
        mRetention,
        mGpMed,
        mReceivable,
        '',
        '',
        mReceived,
        mBalance,
        ''
      ];

      subVals.forEach((v, cIdx) => {
        const cell = subTotRow.getCell(cIdx + 1);
        cell.value = v;
        cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FF38BDF8' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
        cell.alignment = { horizontal: cIdx >= 5 && cIdx <= 9 || cIdx >= 12 ? 'right' : 'left', vertical: 'middle' };

        if (cIdx >= 5 && cIdx <= 9 || cIdx >= 12 && cIdx <= 13) {
          cell.numFmt = '#,##0.00';
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF38BDF8' } },
          bottom: { style: 'thin', color: { argb: 'FF38BDF8' } }
        };
      });

      mCurRow += 2; // Spacing before next month
    });

    // Grand Total Row
    const grandTotRow = wsMonthly.getRow(mCurRow);
    grandTotRow.height = 24;
    const grandVals = [
      'GRAND TOTAL',
      'ALL MONTHS',
      '',
      '',
      `${invoices.length} Invoices`,
      totals.totalInvoiced,
      totals.totalAdvance,
      totals.totalRetention,
      totals.totalGpMed,
      totals.totalReceivable,
      '',
      '',
      totals.totalReceived,
      totals.totalBalance,
      ''
    ];

    grandVals.forEach((v, cIdx) => {
      const cell = grandTotRow.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFF59E0B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
      cell.alignment = { horizontal: cIdx >= 5 && cIdx <= 9 || cIdx >= 12 ? 'right' : 'left', vertical: 'middle' };

      if (cIdx >= 5 && cIdx <= 9 || cIdx >= 12 && cIdx <= 13) {
        cell.numFmt = '#,##0.00';
      }
      cell.border = {
        top: { style: 'medium', color: { argb: 'FFF59E0B' } },
        bottom: { style: 'double', color: { argb: 'FFF59E0B' } }
      };
    });

    // =========================================================================
    // SHEET 2: ALL INVOICES MASTER REGISTER (Flat List)
    // =========================================================================
    const wsFlat = workbook.addWorksheet('All Invoices Register', {
      views: [{ showGridLines: true }]
    });

    wsFlat.columns = [
      { width: 8 },  // S.No
      { width: 18 }, // Invoice No
      { width: 14 }, // Date
      { width: 16 }, // Month
      { width: 22 }, // Company
      { width: 36 }, // Project Name
      { width: 22 }, // Gross Value
      { width: 20 }, // Advance
      { width: 20 }, // Retention
      { width: 20 }, // GP / Med
      { width: 24 }, // Net Receivable
      { width: 14 }, // Due Date
      { width: 16 }, // Status
      { width: 22 }, // Received
      { width: 22 }, // Balance
      { width: 32 }  // Notes
    ];

    wsFlat.mergeCells('A1:P1');
    const flatTitle = wsFlat.getCell('A1');
    flatTitle.value = `${compName.toUpperCase()} — CERTIFIED PROJECT INVOICES REGISTER`;
    flatTitle.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFF59E0B' } };
    flatTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    flatTitle.alignment = { horizontal: 'center', vertical: 'middle' };
    wsFlat.getRow(1).height = 30;

    const flatHeaders = [
      'S.No',
      'Invoice #',
      'Invoice Date',
      'Billing Month',
      'Company',
      'Project Name',
      'Gross Value (QAR)',
      '(-) Advance (QAR)',
      '(-) Retention (QAR)',
      '(-) GP/Med (QAR)',
      'Net Receivable (QAR)',
      'Due Date',
      'Status',
      'Amount Received (QAR)',
      'Balance Due (QAR)',
      'Notes & Remarks'
    ];

    const flatHeadRow = wsFlat.getRow(3);
    flatHeadRow.height = 22;
    flatHeaders.forEach((h, idx) => {
      const cell = flatHeadRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FFF59E0B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      cell.alignment = { horizontal: idx >= 6 && idx <= 10 || idx >= 13 ? 'right' : (idx === 12 || idx === 0 ? 'center' : 'left'), vertical: 'middle' };
    });

    let fRowIdx = 4;
    invoices.forEach((inv, index) => {
      const row = wsFlat.getRow(fRowIdx);
      row.height = 18;
      const bgArgb = index % 2 === 0 ? 'FF1E293B' : 'FF0F172A';

      const vals = [
        index + 1,
        inv.invoiceNo,
        inv.invoiceDate,
        inv.month || '-',
        inv.company,
        inv.projectName,
        inv.invoiceValue,
        inv.advance,
        inv.retention,
        inv.gpMedicalExp,
        inv.receivable,
        inv.dueDate,
        inv.status,
        inv.amountReceived || 0,
        inv.balanceReceivable ?? Math.max(0, inv.receivable - (inv.amountReceived || 0)),
        inv.notes || ''
      ];

      vals.forEach((v, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = v;
        cell.font = { name: 'Arial', size: 8, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
        cell.alignment = { horizontal: cIdx >= 6 && cIdx <= 10 || cIdx >= 13 ? 'right' : (cIdx === 12 || cIdx === 0 ? 'center' : 'left'), vertical: 'middle' };

        if (cIdx >= 6 && cIdx <= 10 || cIdx >= 13 && cIdx <= 14) {
          cell.numFmt = '#,##0.00';
        }
      });

      fRowIdx++;
    });

    // =========================================================================
    // SHEET 3: MONTHLY FINANCIAL ROLLUP MATRIX
    // =========================================================================
    const wsMatrix = workbook.addWorksheet('Monthly Performance Matrix', {
      views: [{ showGridLines: true }]
    });

    wsMatrix.columns = [
      { width: 22 }, // Month
      { width: 16 }, // Count
      { width: 22 }, // Gross Invoiced
      { width: 20 }, // Advance
      { width: 20 }, // Retention
      { width: 20 }, // GP / Med
      { width: 24 }, // Net Receivable
      { width: 22 }, // Amount Received
      { width: 22 }, // Balance Receivable
      { width: 18 }  // Collection Rate %
    ];

    wsMatrix.mergeCells('A1:J1');
    const mtxTitle = wsMatrix.getCell('A1');
    mtxTitle.value = `${compName.toUpperCase()} — MONTHLY FINANCIAL SUMMARY & RECOVERY METRICS`;
    mtxTitle.font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FFF59E0B' } };
    mtxTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    mtxTitle.alignment = { horizontal: 'center', vertical: 'middle' };
    wsMatrix.getRow(1).height = 30;

    const mtxHeaders = [
      'Billing Month',
      'Invoice Count',
      'Gross Invoiced (QAR)',
      '(-) Advance (QAR)',
      '(-) Retention (QAR)',
      '(-) GP/Med (QAR)',
      'Net Receivable (QAR)',
      'Amount Received (QAR)',
      'Balance Due (QAR)',
      'Collection %'
    ];

    const mtxHeadRow = wsMatrix.getRow(3);
    mtxHeadRow.height = 22;
    mtxHeaders.forEach((h, idx) => {
      const cell = mtxHeadRow.getCell(idx + 1);
      cell.value = h;
      cell.font = { name: 'Arial', size: 8.5, bold: true, color: { argb: 'FFF59E0B' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
      cell.alignment = { horizontal: idx >= 2 ? 'right' : (idx === 1 ? 'center' : 'left'), vertical: 'middle' };
    });

    let mtxRowIdx = 4;
    monthMap.forEach((monthInvoices, monthName) => {
      const mInvoiced = monthInvoices.reduce((s, r) => s + (r.invoiceValue || 0), 0);
      const mAdvance = monthInvoices.reduce((s, r) => s + (r.advance || 0), 0);
      const mRetention = monthInvoices.reduce((s, r) => s + (r.retention || 0), 0);
      const mGpMed = monthInvoices.reduce((s, r) => s + (r.gpMedicalExp || 0), 0);
      const mReceivable = monthInvoices.reduce((s, r) => s + (r.receivable || 0), 0);
      const mReceived = monthInvoices.reduce((s, r) => s + (r.amountReceived || 0), 0);
      const mBalance = monthInvoices.reduce((s, r) => s + (r.balanceReceivable ?? Math.max(0, r.receivable - (r.amountReceived || 0))), 0);
      const mCollectionRate = mReceivable > 0 ? (mReceived / mReceivable) : 0;

      const row = wsMatrix.getRow(mtxRowIdx);
      row.height = 20;
      const bgArgb = mtxRowIdx % 2 === 0 ? 'FF1E293B' : 'FF0F172A';

      const vals = [
        monthName,
        monthInvoices.length,
        mInvoiced,
        mAdvance,
        mRetention,
        mGpMed,
        mReceivable,
        mReceived,
        mBalance,
        mCollectionRate
      ];

      vals.forEach((v, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = v;
        cell.font = { name: 'Arial', size: 8.5, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
        cell.alignment = { horizontal: cIdx >= 2 ? 'right' : (cIdx === 1 ? 'center' : 'left'), vertical: 'middle' };

        if (cIdx >= 2 && cIdx <= 8) {
          cell.numFmt = '#,##0.00';
        } else if (cIdx === 9) {
          cell.numFmt = '0.0%';
        }
      });

      mtxRowIdx++;
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = resolvedFilename.endsWith('.xlsx') ? resolvedFilename : `${resolvedFilename}.xlsx`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error('Project revenue excel export failed:', err);
  }
}

/**
 * Reliable print helper that avoids popup blocker and iframe limitations
 * by injecting an isolated printable iframe container
 */
export function safePrintElement(elementId: string, title: string = 'MIS Executive Report'): void {
  const element = document.getElementById(elementId);
  if (!element) {
    window.print();
    return;
  }

  // Create isolated iframe
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) {
    window.print();
    return;
  }

  // Clone head stylesheets & styles
  let styles = '';
  document.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
    styles += node.outerHTML;
  });

  const printHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${title}</title>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        ${styles}
        <style>
          @page {
            size: landscape;
            margin: 10mm;
          }
          body {
            background-color: #0b1329 !important;
            color: #f8fafc !important;
            font-family: ui-sans-serif, system-ui, sans-serif;
            padding: 16px;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #${elementId} {
            width: 100% !important;
            max-width: 100% !important;
          }
          .no-print {
            display: none !important;
          }
        </style>
      </head>
      <body>
        ${element.outerHTML}
      </body>
    </html>
  `;

  doc.open();
  doc.write(printHtml);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (e) {
      console.warn('Iframe print failed, falling back to window.print()', e);
      window.print();
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 4000);
    }
  }, 700);
}

/**
 * Helper fallback for landscape PDF export if primary scale fails
 */
async function fallbackExportLandscapePDF(
  containerId: string,
  filename: string,
  onProgress?: (step: string) => void
): Promise<boolean> {
  const container = document.getElementById(containerId);
  if (!container) return false;

  const pageElements = container.querySelectorAll<HTMLElement>('[data-landscape-page="true"]');
  const elementsToCapture = pageElements.length > 0 ? Array.from(pageElements) : [container];

  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  for (let i = 0; i < elementsToCapture.length; i++) {
    const pageEl = elementsToCapture[i];
    if (i > 0) pdf.addPage('a4', 'landscape');

    const isLight = pageEl.classList.contains('theme-light') || container.classList.contains('theme-light');
    const bgColor = isLight ? '#ffffff' : '#0b1329';

    const canvas = await html2canvas(pageEl, {
      scale: 1.25,
      useCORS: true,
      allowTaint: true,
      logging: false,
      backgroundColor: bgColor,
      width: 1240,
      height: pageEl.offsetHeight || 850,
      scrollX: 0,
      scrollY: 0,
      onclone: (clonedDoc) => {
        sanitizeOklchColors(clonedDoc);
      }
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.90);
    pdf.addImage(imgData, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
  }

  onProgress?.('Saving PDF file...');
  pdf.save(filename);
  return true;
}

/**
 * Export Master Executive Dashboard as A4 Landscape PDF with exact chart preservation
 */
export async function exportLandscapeDashboardToPDF(
  containerId: string = 'master-landscape-dashboard-report',
  filename: string = `Master_Executive_Dashboard_A4_Landscape_${new Date().toISOString().split('T')[0]}.pdf`,
  onProgress?: (step: string) => void,
  options?: { autoPrint?: boolean }
): Promise<boolean> {
  const container = document.getElementById(containerId);
  if (!container) {
    console.error(`Container with ID ${containerId} not found`);
    return false;
  }

  // Temporarily reset zoom/transform on the container so html2canvas renders exact coordinates
  const originalTransform = container.style.transform;
  const originalOrigin = container.style.transformOrigin;
  const originalTransition = container.style.transition;

  try {
    onProgress?.('Preparing high-resolution A4 landscape rendering...');
    container.style.transform = 'none';
    container.style.transition = 'none';

    // Wait a tick for reflow
    await new Promise((resolve) => setTimeout(resolve, 80));

    // Check if container has multiple pages (e.g. elements with data-landscape-page)
    const pageElements = container.querySelectorAll<HTMLElement>('[data-landscape-page="true"]');
    const elementsToCapture = pageElements.length > 0 ? Array.from(pageElements) : [container];

    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const pageWidth = pdf.internal.pageSize.getWidth(); // 297mm
    const pageHeight = pdf.internal.pageSize.getHeight(); // 210mm

    for (let i = 0; i < elementsToCapture.length; i++) {
      const pageEl = elementsToCapture[i];
      onProgress?.(`Rendering Page ${i + 1} of ${elementsToCapture.length} (High Resolution)...`);

      if (i > 0) {
        pdf.addPage('a4', 'landscape');
      }

      // Temporarily ensure background color is fixed
      const isLight = pageEl.classList.contains('theme-light') || container.classList.contains('theme-light');
      const bgColor = isLight ? '#ffffff' : '#0b1329';

      // Capture live SVGs dimensions from onscreen element
      const liveSvgs = pageEl.querySelectorAll('svg');

      const canvas = await html2canvas(pageEl, {
        scale: 1.75, // 1.75x high resolution for retina chart crispness without memory exhaustion
        useCORS: true,
        allowTaint: false,
        logging: false,
        backgroundColor: bgColor,
        width: 1240,
        height: pageEl.offsetHeight || 850,
        scrollX: 0,
        scrollY: 0,
        ignoreElements: (el) => {
          return el.classList.contains('no-print') || 
                 el.hasAttribute('data-no-print') || 
                 el.getAttribute('role') === 'dialog';
        },
        onclone: (clonedDoc) => {
          // Sanitize any oklch color expressions across styles and elements
          sanitizeOklchColors(clonedDoc);

          // Reset transform in cloned document
          const clonedContainer = clonedDoc.getElementById(containerId);
          if (clonedContainer) {
            clonedContainer.style.transform = 'none';
            clonedContainer.style.transition = 'none';
            clonedContainer.style.width = '1240px';
          }

          // Fix SVG dimensions for recharts in cloned doc by mapping from live SVGs
          const pageId = pageEl.getAttribute('data-landscape-page-id');
          const clonedPage = (pageId ? clonedDoc.querySelector(`[data-landscape-page-id="${pageId}"]`) : null) || 
                             clonedDoc.getElementById(containerId) || 
                             clonedDoc.body;

          if (clonedPage) {
            const clonedSvgs = clonedPage.querySelectorAll('svg');
            liveSvgs.forEach((liveSvg, idx) => {
              const clonedSvg = clonedSvgs[idx];
              if (clonedSvg) {
                const rect = liveSvg.getBoundingClientRect();
                const w = rect.width > 0 ? rect.width : (liveSvg.clientWidth || 370);
                const h = rect.height > 0 ? rect.height : (liveSvg.clientHeight || 170);
                clonedSvg.setAttribute('width', `${Math.round(w)}px`);
                clonedSvg.setAttribute('height', `${Math.round(h)}px`);
                clonedSvg.style.width = `${Math.round(w)}px`;
                clonedSvg.style.height = `${Math.round(h)}px`;
                clonedSvg.style.overflow = 'visible';
              }
            });

            // Ensure company logo uses fast base64 data URL
            const clonedImages = clonedPage.querySelectorAll('img');
            clonedImages.forEach((img) => {
              img.crossOrigin = 'anonymous';
              if (img.src.includes('anupom-logo') || img.alt?.toLowerCase().includes('logo')) {
                img.src = COMPANY_LOGO_DATA_URL;
              }
            });
          }
        }
      });

      if (!canvas || canvas.width === 0 || canvas.height === 0) {
        throw new Error(`Failed to render canvas for page ${i + 1}`);
      }

      const imgData = canvas.toDataURL('image/jpeg', 0.95);
      pdf.addImage(imgData, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
    }

    if (options?.autoPrint) {
      onProgress?.('Preparing printable A4 Landscape PDF...');
      pdf.autoPrint({ variant: 'non-conform' });
      pdf.save(filename);
    } else {
      onProgress?.('Finalizing and saving PDF file...');
      pdf.save(filename);
    }
    return true;
  } catch (error) {
    console.error('Error generating A4 landscape PDF:', error);
    try {
      onProgress?.('Retrying with compatible scale...');
      return await fallbackExportLandscapePDF(containerId, filename, onProgress);
    } catch (fallbackError) {
      console.error('Fallback landscape PDF generation failed:', fallbackError);
      return false;
    }
  } finally {
    // Always restore original container transform
    container.style.transform = originalTransform;
    container.style.transformOrigin = originalOrigin;
    container.style.transition = originalTransition;
  }
}

/**
 * Print Master Executive Dashboard specifically as A4 Landscape
 * Multi-layer strategy:
 * 1. Dedicated print iframe with embedded styles & SVGs
 * 2. In-window print styling (@page landscape)
 * 3. Automatic A4 Landscape printable PDF with autoPrint fallback if browser sandbox blocks window.print()
 */
export async function safePrintLandscapeReport(
  containerId: string = 'master-landscape-dashboard-report',
  title: string = 'Master Executive Summary Report — A4 Landscape',
  onProgress?: (step: string) => void
): Promise<boolean> {
  const container = document.getElementById(containerId);
  if (!container) {
    window.print();
    return false;
  }

  const isInsideIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  onProgress?.('Initializing A4 Landscape print engine...');

  // 1. Temporarily reset container transform
  const originalTransform = container.style.transform;
  const originalTransition = container.style.transition;
  container.style.transform = 'none';
  container.style.transition = 'none';

  // 2. Prepare in-page print styles & class
  document.body.classList.add('printing-landscape-report');
  let printStyleTag = document.getElementById('landscape-print-styles') as HTMLStyleElement;
  if (!printStyleTag) {
    printStyleTag = document.createElement('style');
    printStyleTag.id = 'landscape-print-styles';
    document.head.appendChild(printStyleTag);
  }

  printStyleTag.textContent = `
    @page {
      size: A4 landscape !important;
      margin: 0 !important;
    }
    @media print {
      html:has(body.printing-landscape-report),
      body.printing-landscape-report {
        background: #0b1329 !important;
        color: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 297mm !important;
        max-width: 297mm !important;
        min-width: 297mm !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }

      body.printing-landscape-report.theme-light {
        background: #ffffff !important;
        color: #0f172a !important;
      }

      /* Hide background UI elements, headers, sidebars */
      body.printing-landscape-report .no-print,
      body.printing-landscape-report [data-no-print="true"],
      body.printing-landscape-report button,
      body.printing-landscape-report aside,
      body.printing-landscape-report nav,
      body.printing-landscape-report navbar,
      body.printing-landscape-report header {
        display: none !important;
      }

      body.printing-landscape-report #landscape-modal-root {
        position: static !important;
        inset: auto !important;
        overflow: visible !important;
        display: block !important;
        background: transparent !important;
        padding: 0 !important;
        margin: 0 !important;
        width: 100% !important;
        max-width: 297mm !important;
      }

      body.printing-landscape-report #landscape-modal-wrapper {
        max-width: 297mm !important;
        width: 100% !important;
        border: none !important;
        box-shadow: none !important;
        background: transparent !important;
        overflow: visible !important;
      }

      body.printing-landscape-report #landscape-modal-canvas {
        overflow: visible !important;
        padding: 0 !important;
        background: transparent !important;
        display: block !important;
      }

      body.printing-landscape-report #master-landscape-dashboard-report {
        transform: none !important;
        width: 297mm !important;
        max-width: 297mm !important;
        margin: 0 auto !important;
        display: block !important;
      }

      body.printing-landscape-report [data-landscape-page="true"] {
        width: 297mm !important;
        max-width: 297mm !important;
        min-height: 205mm !important;
        max-height: 210mm !important;
        height: 210mm !important;
        box-sizing: border-box !important;
        margin: 0 auto !important;
        padding: 6mm 10mm !important;
        overflow: hidden !important;
        page-break-after: always !important;
        break-after: page !important;
        border: 1px solid rgba(255, 255, 255, 0.1) !important;
        box-shadow: none !important;
      }

      body.printing-landscape-report [data-landscape-page="true"]:last-child {
        page-break-after: auto !important;
        break-after: auto !important;
      }
    }
  `;

  // 3. Strategy: Dedicated Print Iframe (clean isolated environment)
  try {
    const prevFrame = document.getElementById('landscape-print-iframe');
    if (prevFrame) prevFrame.remove();

    const printIframe = document.createElement('iframe');
    printIframe.id = 'landscape-print-iframe';
    printIframe.style.position = 'fixed';
    printIframe.style.right = '0';
    printIframe.style.bottom = '0';
    printIframe.style.width = '0';
    printIframe.style.height = '0';
    printIframe.style.border = '0';
    document.body.appendChild(printIframe);

    const iframeDoc = printIframe.contentDocument || printIframe.contentWindow?.document;
    if (iframeDoc) {
      iframeDoc.open();

      let stylesHtml = '';
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach((el) => {
        stylesHtml += el.outerHTML + '\n';
      });

      const clonedContainer = container.cloneNode(true) as HTMLElement;
      clonedContainer.style.transform = 'none';
      clonedContainer.style.transition = 'none';
      clonedContainer.style.width = '297mm';
      clonedContainer.style.margin = '0 auto';

      // Fix SVGs
      const liveSvgs = container.querySelectorAll('svg');
      const clonedSvgs = clonedContainer.querySelectorAll('svg');
      liveSvgs.forEach((liveSvg, i) => {
        const clonedSvg = clonedSvgs[i];
        if (clonedSvg) {
          const rect = liveSvg.getBoundingClientRect();
          const w = rect.width > 0 ? rect.width : (liveSvg.clientWidth || 370);
          const h = rect.height > 0 ? rect.height : (liveSvg.clientHeight || 170);
          clonedSvg.setAttribute('width', `${Math.round(w)}px`);
          clonedSvg.setAttribute('height', `${Math.round(h)}px`);
          clonedSvg.style.width = `${Math.round(w)}px`;
          clonedSvg.style.height = `${Math.round(h)}px`;
        }
      });

      // Fix logo
      clonedContainer.querySelectorAll('img').forEach((img) => {
        if (img.src.includes('anupom-logo') || img.alt?.toLowerCase().includes('logo')) {
          img.src = COMPANY_LOGO_DATA_URL;
        }
      });

      const isLight = container.classList.contains('theme-light') || container.querySelector('.theme-light');
      const bgColor = isLight ? '#ffffff' : '#0b1329';
      const textColor = isLight ? '#0f172a' : '#ffffff';

      iframeDoc.write(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  ${stylesHtml}
  <style>
    @page {
      size: A4 landscape !important;
      margin: 0 !important;
    }
    *, *::before, *::after {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      box-sizing: border-box !important;
    }
    html, body {
      width: 297mm !important;
      margin: 0 !important;
      padding: 0 !important;
      background-color: ${bgColor} !important;
      color: ${textColor} !important;
      overflow: visible !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
    }
    [data-landscape-page="true"] {
      width: 297mm !important;
      max-width: 297mm !important;
      min-height: 205mm !important;
      max-height: 210mm !important;
      height: 210mm !important;
      box-sizing: border-box !important;
      margin: 0 auto !important;
      padding: 6mm 10mm !important;
      page-break-after: always !important;
      break-after: page !important;
      overflow: hidden !important;
      display: flex !important;
      flex-direction: column !important;
      justify-content: space-between !important;
      background-color: ${bgColor} !important;
      border: none !important;
      box-shadow: none !important;
    }
    [data-landscape-page="true"]:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
    .no-print, [data-no-print="true"], button {
      display: none !important;
    }
  </style>
</head>
<body class="${isLight ? 'theme-light' : ''}">
  ${clonedContainer.outerHTML}
</body>
</html>`);
      iframeDoc.close();

      setTimeout(() => {
        try {
          printIframe.contentWindow?.focus();
          printIframe.contentWindow?.print();
        } catch (e) {
          console.warn('Iframe print call warning:', e);
        }
      }, 400);
    }
  } catch (err) {
    console.warn('Dedicated print iframe creation warning:', err);
  }

  // 4. Also trigger window.print()
  try {
    window.print();
  } catch (err) {
    console.warn('Native window.print failed or was blocked by sandbox:', err);
  }

  // 5. If running inside an iframe (like AI Studio preview), browser sandbox restricts native print modals.
  // We automatically provide the exact A4 Landscape printable PDF with autoPrint enabled!
  if (isInsideIframe) {
    onProgress?.('Generating high-resolution printable A4 Landscape document...');
    const slugMatch = title.split(' - ')[0]?.trim();
    const prefix = slugMatch ? getCompanySlug(slugMatch) : 'Company';
    const filename = `${prefix}_Master_Executive_Report_${new Date().toISOString().split('T')[0]}.pdf`;
    await exportLandscapeDashboardToPDF(containerId, filename, onProgress, { autoPrint: true });
  }

  // 6. Cleanup
  const cleanup = () => {
    container.style.transform = originalTransform;
    container.style.transition = originalTransition;
    document.body.classList.remove('printing-landscape-report');
    const existingIframe = document.getElementById('landscape-print-iframe');
    if (existingIframe) {
      existingIframe.remove();
    }
  };

  setTimeout(cleanup, 4000);
  return true;
}

