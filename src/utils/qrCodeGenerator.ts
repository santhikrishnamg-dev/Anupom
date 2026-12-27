import QRCode from 'qrcode';
import { Employee, PurchaseOrder, EmployeeDocument, CompanyProfile } from '../types';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';

function getStoredCompanyMeta(): { name: string; crNumber: string } {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('anupom_company');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CompanyProfile>;
        return {
          name: parsed.name?.trim() || DEFAULT_COMPANY_NAME_EN,
          crNumber: parsed.crNumber?.trim() || ''
        };
      }
    }
  } catch (_) {}
  return { name: DEFAULT_COMPANY_NAME_EN, crNumber: '' };
}

export interface ValidationPayload {
  ver: string;
  type: 'EMPLOYEE_ID' | 'PURCHASE_ORDER' | 'ADMIN_LETTER' | 'COMPANY_DOC' | 'ASSET_TAG';
  refId: string;
  name: string;
  org: string;
  cr: string;
  issueDate: string;
  expiryDate?: string;
  status: string;
  meta: Record<string, any>;
  hash: string;
  verifyUrl: string;
}

// Generate simple tamper-verification signature hash
export function generateVerificationHash(refId: string, type: string, extra: string = ''): string {
  const cr = getStoredCompanyMeta().crNumber;
  const seed = `ATC-${type}-${refId}-${extra}-QATAR-CR${cr}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    const char = seed.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0; // Convert to 32bit integer
  }
  const hex = Math.abs(hash).toString(16).padStart(8, '0').toUpperCase();
  return `V-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

/**
 * Generate standard QR validation payload for an Employee ID
 */
export function buildEmployeeQRPayload(employee: Employee, companyName?: string, crNumber?: string): ValidationPayload {
  const stored = getStoredCompanyMeta();
  const resolvedCompanyName = companyName?.trim() || stored.name;
  const resolvedCr = crNumber?.trim() || stored.crNumber;
  const hash = generateVerificationHash(employee.empNo, 'EMP', employee.qid || '');
  return {
    ver: 'ATC-QR-2.0',
    type: 'EMPLOYEE_ID',
    refId: employee.empNo,
    name: employee.name,
    org: resolvedCompanyName,
    cr: resolvedCr,
    issueDate: employee.doj,
    expiryDate: employee.qidExpiry,
    status: employee.status || 'Active',
    meta: {
      designation: employee.designation,
      department: employee.department,
      project: employee.project,
      qid: employee.qid,
      nationality: employee.nationality,
      category: employee.category || 'Worker',
      workLocation: employee.workLocation || 'Doha, Qatar',
      bloodGroup: (employee as any).bloodGroup || 'O+',
      sponsor: employee.sponsor || resolvedCompanyName
    },
    hash,
    verifyUrl: `/verify?type=EMP&id=${encodeURIComponent(employee.empNo)}&hash=${hash}`
  };
}

/**
 * Generate standard QR validation payload for a Purchase Order
 */
export function buildPurchaseOrderQRPayload(po: PurchaseOrder, companyName?: string, crNumber?: string): ValidationPayload {
  const stored = getStoredCompanyMeta();
  const resolvedCompanyName = companyName?.trim() || po.contractorName?.trim() || stored.name;
  const resolvedCr = crNumber?.trim() || stored.crNumber;
  const hash = generateVerificationHash(po.poNumber, 'PO', String(po.totalAmount));
  return {
    ver: 'ATC-QR-2.0',
    type: 'PURCHASE_ORDER',
    refId: po.poNumber,
    name: `PO: ${po.vendorName}`,
    org: resolvedCompanyName,
    cr: resolvedCr,
    issueDate: po.date,
    status: po.status,
    meta: {
      vendor: po.vendorName,
      project: po.project,
      totalAmountQAR: po.totalAmount,
      itemCount: po.items?.length || 0,
      signatory: po.authorizedSignatoryName || 'General Manager'
    },
    hash,
    verifyUrl: `/verify?type=PO&id=${encodeURIComponent(po.poNumber)}&hash=${hash}`
  };
}

/**
 * Generate standard QR validation payload for an Official Admin Letter
 */
export function buildLetterQRPayload(options: {
  refNo: string;
  recipientName: string;
  recipientQid?: string;
  subject: string;
  date: string;
  signatory?: string;
  companyName?: string;
  crNumber?: string;
}): ValidationPayload {
  const stored = getStoredCompanyMeta();
  const resolvedCompanyName = options.companyName?.trim() || stored.name;
  const resolvedCr = options.crNumber?.trim() || stored.crNumber;
  const hash = generateVerificationHash(options.refNo, 'LTR', options.recipientQid || '');
  return {
    ver: 'ATC-QR-2.0',
    type: 'ADMIN_LETTER',
    refId: options.refNo,
    name: options.subject,
    org: resolvedCompanyName,
    cr: resolvedCr,
    issueDate: options.date,
    status: 'Official Issued',
    meta: {
      recipient: options.recipientName,
      recipientQid: options.recipientQid || 'N/A',
      subject: options.subject,
      authorizedBy: options.signatory || 'HR & Administration Directorate'
    },
    hash,
    verifyUrl: `/verify?type=LTR&id=${encodeURIComponent(options.refNo)}&hash=${hash}`
  };
}

/**
 * Generate standard QR validation payload for a Company Document / Regulatory License
 */
export function buildDocumentQRPayload(doc: EmployeeDocument, companyName?: string, crNumber?: string): ValidationPayload {
  const stored = getStoredCompanyMeta();
  const resolvedCompanyName = companyName?.trim() || stored.name;
  const resolvedCr = crNumber?.trim() || stored.crNumber;
  const hash = generateVerificationHash(doc.docNumber || doc.id, 'DOC', doc.docType);
  return {
    ver: 'ATC-QR-2.0',
    type: 'COMPANY_DOC',
    refId: doc.docNumber || doc.id,
    name: `${doc.docType} (${doc.employeeName || 'Company Record'})`,
    org: resolvedCompanyName,
    cr: resolvedCr,
    issueDate: doc.issueDate,
    expiryDate: doc.expiryDate,
    status: doc.verificationStatus || 'Verified',
    meta: {
      docType: doc.docType,
      holderName: doc.employeeName,
      verifiedBy: doc.verifiedBy || 'HR Compliance',
      verifiedDate: doc.verifiedDate || doc.issueDate
    },
    hash,
    verifyUrl: `/verify?type=DOC&id=${encodeURIComponent(doc.docNumber || doc.id)}&hash=${hash}`
  };
}

/**
 * Generate standard QR validation payload for a Company Asset Tag
 */
export function buildAssetQRPayload(
  asset: {
    id: string;
    assetCode: string;
    name: string;
    category: string;
    serialNumber?: string;
    plateNumber?: string;
    storageLocation?: string;
    custodianName?: string;
    assignedEmployeeName?: string;
    purchaseDate?: string;
    status: string;
  },
  companyName?: string,
  crNumber?: string
): ValidationPayload {
  const stored = getStoredCompanyMeta();
  const resolvedCompanyName = companyName?.trim() || stored.name;
  const resolvedCr = crNumber?.trim() || stored.crNumber;
  const hash = generateVerificationHash(asset.assetCode || asset.id, 'AST', asset.serialNumber || '');
  return {
    ver: 'ATC-QR-2.0',
    type: 'ASSET_TAG',
    refId: asset.assetCode,
    name: asset.name,
    org: resolvedCompanyName,
    cr: resolvedCr,
    issueDate: asset.purchaseDate || '2026-01-01',
    status: asset.status,
    meta: {
      category: asset.category,
      serialNumber: asset.serialNumber || 'N/A',
      plateNumber: asset.plateNumber || undefined,
      location: asset.storageLocation || 'Unassigned',
      custodian: asset.custodianName || asset.assignedEmployeeName || 'Store Pool'
    },
    hash,
    verifyUrl: `/verify?type=AST&id=${encodeURIComponent(asset.assetCode)}&hash=${hash}`
  };
}

/**
 * Generate Data URL string (image/png) for QR Code with high density
 */
export async function generateQRCodeDataURL(payload: ValidationPayload | string, size = 260): Promise<string> {
  const rawString = typeof payload === 'string' ? payload : JSON.stringify(payload);
  try {
    return await QRCode.toDataURL(rawString, {
      width: size,
      margin: 1.5,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      }
    });
  } catch (err) {
    console.error('Failed to generate QR Code:', err);
    return '';
  }
}

/**
 * Generate SVG string for vector printing
 */
export async function generateQRCodeSVG(payload: ValidationPayload | string, size = 200): Promise<string> {
  const rawString = typeof payload === 'string' ? payload : JSON.stringify(payload);
  try {
    return await QRCode.toString(rawString, {
      type: 'svg',
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      }
    });
  } catch (err) {
    console.error('Failed to generate QR SVG:', err);
    return '';
  }
}
