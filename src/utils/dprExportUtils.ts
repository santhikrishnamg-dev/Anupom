import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DailyProgressReportRecord, DPRParsedExcelData } from '../types';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from './companyBrandSync';

/**
 * Generates and downloads a pre-formatted Excel template for DPR date-wise and monthly uploads
 */
export async function downloadDPRTemplateExcel(companyName?: string): Promise<void> {
  const displayCompany = (companyName || DEFAULT_COMPANY_NAME_EN).trim();
  const displayUpper = displayCompany.toUpperCase();
  const slug = getCompanySlug(displayCompany);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${displayCompany} HRMIS`;
  workbook.created = new Date();

  // -------------------------------------------------------------
  // SHEET 1: Date-Wise Daily Site Log Format (Row-by-Row Date Wise)
  // -------------------------------------------------------------
  const dateWiseSheet = workbook.addWorksheet('Date-Wise Daily Log', {
    views: [{ showGridLines: true }],
    properties: { defaultRowHeight: 20 }
  });

  // Header Banner
  dateWiseSheet.mergeCells('A1:J1');
  const h1 = dateWiseSheet.getCell('A1');
  h1.value = `${displayUpper} - DAILY PROGRESS & MATERIAL CONSUMPTION (DATE-WISE LOG TEMPLATE)`;
  h1.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  h1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  h1.alignment = { vertical: 'middle', horizontal: 'center' };
  dateWiseSheet.getRow(1).height = 26;

  dateWiseSheet.mergeCells('A2:J2');
  const h2 = dateWiseSheet.getCell('A2');
  h2.value = 'INSTRUCTIONS: Enter daily site accomplishments row by row. Set Type to "Activity" or "Material". Dates can be YYYY-MM-DD or Day (1-31).';
  h2.font = { italic: true, size: 9, color: { argb: 'FFCBD5E1' } };
  h2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  h2.alignment = { vertical: 'middle', horizontal: 'center' };
  dateWiseSheet.getRow(2).height = 20;

  const logHeaders = [
    'Date (YYYY-MM-DD)',
    'Day (1-31)',
    'Type (Activity / Material)',
    'Item Description',
    'Unit',
    'Daily Quantity',
    'Workers On Site',
    'Staff On Site',
    'Weather / Temp',
    'Daily Remarks / Area'
  ];

  const headerRow = dateWiseSheet.getRow(4);
  headerRow.values = logHeaders;
  headerRow.height = 24;
  headerRow.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
  headerRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }; // Blue-900
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } }
    };
  });

  // Sample Rows for Date-Wise Template
  const sampleLogData = [
    ['2026-08-01', 1, 'Activity', 'Surface Preparation / 1st Coat', 'SQM', 450, 48, 6, 'Sunny 42°C', 'Sector 4 Pipe Rack Level 1'],
    ['2026-08-01', 1, 'Activity', 'Masonry & Fireproofing Plaster', 'SQM', 180, 48, 6, 'Sunny 42°C', 'Substation Building East Wall'],
    ['2026-08-01', 1, 'Material', 'PY-241', 'Bags', 35, 48, 6, 'Sunny 42°C', 'Batch #B-998 applied'],
    ['2026-08-01', 1, 'Material', 'PY-40', 'Bags', 15, 48, 6, 'Sunny 42°C', 'Coating application'],
    ['2026-08-02', 2, 'Activity', 'Surface Preparation / 1st Coat', 'SQM', 520, 50, 6, 'Clear 43°C', 'Sector 4 Pipe Rack Level 2'],
    ['2026-08-02', 2, 'Activity', 'Top Coat & Touch-up', 'SQM', 210, 50, 6, 'Clear 43°C', 'Flange joint fireproofing'],
    ['2026-08-02', 2, 'Material', 'PY-241', 'Bags', 40, 50, 6, 'Clear 43°C', 'Structural steel coating'],
    ['2026-08-02', 2, 'Material', 'PIN (Studs)', 'Nos', 250, 50, 6, 'Clear 43°C', 'Pin welding on columns'],
    ['2026-08-03', 3, 'Activity', 'Surface Preparation / 1st Coat', 'SQM', 480, 52, 7, 'Hot & Humid 44°C', 'Pipe bridge cross beams'],
    ['2026-08-03', 3, 'Material', 'PY-241', 'Bags', 38, 52, 7, 'Hot & Humid 44°C', 'Batch #B-999'],
  ];

  sampleLogData.forEach((row, idx) => {
    const r = dateWiseSheet.getRow(5 + idx);
    r.values = row;
    r.height = 20;
    r.alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(4).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    r.getCell(10).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    r.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
    });
  });

  dateWiseSheet.getColumn(1).width = 18; // Date
  dateWiseSheet.getColumn(2).width = 12; // Day
  dateWiseSheet.getColumn(3).width = 16; // Type
  dateWiseSheet.getColumn(4).width = 32; // Item Name
  dateWiseSheet.getColumn(5).width = 10; // Unit
  dateWiseSheet.getColumn(6).width = 16; // Qty
  dateWiseSheet.getColumn(7).width = 16; // Workers
  dateWiseSheet.getColumn(8).width = 14; // Staff
  dateWiseSheet.getColumn(9).width = 18; // Weather
  dateWiseSheet.getColumn(10).width = 35; // Remarks

  // -------------------------------------------------------------
  // SHEET 2: Monthly Progress Matrix Template (Horizontal 1..31)
  // -------------------------------------------------------------
  const matrixSheet = workbook.addWorksheet('Monthly Progress Matrix', {
    views: [{ showGridLines: true }],
    properties: { defaultRowHeight: 20 }
  });

  matrixSheet.mergeCells('A1:AJ1');
  const mh1 = matrixSheet.getCell('A1');
  mh1.value = `${displayUpper} - MONTHLY PROGRESS & MATERIAL CONSUMPTION MATRIX (31-DAY TEMPLATE)`;
  mh1.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
  mh1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  mh1.alignment = { vertical: 'middle', horizontal: 'center' };
  matrixSheet.getRow(1).height = 26;

  const matMatrixHeaders = ['Type', 'Item Description', 'Unit', 'Opening / Prev Month', 'Received / Target Scope'];
  for (let d = 1; d <= 31; d++) {
    matMatrixHeaders.push(`Day ${d}`);
  }

  const matMRow = matrixSheet.getRow(3);
  matMRow.values = matMatrixHeaders;
  matMRow.height = 22;
  matMRow.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
  matMRow.alignment = { vertical: 'middle', horizontal: 'center' };
  matMRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } }; // Emerald-700
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } }
    };
  });

  const sampleMatrixRows = [
    ['Activity', 'Surface Preparation / 1st Coat', 'SQM', 10463.85, 25000, 450, 520, 480, 510, 530, 490, 0, 520, 540, 510, 530, 520, 500, 0, 550, 530, 540, 560, 520, 510, 0, 530, 550, 520, 540, 560, 530],
    ['Activity', 'Masonry & Fireproofing Plaster', 'SQM', 4520.00, 12000, 180, 200, 190, 210, 185, 195, 0, 210, 220, 200, 205, 215, 200, 0, 220, 210, 230, 225, 210, 205, 0, 215, 225, 210, 220, 230, 215],
    ['Activity', '2nd Coat & Final Inspection', 'SQM', 3200.00, 10000, 120, 140, 130, 150, 140, 135, 0, 160, 170, 150, 165, 155, 140, 0, 175, 160, 180, 170, 165, 150, 0, 160, 175, 160, 170, 180, 165],
    ['Material', 'PY-241 (Fireproofing Plaster)', 'Bags', 150, 1200, 35, 40, 38, 42, 40, 36, 0, 42, 45, 40, 42, 43, 38, 0, 46, 42, 44, 45, 42, 39, 0, 43, 46, 42, 44, 45, 42],
    ['Material', 'PY-40 (Topcoat)', 'Bags', 80, 500, 15, 18, 16, 20, 18, 15, 0, 20, 22, 18, 20, 21, 17, 0, 22, 20, 24, 22, 20, 18, 0, 21, 23, 20, 22, 24, 21],
    ['Material', 'PIN (Studs)', 'Nos', 500, 5000, 250, 280, 260, 300, 270, 250, 0, 290, 310, 280, 300, 310, 270, 0, 320, 300, 330, 310, 290, 260, 0, 300, 320, 290, 310, 330, 300],
    ['Material', 'WASHER', 'Nos', 500, 5000, 250, 280, 260, 300, 270, 250, 0, 290, 310, 280, 300, 310, 270, 0, 320, 300, 330, 310, 290, 260, 0, 300, 320, 290, 310, 330, 300],
  ];

  sampleMatrixRows.forEach((row, idx) => {
    const r = matrixSheet.getRow(4 + idx);
    r.values = row;
    r.height = 20;
    r.alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    r.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
    });
  });

  matrixSheet.getColumn(1).width = 14;
  matrixSheet.getColumn(2).width = 32;
  matrixSheet.getColumn(3).width = 10;
  matrixSheet.getColumn(4).width = 18;
  matrixSheet.getColumn(5).width = 22;
  for (let d = 6; d <= 36; d++) {
    matrixSheet.getColumn(d).width = 8;
  }

  // Generate buffer and trigger download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}_DPR_Upload_Template_DateWise_Matrix.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Parses uploaded Excel or CSV file to extract date-wise or matrix progress & materials data
 */
export async function parseDPRExcelFile(file: File): Promise<DPRParsedExcelData> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);

  const result: DPRParsedExcelData = {
    fileName: file.name,
    materials: [],
    activities: [],
    dailyAttendanceWorkers: {},
    dailyAttendanceStaff: {},
    weatherRemarks: {},
    dailyWorkNotes: {},
    totalRowsParsed: 0,
    recognizedDatesCount: 0
  };

  const matMap: Record<string, { material: string; unit: string; openingStock: number; received: number; daily: { [d: number]: number } }> = {};
  const actMap: Record<string, { activity: string; unit: string; untilPrevMonth: number; targetTotal: number; daily: { [d: number]: number } }> = {};

  // Check each sheet
  for (const worksheet of workbook.worksheets) {
    const rawJson: any[][] = [];
    worksheet.eachRow({ includeEmpty: true }, (row) => {
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      rawJson.push(values.map(v => {
        if (v === null || v === undefined) return '';
        if (v instanceof Date) return v.toISOString().slice(0, 10);
        if (typeof v === 'object' && v && 'result' in v) return (v as any).result ?? '';
        if (typeof v === 'object' && v && 'text' in v) return (v as any).text ?? '';
        return v;
      }));
    });

    if (!rawJson || rawJson.length < 2) continue;

    // Detect if Sheet is Date-Wise Log or Matrix
    let isDateWiseLog = false;
    let isMatrixSheet = false;
    let headerRowIdx = -1;

    for (let r = 0; r < Math.min(10, rawJson.length); r++) {
      const rowStr = rawJson[r].map(c => String(c).toLowerCase()).join(' ');
      if (rowStr.includes('date') && (rowStr.includes('activity') || rowStr.includes('material') || rowStr.includes('type') || rowStr.includes('item') || rowStr.includes('quantity'))) {
        isDateWiseLog = true;
        headerRowIdx = r;
        break;
      }
      if ((rowStr.includes('item') || rowStr.includes('description') || rowStr.includes('scope') || rowStr.includes('activity')) && (rowStr.includes('day 1') || rowStr.includes('1') || rowStr.includes('opening') || rowStr.includes('prev'))) {
        isMatrixSheet = true;
        headerRowIdx = r;
        break;
      }
    }

    if (isDateWiseLog && headerRowIdx >= 0) {
      const headers = rawJson[headerRowIdx].map(h => String(h).trim().toLowerCase());
      const dateCol = headers.findIndex(h => h.includes('date'));
      const dayCol = headers.findIndex(h => h === 'day' || h.includes('day ('));
      const typeCol = headers.findIndex(h => h.includes('type'));
      const itemCol = headers.findIndex(h => h.includes('item') || h.includes('description') || h.includes('activity') || h.includes('material'));
      const unitCol = headers.findIndex(h => h.includes('unit'));
      const qtyCol = headers.findIndex(h => h.includes('qty') || h.includes('quantity') || h.includes('progress') || h.includes('consumed') || h.includes('done'));
      const workersCol = headers.findIndex(h => h.includes('worker') || h.includes('manpower') || h.includes('labour'));
      const staffCol = headers.findIndex(h => h.includes('staff') || h.includes('engineer'));
      const weatherCol = headers.findIndex(h => h.includes('weather') || h.includes('temp'));
      const remarksCol = headers.findIndex(h => h.includes('remark') || h.includes('note') || h.includes('area') || h.includes('location'));

      for (let r = headerRowIdx + 1; r < rawJson.length; r++) {
        const row = rawJson[r];
        if (!row || row.length === 0) continue;

        let dayNum = 0;
        const dateVal = dateCol >= 0 ? row[dateCol] : '';
        const dayVal = dayCol >= 0 ? row[dayCol] : '';

        // Extract day number
        if (typeof dayVal === 'number' && dayVal >= 1 && dayVal <= 31) {
          dayNum = dayVal;
        } else if (typeof dayVal === 'string' && parseInt(dayVal, 10) >= 1 && parseInt(dayVal, 10) <= 31) {
          dayNum = parseInt(dayVal, 10);
        } else if (dateVal instanceof Date) {
          dayNum = dateVal.getDate();
        } else if (typeof dateVal === 'string') {
          const match = dateVal.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/) || dateVal.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
          if (match) {
            const parsedDay = parseInt(match[3] || match[1], 10);
            if (parsedDay >= 1 && parsedDay <= 31) dayNum = parsedDay;
          } else {
            const parsed = parseInt(dateVal, 10);
            if (parsed >= 1 && parsed <= 31) dayNum = parsed;
          }
        }

        if (dayNum < 1 || dayNum > 31) continue;

        result.totalRowsParsed++;
        result.recognizedDatesCount++;

        const typeStr = typeCol >= 0 ? String(row[typeCol] || '').toLowerCase() : '';
        const itemStr = itemCol >= 0 ? String(row[itemCol] || '').trim() : '';
        const unitStr = unitCol >= 0 ? String(row[unitCol] || '').trim() || 'Nos' : 'Nos';
        const qty = qtyCol >= 0 ? (parseFloat(row[qtyCol]) || 0) : 0;

        if (workersCol >= 0 && row[workersCol] !== undefined && row[workersCol] !== '') {
          const wCount = parseInt(row[workersCol], 10);
          if (!isNaN(wCount) && wCount > 0) result.dailyAttendanceWorkers![dayNum] = wCount;
        }
        if (staffCol >= 0 && row[staffCol] !== undefined && row[staffCol] !== '') {
          const sCount = parseInt(row[staffCol], 10);
          if (!isNaN(sCount) && sCount > 0) result.dailyAttendanceStaff![dayNum] = sCount;
        }
        if (weatherCol >= 0 && row[weatherCol]) {
          result.weatherRemarks![dayNum] = String(row[weatherCol]).trim();
        }
        if (remarksCol >= 0 && row[remarksCol]) {
          const existing = result.dailyWorkNotes![dayNum];
          const newNote = String(row[remarksCol]).trim();
          result.dailyWorkNotes![dayNum] = existing ? `${existing} | ${newNote}` : newNote;
        }

        if (!itemStr) continue;

        const isMat = typeStr.includes('mat') || itemStr.toLowerCase().includes('py-') || itemStr.toLowerCase().includes('bag') || itemStr.toLowerCase().includes('lathe') || itemStr.toLowerCase().includes('pin') || itemStr.toLowerCase().includes('washer');

        if (isMat) {
          const key = itemStr.toLowerCase();
          if (!matMap[key]) {
            matMap[key] = {
              material: itemStr,
              unit: unitStr || 'Bags',
              openingStock: 0,
              received: 0,
              daily: {}
            };
          }
          matMap[key].daily[dayNum] = (matMap[key].daily[dayNum] || 0) + qty;
        } else {
          const key = itemStr.toLowerCase();
          if (!actMap[key]) {
            actMap[key] = {
              activity: itemStr,
              unit: unitStr || 'SQM',
              untilPrevMonth: 0,
              targetTotal: 0,
              daily: {}
            };
          }
          actMap[key].daily[dayNum] = (actMap[key].daily[dayNum] || 0) + qty;
        }
      }
    } else if (isMatrixSheet && headerRowIdx >= 0) {
      // Parse horizontal 1..31 Matrix Sheet
      const headers = rawJson[headerRowIdx].map(h => String(h).trim().toLowerCase());
      const typeCol = headers.findIndex(h => h.includes('type'));
      const itemCol = headers.findIndex(h => h.includes('description') || h.includes('item') || h.includes('activity') || h.includes('material') || h.includes('scope'));
      const unitCol = headers.findIndex(h => h.includes('unit'));
      const prevCol = headers.findIndex(h => h.includes('prev') || h.includes('opening'));
      const targetCol = headers.findIndex(h => h.includes('target') || h.includes('received') || h.includes('scope'));

      // Find Day 1 to 31 column indexes
      const dayColMap: { [day: number]: number } = {};
      headers.forEach((h, colIdx) => {
        const clean = h.replace(/day\s*/g, '').trim();
        const num = parseInt(clean, 10);
        if (!isNaN(num) && num >= 1 && num <= 31) {
          dayColMap[num] = colIdx;
        }
      });

      for (let r = headerRowIdx + 1; r < rawJson.length; r++) {
        const row = rawJson[r];
        if (!row || row.length === 0) continue;

        const itemStr = itemCol >= 0 ? String(row[itemCol] || '').trim() : '';
        if (!itemStr || itemStr.toLowerCase().includes('total') || itemStr.toLowerCase().includes('signature')) continue;

        result.totalRowsParsed++;

        const typeStr = typeCol >= 0 ? String(row[typeCol] || '').toLowerCase() : '';
        const unitStr = unitCol >= 0 ? String(row[unitCol] || '').trim() || 'Nos' : 'Nos';
        const prevVal = prevCol >= 0 ? (parseFloat(row[prevCol]) || 0) : 0;
        const targetVal = targetCol >= 0 ? (parseFloat(row[targetCol]) || 0) : 0;

        const dailyObj: { [d: number]: number } = {};
        for (let d = 1; d <= 31; d++) {
          const cIdx = dayColMap[d];
          if (cIdx !== undefined && row[cIdx] !== undefined && row[cIdx] !== '') {
            const v = parseFloat(row[cIdx]) || 0;
            if (v > 0) {
              dailyObj[d] = v;
              result.recognizedDatesCount++;
            }
          }
        }

        const isMat = typeStr.includes('mat') || itemStr.toLowerCase().includes('py-') || itemStr.toLowerCase().includes('bag') || itemStr.toLowerCase().includes('pin') || itemStr.toLowerCase().includes('washer');

        if (isMat) {
          const key = itemStr.toLowerCase();
          matMap[key] = {
            material: itemStr,
            unit: unitStr || 'Bags',
            openingStock: prevVal,
            received: targetVal,
            daily: { ...(matMap[key]?.daily || {}), ...dailyObj }
          };
        } else {
          const key = itemStr.toLowerCase();
          actMap[key] = {
            activity: itemStr,
            unit: unitStr || 'SQM',
            untilPrevMonth: prevVal,
            targetTotal: targetVal,
            daily: { ...(actMap[key]?.daily || {}), ...dailyObj }
          };
        }
      }
    }
  }

  // Convert maps to result arrays
  result.materials = Object.values(matMap).map(m => ({
    material: m.material,
    unit: m.unit,
    openingStock: m.openingStock,
    received: m.received,
    dailyConsumption: m.daily
  }));

  result.activities = Object.values(actMap).map(a => ({
    activity: a.activity,
    unit: a.unit,
    untilPrevMonth: a.untilPrevMonth,
    targetTotal: a.targetTotal,
    dailyProgress: a.daily
  }));

  return result;
}

/**
 * Exports Daily Progress Report (DPR) to full Monthly Excel using ExcelJS
 */
export async function exportDPRToExcel(dpr: DailyProgressReportRecord, companyName?: string): Promise<void> {
  const displayCompany = (companyName || DEFAULT_COMPANY_NAME_EN).trim();
  const displayUpper = displayCompany.toUpperCase();
  const slug = getCompanySlug(displayCompany);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${displayCompany} HRMIS`;
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(`${dpr.month} Progress Register`, {
    views: [{ showGridLines: true }],
    properties: { defaultRowHeight: 20 }
  });

  // 1. Company Master Title Block
  sheet.mergeCells('A1:AJ1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = displayUpper;
  titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(1).height = 28;

  sheet.mergeCells('A2:AJ2');
  const subTitle = sheet.getCell('A2');
  subTitle.value = `MONTHLY SITE PROGRESS & MATERIAL CONSUMPTION REGISTER - ${dpr.month.toUpperCase()}`;
  subTitle.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
  subTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  subTitle.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(2).height = 22;

  // Project Info Metadata Row
  sheet.mergeCells('A3:E3');
  sheet.getCell('A3').value = `Project: ${dpr.projectName}`;
  sheet.getCell('A3').font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };

  sheet.mergeCells('F3:N3');
  sheet.getCell('F3').value = `Location: ${dpr.location || 'Ras Laffan'}`;
  sheet.getCell('F3').font = { bold: true, size: 10 };

  sheet.mergeCells('O3:U3');
  sheet.getCell('O3').value = `Prepared: ${dpr.preparedBy || 'Site Eng.'}`;
  sheet.getCell('O3').font = { size: 9 };

  sheet.mergeCells('V3:AB3');
  sheet.getCell('V3').value = `Reviewed: ${dpr.reviewedBy || 'Ops Mgr'}`;
  sheet.getCell('V3').font = { size: 9 };

  sheet.mergeCells('AC3:AJ3');
  sheet.getCell('AC3').value = `Approved: ${dpr.approvedBy || 'GM'}`;
  sheet.getCell('AC3').font = { size: 9 };
  sheet.getRow(3).height = 20;

  let currentRow = 5;

  // SECTION 1: MATERIALS CONSUMPTION
  sheet.mergeCells(`A${currentRow}:AJ${currentRow}`);
  const matSecCell = sheet.getCell(`A${currentRow}`);
  matSecCell.value = '1. MATERIAL CONSUMPTION REGISTER (DAILY TRACKING)';
  matSecCell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
  matSecCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  matSecCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(currentRow).height = 24;
  currentRow++;

  const matHeaders = ['S/N', 'Material Description', 'Unit', 'Opening Stock', 'Received Qty'];
  for (let d = 1; d <= 31; d++) {
    matHeaders.push(`${String(d).padStart(2, '0')}`);
  }
  matHeaders.push('Total Consumed', 'Closing Stock');

  const matHeaderRow = sheet.getRow(currentRow);
  matHeaderRow.values = matHeaders;
  matHeaderRow.height = 22;
  matHeaderRow.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
  matHeaderRow.alignment = { vertical: 'middle', horizontal: 'center' };
  matHeaderRow.eachCell((cell, colNumber) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: colNumber > 5 && colNumber <= 36 ? 'FF334155' : 'FF0F172A' }
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } }
    };
  });
  currentRow++;

  dpr.materials.forEach((mat, idx) => {
    const rowValues: (string | number)[] = [
      idx + 1,
      mat.material,
      mat.unit,
      mat.openingStock,
      mat.received
    ];

    let sumConsumed = 0;
    for (let d = 1; d <= 31; d++) {
      const val = mat.dailyConsumption[d] || 0;
      sumConsumed += val;
      rowValues.push(val > 0 ? val : '-');
    }
    const closing = mat.closingStock !== undefined ? mat.closingStock : (mat.openingStock + mat.received - sumConsumed);
    rowValues.push(sumConsumed, closing);

    const r = sheet.getRow(currentRow);
    r.values = rowValues;
    r.height = 20;
    r.alignment = { vertical: 'middle', horizontal: 'center' };

    const matNameCell = sheet.getCell(`B${currentRow}`);
    matNameCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    matNameCell.font = { bold: true, size: 9 };

    r.eachCell((cell, colNumber) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
      if (colNumber === 37) {
        cell.font = { bold: true, color: { argb: 'FFB91C1C' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF2F2' } };
      }
      if (colNumber === 38) {
        cell.font = { bold: true, color: { argb: 'FF15803D' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
      }
    });
    currentRow++;
  });

  currentRow += 2;

  // SECTION 2: ACTIVITIES / WORK DONE
  sheet.mergeCells(`A${currentRow}:AJ${currentRow}`);
  const actSecCell = sheet.getCell(`A${currentRow}`);
  actSecCell.value = '2. DAILY WORK PROGRESS & CUMULATIVE SCOPE EXECUTION';
  actSecCell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
  actSecCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } };
  actSecCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(currentRow).height = 24;
  currentRow++;

  const actHeaders = ['S/N', 'Activity / Scope of Work', 'Unit', 'Until Prev Month', 'This Month Target'];
  for (let d = 1; d <= 31; d++) {
    actHeaders.push(`${String(d).padStart(2, '0')}`);
  }
  actHeaders.push('Month Progress', 'Total Completed', 'Balance Scope');

  const actHeaderRow = sheet.getRow(currentRow);
  actHeaderRow.values = actHeaders;
  actHeaderRow.height = 22;
  actHeaderRow.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
  actHeaderRow.alignment = { vertical: 'middle', horizontal: 'center' };
  actHeaderRow.eachCell((cell, colNumber) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: colNumber > 5 && colNumber <= 36 ? 'FF065F46' : 'FF064E3B' }
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } }
    };
  });
  currentRow++;

  dpr.activities.forEach((act, idx) => {
    const rowValues: (string | number)[] = [
      idx + 1,
      act.activity,
      act.unit,
      act.untilPrevMonth,
      act.targetTotal || '-'
    ];

    let sumProgress = 0;
    for (let d = 1; d <= 31; d++) {
      const val = act.dailyProgress[d] || 0;
      sumProgress += val;
      rowValues.push(val > 0 ? val : '-');
    }
    const totalComp = act.totalCompleted !== undefined ? act.totalCompleted : (act.untilPrevMonth + sumProgress);
    const balance = act.balanceToComplete !== undefined ? act.balanceToComplete : (act.targetTotal ? Math.max(0, act.targetTotal - totalComp) : '-');

    rowValues.push(Math.round(sumProgress * 100) / 100, Math.round(totalComp * 100) / 100, balance);

    const r = sheet.getRow(currentRow);
    r.values = rowValues;
    r.height = 20;
    r.alignment = { vertical: 'middle', horizontal: 'center' };

    const actNameCell = sheet.getCell(`B${currentRow}`);
    actNameCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    actNameCell.font = { bold: true, size: 9 };

    r.eachCell((cell, colNumber) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
      if (colNumber === 37) {
        cell.font = { bold: true, color: { argb: 'FF0369A1' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F9FF' } };
      }
      if (colNumber === 38) {
        cell.font = { bold: true, color: { argb: 'FF15803D' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
      }
      if (colNumber === 39) {
        cell.font = { bold: true, color: { argb: 'FFB45309' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
      }
    });
    currentRow++;
  });

  // SECTION 3: DAILY MANPOWER ON SITE
  if (dpr.dailyAttendanceWorkers || dpr.dailyAttendanceStaff) {
    currentRow += 2;
    sheet.mergeCells(`A${currentRow}:AJ${currentRow}`);
    const mpCell = sheet.getCell(`A${currentRow}`);
    mpCell.value = '3. DAILY SITE MANPOWER LOG (SITE WORKERS & STAFF)';
    mpCell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    mpCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
    mpCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    sheet.getRow(currentRow).height = 20;
    currentRow++;

    // Workers row
    const wRow: Array<string | number> = ['-', 'Site Workers On-Duty', 'Heads', '-', '-'];
    let wSum = 0;
    let wDays = 0;
    for (let d = 1; d <= 31; d++) {
      const v = dpr.dailyAttendanceWorkers?.[d] || 0;
      wRow.push(v > 0 ? v : '-');
      if (v > 0) { wSum += v; wDays++; }
    }
    const avgW = wDays > 0 ? Math.round(wSum / wDays) : 0;
    wRow.push(`Avg: ${avgW}`, `Total MD: ${wSum}`, '-');
    const wr = sheet.getRow(currentRow);
    wr.values = wRow;
    wr.height = 18;
    wr.font = { size: 9 };
    wr.alignment = { vertical: 'middle', horizontal: 'center' };
    currentRow++;

    // Staff row
    const sRow: Array<string | number> = ['-', 'Site Engineers & Staff', 'Heads', '-', '-'];
    let sSum = 0;
    let sDays = 0;
    for (let d = 1; d <= 31; d++) {
      const v = dpr.dailyAttendanceStaff?.[d] || 0;
      sRow.push(v > 0 ? v : '-');
      if (v > 0) { sSum += v; sDays++; }
    }
    const avgS = sDays > 0 ? Math.round(sSum / sDays) : 0;
    sRow.push(`Avg: ${avgS}`, `Total MD: ${sSum}`, '-');
    const sr = sheet.getRow(currentRow);
    sr.values = sRow;
    sr.height = 18;
    sr.font = { size: 9 };
    sr.alignment = { vertical: 'middle', horizontal: 'center' };
    currentRow++;
  }

  // Set column widths
  sheet.getColumn(1).width = 6;
  sheet.getColumn(2).width = 30;
  sheet.getColumn(3).width = 10;
  sheet.getColumn(4).width = 14;
  sheet.getColumn(5).width = 14;
  for (let d = 6; d <= 36; d++) {
    sheet.getColumn(d).width = 7;
  }
  sheet.getColumn(37).width = 16;
  sheet.getColumn(38).width = 16;
  sheet.getColumn(39).width = 16;

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}_DPR_Monthly_${dpr.projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${dpr.month}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exports Weekly DPR Progress Report to Excel
 */
export async function exportWeeklyDPRToExcel(
  dpr: DailyProgressReportRecord,
  weekNumber: number,
  startDay: number,
  endDay: number,
  companyName?: string
): Promise<void> {
  const displayCompany = (companyName || DEFAULT_COMPANY_NAME_EN).trim();
  const displayUpper = displayCompany.toUpperCase();
  const slug = getCompanySlug(displayCompany);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${displayCompany} HRMIS`;
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(`Week ${weekNumber} (${startDay}-${endDay})`, {
    views: [{ showGridLines: true }],
    properties: { defaultRowHeight: 20 }
  });

  const totalDays = endDay - startDay + 1;
  const lastColLetter = String.fromCharCode(65 + 4 + totalDays + 2); // Dynamic column span

  // Title Block
  sheet.mergeCells(`A1:${lastColLetter}1`);
  const tCell = sheet.getCell('A1');
  tCell.value = displayUpper;
  tCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  tCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(1).height = 26;

  sheet.mergeCells(`A2:${lastColLetter}2`);
  const stCell = sheet.getCell('A2');
  stCell.value = `WEEKLY SITE PROGRESS & MATERIAL CONSUMPTION REPORT - WEEK ${weekNumber} (DAYS ${startDay} TO ${endDay} ${dpr.month.toUpperCase()})`;
  stCell.font = { bold: true, size: 10.5, color: { argb: 'FFFFFFFF' } };
  stCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  stCell.alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(2).height = 22;

  // Metadata
  sheet.mergeCells('A3:C3');
  sheet.getCell('A3').value = `Project: ${dpr.projectName}`;
  sheet.getCell('A3').font = { bold: true, size: 9.5 };

  sheet.mergeCells('D3:G3');
  sheet.getCell('D3').value = `Location: ${dpr.location || 'Ras Laffan'}`;
  sheet.getCell('D3').font = { size: 9 };

  sheet.mergeCells(`H3:${lastColLetter}3`);
  sheet.getCell('H3').value = `Month: ${dpr.monthLabel || dpr.month} | Week: ${weekNumber} (Days ${startDay}-${endDay})`;
  sheet.getCell('H3').font = { bold: true, size: 9 };
  sheet.getRow(3).height = 20;

  let currentRow = 5;

  // 1. WEEKLY ACTIVITIES
  sheet.mergeCells(`A${currentRow}:${lastColLetter}${currentRow}`);
  const actHead = sheet.getCell(`A${currentRow}`);
  actHead.value = `1. WEEK ${weekNumber} WORK PROGRESS & SCOPE EXECUTION (DAYS ${startDay} - ${endDay})`;
  actHead.font = { bold: true, size: 10.5, color: { argb: 'FFFFFFFF' } };
  actHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } };
  actHead.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(currentRow).height = 22;
  currentRow++;

  const actHeaders = ['S/N', 'Activity / Scope Description', 'Unit', 'Until Prev Week'];
  for (let d = startDay; d <= endDay; d++) {
    actHeaders.push(`Day ${d}`);
  }
  actHeaders.push('Week Progress', 'Cumulative Completed', 'Balance Scope');

  const actHRow = sheet.getRow(currentRow);
  actHRow.values = actHeaders;
  actHRow.height = 20;
  actHRow.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
  actHRow.alignment = { vertical: 'middle', horizontal: 'center' };
  actHRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } }
    };
  });
  currentRow++;

  dpr.activities.forEach((act, idx) => {
    // Calculate progress before startDay
    let priorThisMonth = 0;
    for (let d = 1; d < startDay; d++) {
      priorThisMonth += (act.dailyProgress[d] || 0);
    }
    const untilPrevWeek = Math.round((act.untilPrevMonth + priorThisMonth) * 100) / 100;

    const rowVals: (string | number)[] = [
      idx + 1,
      act.activity,
      act.unit,
      untilPrevWeek
    ];

    let weekSum = 0;
    for (let d = startDay; d <= endDay; d++) {
      const v = act.dailyProgress[d] || 0;
      weekSum += v;
      rowVals.push(v > 0 ? v : '-');
    }

    const cumCompleted = Math.round((untilPrevWeek + weekSum) * 100) / 100;
    const balance = act.targetTotal ? Math.max(0, Math.round((act.targetTotal - cumCompleted) * 100) / 100) : '-';

    rowVals.push(Math.round(weekSum * 100) / 100, cumCompleted, balance);

    const r = sheet.getRow(currentRow);
    r.values = rowVals;
    r.height = 19;
    r.alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    r.getCell(2).font = { bold: true, size: 9 };

    r.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
    });
    currentRow++;
  });

  currentRow += 2;

  // 2. WEEKLY MATERIALS
  sheet.mergeCells(`A${currentRow}:${lastColLetter}${currentRow}`);
  const matHead = sheet.getCell(`A${currentRow}`);
  matHead.value = `2. WEEK ${weekNumber} MATERIAL CONSUMPTION (DAYS ${startDay} - ${endDay})`;
  matHead.font = { bold: true, size: 10.5, color: { argb: 'FFFFFFFF' } };
  matHead.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
  matHead.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(currentRow).height = 22;
  currentRow++;

  const matHeaders = ['S/N', 'Material Description', 'Unit', 'Opening Stock', 'Received'];
  for (let d = startDay; d <= endDay; d++) {
    matHeaders.push(`Day ${d}`);
  }
  matHeaders.push('Week Consumed', 'Total Consumed (Month)', 'Closing Stock');

  const matHRow = sheet.getRow(currentRow);
  matHRow.values = matHeaders;
  matHRow.height = 20;
  matHRow.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
  matHRow.alignment = { vertical: 'middle', horizontal: 'center' };
  matHRow.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF94A3B8' } },
      bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
      left: { style: 'thin', color: { argb: 'FF94A3B8' } },
      right: { style: 'thin', color: { argb: 'FF94A3B8' } }
    };
  });
  currentRow++;

  dpr.materials.forEach((mat, idx) => {
    const rowVals: (string | number)[] = [
      idx + 1,
      mat.material,
      mat.unit,
      mat.openingStock,
      mat.received
    ];

    let weekCons = 0;
    let monthCons = 0;
    for (let d = 1; d <= 31; d++) {
      const v = mat.dailyConsumption[d] || 0;
      monthCons += v;
      if (d >= startDay && d <= endDay) {
        weekCons += v;
      }
    }

    for (let d = startDay; d <= endDay; d++) {
      const v = mat.dailyConsumption[d] || 0;
      rowVals.push(v > 0 ? v : '-');
    }

    const closing = mat.closingStock !== undefined ? mat.closingStock : (mat.openingStock + mat.received - monthCons);
    rowVals.push(weekCons, monthCons, closing);

    const r = sheet.getRow(currentRow);
    r.values = rowVals;
    r.height = 19;
    r.alignment = { vertical: 'middle', horizontal: 'center' };
    r.getCell(2).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    r.getCell(2).font = { bold: true, size: 9 };

    r.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
    });
    currentRow++;
  });

  // Set widths
  sheet.getColumn(1).width = 6;
  sheet.getColumn(2).width = 32;
  sheet.getColumn(3).width = 10;
  sheet.getColumn(4).width = 16;
  sheet.getColumn(5).width = 14;
  for (let c = 6; c <= 6 + totalDays + 3; c++) {
    sheet.getColumn(c).width = 12;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}_DPR_Weekly_W${weekNumber}_${dpr.projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${dpr.month}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generates direct high-fidelity vector PDF for Monthly Daily Progress Report (A3 Landscape)
 */
export function generateDPRDirectPDF(dpr: DailyProgressReportRecord, companyName?: string): void {
  const displayCompany = (companyName || DEFAULT_COMPANY_NAME_EN).trim();
  const displayUpper = displayCompany.toUpperCase();
  const slug = getCompanySlug(displayCompany);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a3'
  });

  // Title block
  doc.setFillColor(15, 23, 42); // Navy
  doc.rect(0, 0, 420, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(displayUpper, 210, 10, { align: 'center' });

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.text(`MONTHLY SITE DAILY PROGRESS & MATERIAL CONSUMPTION REPORT - ${dpr.month.toUpperCase()}`, 210, 18, { align: 'center' });

  // Subheader info
  doc.setFillColor(241, 245, 249);
  doc.rect(14, 28, 392, 14, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.rect(14, 28, 392, 14, 'S');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Project: ${dpr.projectName}`, 18, 34);
  doc.text(`Location: ${dpr.location || 'Ras Laffan Site'}`, 140, 34);
  doc.text(`Month: ${dpr.monthLabel || dpr.month}`, 270, 34);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Prepared By: ${dpr.preparedBy || 'Site Engineer'}`, 18, 39);
  doc.text(`Reviewed By: ${dpr.reviewedBy || 'Operations Manager'}`, 140, 39);
  doc.text(`Approved By: ${dpr.approvedBy || 'General Manager'}`, 270, 39);

  let currentY = 46;

  // Table 1: Materials Consumption
  const matHeaders = ['S/N', 'Material Description', 'Unit', 'Opening', 'Received'];
  for (let d = 1; d <= 31; d++) {
    matHeaders.push(`${d}`);
  }
  matHeaders.push('Total Cons.', 'Closing Stock');

  const matBody = dpr.materials.map((m, idx) => {
    const row: (string | number)[] = [idx + 1, m.material, m.unit, m.openingStock, m.received];
    let sum = 0;
    for (let d = 1; d <= 31; d++) {
      const v = m.dailyConsumption[d] || 0;
      sum += v;
      row.push(v > 0 ? v : '-');
    }
    const closing = m.closingStock !== undefined ? m.closingStock : (m.openingStock + m.received - sum);
    row.push(sum, closing);
    return row;
  });

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text('1. MATERIAL CONSUMPTION REGISTER', 14, currentY);
  currentY += 4;

  autoTable(doc, {
    head: [matHeaders],
    body: matBody,
    startY: currentY,
    theme: 'grid',
    styles: { fontSize: 7, cellPadding: 1.5, halign: 'center', valign: 'middle' },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 32, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 12 },
      3: { cellWidth: 14, fontStyle: 'bold' },
      4: { cellWidth: 14, fontStyle: 'bold' }
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: 14, right: 14 }
  });

  currentY = (doc as any).lastAutoTable.finalY + 10;

  // Table 2: Daily Progress / Activities
  const actHeaders = ['S/N', 'Activity / Scope of Work', 'Unit', 'Until Prev', 'Scope Target'];
  for (let d = 1; d <= 31; d++) {
    actHeaders.push(`${d}`);
  }
  actHeaders.push('Month Progress', 'Total Done', 'Balance');

  const actBody = dpr.activities.map((a, idx) => {
    const row: (string | number)[] = [idx + 1, a.activity, a.unit, a.untilPrevMonth, a.targetTotal || '-'];
    let sum = 0;
    for (let d = 1; d <= 31; d++) {
      const v = a.dailyProgress[d] || 0;
      sum += v;
      row.push(v > 0 ? v : '-');
    }
    const totalDone = a.totalCompleted !== undefined ? a.totalCompleted : (a.untilPrevMonth + sum);
    const balance = a.balanceToComplete !== undefined ? a.balanceToComplete : (a.targetTotal ? Math.max(0, a.targetTotal - totalDone) : '-');
    row.push(Math.round(sum * 100) / 100, Math.round(totalDone * 100) / 100, balance);
    return row;
  });

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(4, 120, 87);
  doc.text('2. DAILY WORK PROGRESS & CUMULATIVE SCOPE EXECUTION', 14, currentY);
  currentY += 4;

  autoTable(doc, {
    head: [actHeaders],
    body: actBody,
    startY: currentY,
    theme: 'grid',
    styles: { fontSize: 7, cellPadding: 1.5, halign: 'center', valign: 'middle' },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 38, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 12 },
      3: { cellWidth: 16, fontStyle: 'bold' },
      4: { cellWidth: 16 }
    },
    headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: 14, right: 14 }
  });

  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated on ${new Date().toLocaleDateString('en-GB')} by ${displayCompany} HRMIS & Site Progress Automation`, 14, pageHeight - 6);
  doc.text(`Page 1 of 1`, 406, pageHeight - 6, { align: 'right' });

  doc.save(`${slug}_DPR_Monthly_${dpr.projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${dpr.month}.pdf`);
}

/**
 * Generates direct high-fidelity vector PDF for Weekly Daily Progress Report (A4/A3 Landscape)
 */
export function generateWeeklyDPRPDF(
  dpr: DailyProgressReportRecord,
  weekNumber: number,
  startDay: number,
  endDay: number,
  companyName?: string
): void {
  const displayCompany = (companyName || DEFAULT_COMPANY_NAME_EN).trim();
  const displayUpper = displayCompany.toUpperCase();
  const slug = getCompanySlug(displayCompany);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 20, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(displayUpper, 148.5, 8, { align: 'center' });

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`WEEKLY SITE PROGRESS & MATERIAL REPORT - WEEK ${weekNumber} (DAYS ${startDay}-${endDay} ${dpr.month.toUpperCase()})`, 148.5, 15, { align: 'center' });

  // Project Info Card
  doc.setFillColor(248, 250, 252);
  doc.rect(10, 24, 277, 12, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.rect(10, 24, 277, 12, 'S');

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`Project: ${dpr.projectName}`, 14, 29);
  doc.text(`Location: ${dpr.location || 'Ras Laffan'}`, 110, 29);
  doc.text(`Week Period: Days ${startDay} - ${endDay} (${dpr.monthLabel || dpr.month})`, 200, 29);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Prepared By: ${dpr.preparedBy || 'Site Eng.'}`, 14, 33.5);
  doc.text(`Reviewed By: ${dpr.reviewedBy || 'Ops Mgr'}`, 110, 33.5);
  doc.text(`Approved By: ${dpr.approvedBy || 'General Manager'}`, 200, 33.5);

  let currentY = 40;

  // Table 1: Weekly Activities
  const actHeaders = ['S/N', 'Activity / Scope', 'Unit', 'Until Prev Week'];
  for (let d = startDay; d <= endDay; d++) {
    actHeaders.push(`D${d}`);
  }
  actHeaders.push('Week Total', 'Cum. Total', 'Balance');

  const actBody = dpr.activities.map((a, idx) => {
    let priorThisMonth = 0;
    for (let d = 1; d < startDay; d++) {
      priorThisMonth += (a.dailyProgress[d] || 0);
    }
    const untilPrevWeek = Math.round((a.untilPrevMonth + priorThisMonth) * 100) / 100;

    const row: (string | number)[] = [idx + 1, a.activity, a.unit, untilPrevWeek];
    let weekSum = 0;
    for (let d = startDay; d <= endDay; d++) {
      const v = a.dailyProgress[d] || 0;
      weekSum += v;
      row.push(v > 0 ? v : '-');
    }
    const cumDone = Math.round((untilPrevWeek + weekSum) * 100) / 100;
    const balance = a.targetTotal ? Math.max(0, Math.round((a.targetTotal - cumDone) * 100) / 100) : '-';

    row.push(Math.round(weekSum * 100) / 100, cumDone, balance);
    return row;
  });

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(4, 120, 87);
  doc.text(`1. WEEK ${weekNumber} WORK PROGRESS & EXECUTION`, 10, currentY);
  currentY += 3;

  autoTable(doc, {
    head: [actHeaders],
    body: actBody,
    startY: currentY,
    theme: 'grid',
    styles: { fontSize: 7, cellPadding: 1.2, halign: 'center', valign: 'middle' },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 55, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 12 },
      3: { cellWidth: 18, fontStyle: 'bold' }
    },
    headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: 10, right: 10 }
  });

  currentY = (doc as any).lastAutoTable.finalY + 8;

  // Table 2: Weekly Materials
  const matHeaders = ['S/N', 'Material Item', 'Unit', 'Opening', 'Received'];
  for (let d = startDay; d <= endDay; d++) {
    matHeaders.push(`D${d}`);
  }
  matHeaders.push('Week Cons.', 'Month Cons.', 'Closing');

  const matBody = dpr.materials.map((m, idx) => {
    const row: (string | number)[] = [idx + 1, m.material, m.unit, m.openingStock, m.received];
    let weekCons = 0;
    let monthCons = 0;
    for (let d = 1; d <= 31; d++) {
      const v = m.dailyConsumption[d] || 0;
      monthCons += v;
      if (d >= startDay && d <= endDay) {
        weekCons += v;
      }
    }
    for (let d = startDay; d <= endDay; d++) {
      const v = m.dailyConsumption[d] || 0;
      row.push(v > 0 ? v : '-');
    }
    const closing = m.closingStock !== undefined ? m.closingStock : (m.openingStock + m.received - monthCons);
    row.push(weekCons, monthCons, closing);
    return row;
  });

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 58, 138);
  doc.text(`2. WEEK ${weekNumber} MATERIAL CONSUMPTION REGISTER`, 10, currentY);
  currentY += 3;

  autoTable(doc, {
    head: [matHeaders],
    body: matBody,
    startY: currentY,
    theme: 'grid',
    styles: { fontSize: 7, cellPadding: 1.2, halign: 'center', valign: 'middle' },
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 48, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 12 },
      3: { cellWidth: 14 },
      4: { cellWidth: 14 }
    },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: 10, right: 10 }
  });

  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated on ${new Date().toLocaleDateString('en-GB')} by ${displayCompany} HRMIS Site Logistics Automation`, 10, pageHeight - 5);
  doc.text(`Page 1 of 1`, 287, pageHeight - 5, { align: 'right' });

  doc.save(`${slug}_DPR_Weekly_W${weekNumber}_${dpr.projectName.replace(/[^a-zA-Z0-9_-]/g, '_')}_${dpr.month}.pdf`);
}
