/**
 * Pure engine for Task D: Legal Recovery & Contract Terms.
 *
 * Strict safety rules:
 * - Every letter template is marked "Review with legal counsel before use".
 * - NEVER sends automatically (preview / print / download only).
 * - NEVER adds interest or penalty lines unless contract.allowsInterestOrPenalty === true.
 * - Doubtful debt provision approval requires Finance / Admin role.
 */
import type { MonthlyInvoiceRecord } from '../types/operationsTypes';
import type {
  LegalRecoveryCaseRecord,
  LegalRecoverySettings,
  LegalRecoveryStage,
  ProjectContractTermsRecord,
  RecoveryLetterTemplateRecord,
} from '../types/projectFinanceTypes';
import { diffDaysISO, formatQAR, roundQAR } from './qatarDateMoney';

export const MANDATORY_LEGAL_REVIEW_NOTICE = 'Review with legal counsel before use';

export const DEFAULT_LEGAL_RECOVERY_SETTINGS: LegalRecoverySettings = {
  id: 'default',
  triggers: {
    reminder1Days: 7,
    reminder2Days: 21,
    finalDemandDays: 35,
    legalNoticeDays: 50,
    caseFiledDays: 75,
    judgmentSettlementDays: 120,
    contractExpiryAlertDays: 60,
  },
  defaultGoverningLaw: 'Laws of the State of Qatar',
  updatedAt: new Date().toISOString(),
  updatedBy: 'System',
};

export function buildDefaultRecoveryTemplates(updatedBy = 'System'): RecoveryLetterTemplateRecord[] {
  const now = new Date().toISOString();
  const base = [
    {
      id: 'tpl-reminder-1',
      stage: 'Reminder 1' as const,
      title: 'Friendly Payment Reminder (1st Notice)',
      subject: 'Payment Reminder: Overdue Invoice {{INVOICE_NO}} — {{PROJECT_NAME}}',
      body: `Dear {{CLIENT_SIGNATORY}},\n\nThis is a polite reminder that invoice {{INVOICE_NO}} relating to {{PROJECT_NAME}} (Contract/PO: {{CONTRACT_PO}}) became due on {{DUE_DATE}} and remains unpaid with an outstanding balance of {{BALANCE_DUE}}.\n\nPlease find the Statement of Account below for your easy reference and kindly arrange remittance at your earliest convenience.\n\n{{STATEMENT_OF_ACCOUNT}}\n{{INTEREST_CLAUSE}}\n\nSincerely,\n{{COMPANY_NAME}}`,
    },
    {
      id: 'tpl-reminder-2',
      stage: 'Reminder 2' as const,
      title: 'Second Overdue Payment Reminder',
      subject: 'Second Reminder: Overdue Balance {{BALANCE_DUE}} — {{INVOICE_NO}}',
      body: `Dear {{CLIENT_SIGNATORY}},\n\nDespite our earlier reminder, the balance of {{BALANCE_DUE}} for invoice {{INVOICE_NO}} (Contract/PO: {{CONTRACT_PO}}) remains overdue by {{OVERDUE_DAYS}} days.\n\nKindly confirm the expected payment date or advise if there is any documentation query requiring our immediate attention.\n\n{{STATEMENT_OF_ACCOUNT}}\n{{INTEREST_CLAUSE}}\n\nSincerely,\n{{COMPANY_NAME}}`,
    },
    {
      id: 'tpl-final-demand',
      stage: 'Final Demand' as const,
      title: 'Final Demand Before Legal Escalation',
      subject: 'FINAL DEMAND: Settlement Required — {{PROJECT_NAME}} ({{BALANCE_DUE}})',
      body: `Dear {{CLIENT_SIGNATORY}},\n\nWe refer to Contract/PO {{CONTRACT_PO}} ({{PROJECT_NAME}}) and our prior reminders regarding unpaid invoice {{INVOICE_NO}}, now {{OVERDUE_DAYS}} days overdue.\n\nPlease treat this as our Final Demand for payment of {{BALANCE_DUE}} within {{NOTICE_DAYS}} calendar days from the date of this letter. Failure to settle within this period will compel us to escalate this matter to legal counsel.\n\n{{STATEMENT_OF_ACCOUNT}}\n{{INTEREST_CLAUSE}}\n\nGoverning Law: {{GOVERNING_LAW}}\nDispute Resolution: {{DISPUTE_CLAUSE}}\n\nSincerely,\n{{COMPANY_NAME}}`,
    },
    {
      id: 'tpl-legal-notice',
      stage: 'Legal Notice' as const,
      title: 'Formal Legal Notice (Draft)',
      subject: 'FORMAL LEGAL NOTICE — Recovery of {{BALANCE_DUE}} ({{INVOICE_NO}})',
      body: `Dear {{CLIENT_SIGNATORY}},\n\nUnder the terms of Contract/PO {{CONTRACT_PO}} governed by {{GOVERNING_LAW}}, notice is hereby given that {{CLIENT_NAME}} remains indebted to {{COMPANY_NAME}} in the sum of {{BALANCE_DUE}} for approved services under invoice {{INVOICE_NO}}.\n\nIn accordance with the contract notice period ({{NOTICE_DAYS}} days), full settlement is required without delay.\n\n{{STATEMENT_OF_ACCOUNT}}\n{{INTEREST_CLAUSE}}\n\nDispute Clause: {{DISPUTE_CLAUSE}}\n\nSincerely,\n{{COMPANY_NAME}}`,
    },
    {
      id: 'tpl-case-filed',
      stage: 'Case Filed' as const,
      title: 'Notice of Legal Proceedings Filed (Draft)',
      subject: 'Notice of Legal Proceedings — {{INVOICE_NO}} ({{BALANCE_DUE}})',
      body: `Dear {{CLIENT_SIGNATORY}},\n\nPlease be advised that legal proceedings have been initiated in relation to unpaid invoice {{INVOICE_NO}} ({{BALANCE_DUE}}) under Contract/PO {{CONTRACT_PO}}.\n\n{{STATEMENT_OF_ACCOUNT}}\n{{INTEREST_CLAUSE}}\n\nGoverning Law: {{GOVERNING_LAW}}\n\nSincerely,\n{{COMPANY_NAME}}`,
    },
    {
      id: 'tpl-judgment',
      stage: 'Judgment/Settlement' as const,
      title: 'Settlement / Judgment Follow-Up Notice (Draft)',
      subject: 'Settlement / Judgment Payment Notice — {{INVOICE_NO}}',
      body: `Dear {{CLIENT_SIGNATORY}},\n\nFurther to the judgment/settlement regarding invoice {{INVOICE_NO}} under Contract/PO {{CONTRACT_PO}}, please arrange remittance of the agreed balance of {{BALANCE_DUE}}.\n\n{{STATEMENT_OF_ACCOUNT}}\n{{INTEREST_CLAUSE}}\n\nSincerely,\n{{COMPANY_NAME}}`,
    },
  ];
  return base.map(t => ({
    ...t,
    legalReviewNotice: MANDATORY_LEGAL_REVIEW_NOTICE,
    updatedAt: now,
    updatedBy,
  }));
}

export interface ContractAlertItem {
  contractId: string;
  projectId: string;
  projectName: string;
  clientName: string;
  contractPoNumber: string;
  type: 'EXPIRED' | 'EXPIRING_SOON' | 'MISSING_SIGNED_COPY';
  severity: 'high' | 'medium';
  message: string;
  daysToExpiry?: number;
}

export function evaluateContractAlerts(params: {
  contracts: ProjectContractTermsRecord[];
  todayISO: string;
  expiryAlertDays?: number;
}): ContractAlertItem[] {
  const { contracts, todayISO, expiryAlertDays = 60 } = params;
  const alerts: ContractAlertItem[] = [];

  for (const c of contracts) {
    if (!c.signedCopyUrl && !c.signedCopyName) {
      alerts.push({
        contractId: c.id,
        projectId: c.projectId,
        projectName: c.projectName,
        clientName: c.clientName,
        contractPoNumber: c.contractPoNumber || '—',
        type: 'MISSING_SIGNED_COPY',
        severity: 'medium',
        message: 'Signed contract / PO copy has not been uploaded.',
      });
    }
    if (c.expiryDate) {
      const daysLeft = diffDaysISO(todayISO, c.expiryDate);
      if (daysLeft !== null) {
        if (daysLeft < 0) {
          alerts.push({
            contractId: c.id,
            projectId: c.projectId,
            projectName: c.projectName,
            clientName: c.clientName,
            contractPoNumber: c.contractPoNumber || '—',
            type: 'EXPIRED',
            severity: 'high',
            daysToExpiry: daysLeft,
            message: `Contract expired ${Math.abs(daysLeft)} day(s) ago (${c.expiryDate}).`,
          });
        } else if (daysLeft <= expiryAlertDays) {
          alerts.push({
            contractId: c.id,
            projectId: c.projectId,
            projectName: c.projectName,
            clientName: c.clientName,
            contractPoNumber: c.contractPoNumber || '—',
            type: 'EXPIRING_SOON',
            severity: daysLeft <= 15 ? 'high' : 'medium',
            daysToExpiry: daysLeft,
            message: `Contract expires in ${daysLeft} day(s) (${c.expiryDate}).`,
          });
        }
      }
    }
  }

  return alerts.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1));
}

export function suggestRecoveryStageForOverdueDays(
  overdueDays: number,
  settings: LegalRecoverySettings
): LegalRecoveryStage | null {
  const t = settings.triggers;
  if (overdueDays < t.reminder1Days) return null;
  if (overdueDays >= t.judgmentSettlementDays) return 'Judgment/Settlement';
  if (overdueDays >= t.caseFiledDays) return 'Case Filed';
  if (overdueDays >= t.legalNoticeDays) return 'Legal Notice';
  if (overdueDays >= t.finalDemandDays) return 'Final Demand';
  if (overdueDays >= t.reminder2Days) return 'Reminder 2';
  return 'Reminder 1';
}

export function canApproveDoubtfulDebtProvision(params: {
  role: string;
  actorName: string;
  enteredBy?: string;
}): { allowed: boolean; reason?: string } {
  const financeRoles = new Set(['Super Admin', 'Admin', 'General Manager', 'Finance/Payroll Officer', 'Accounts']);
  if (!financeRoles.has(params.role)) {
    return { allowed: false, reason: 'Only Finance or Admin roles can approve doubtful debt provisions.' };
  }
  if (params.enteredBy && params.enteredBy.trim().toLowerCase() === params.actorName.trim().toLowerCase() && params.role !== 'Super Admin') {
    return { allowed: false, reason: 'Finance approver must be different from the user who entered the provision.' };
  }
  return { allowed: true };
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface RenderedRecoveryLetter {
  subject: string;
  bodyText: string;
  html: string;
  includesInterestOrPenalty: boolean;
  legalReviewNotice: string;
}

export function renderRecoveryLetter(params: {
  template: RecoveryLetterTemplateRecord;
  companyName: string;
  invoice: MonthlyInvoiceRecord;
  recoveryCase?: LegalRecoveryCaseRecord | null;
  contract?: ProjectContractTermsRecord | null;
  clientOpenInvoices: MonthlyInvoiceRecord[];
  todayISO: string;
  requestedInterestAmountQAR?: number;
}): RenderedRecoveryLetter {
  const { template, companyName, invoice, contract, clientOpenInvoices, todayISO } = params;
  const overdueDays = Math.max(0, diffDaysISO(invoice.dueDate, todayISO) ?? 0);
  const balanceDue = roundQAR(Number(invoice.balanceDueQAR || 0));

  // STRICT RULE: Never include interest or penalty unless the contract explicitly permits it!
  const allowsInterest = Boolean(contract?.allowsInterestOrPenalty);
  const requestedInterest = roundQAR(Math.max(0, Number(params.requestedInterestAmountQAR || 0)));
  const includesInterestOrPenalty = allowsInterest && requestedInterest > 0;

  const interestClauseText = includesInterestOrPenalty
    ? `Per the signed contract (interest/penalty permitted at ${contract?.interestRatePct ?? 0}%), accrued contractual charge is ${formatQAR(requestedInterest)}.`
    : 'No interest or late payment penalties are applied to this demand.';

  const stmtLines = clientOpenInvoices.map(inv => {
    const days = Math.max(0, diffDaysISO(inv.dueDate, todayISO) ?? 0);
    return `- ${inv.invoiceNo} | Due: ${inv.dueDate} (${days}d overdue) | Balance: ${formatQAR(inv.balanceDueQAR)}`;
  });
  const stmtTotal = roundQAR(clientOpenInvoices.reduce((s, inv) => s + Number(inv.balanceDueQAR || 0), 0));
  const statementText = [
    'STATEMENT OF ACCOUNT (OPEN INVOICES):',
    ...(stmtLines.length > 0 ? stmtLines : [`- ${invoice.invoiceNo} | Due: ${invoice.dueDate} | Balance: ${formatQAR(balanceDue)}`]),
    `Total Open Balance: ${formatQAR(stmtTotal || balanceDue)}`,
  ].join('\n');

  const vars: Record<string, string> = {
    '{{COMPANY_NAME}}': companyName || 'Company',
    '{{CLIENT_NAME}}': invoice.clientName,
    '{{CLIENT_SIGNATORY}}': contract?.clientSignatoryName || 'Authorized Signatory',
    '{{PROJECT_NAME}}': contract?.projectName || invoice.projectName || invoice.siteFilterName || 'Project Services',
    '{{CONTRACT_PO}}': contract?.contractPoNumber || invoice.clientPoRef || '—',
    '{{INVOICE_NO}}': invoice.invoiceNo,
    '{{DUE_DATE}}': invoice.dueDate,
    '{{OVERDUE_DAYS}}': String(overdueDays),
    '{{BALANCE_DUE}}': formatQAR(balanceDue),
    '{{NOTICE_DAYS}}': String(contract?.noticePeriodDays ?? 14),
    '{{GOVERNING_LAW}}': contract?.governingLaw || 'Laws of the State of Qatar',
    '{{DISPUTE_CLAUSE}}': contract?.disputeClause || 'As stated in the signed agreement',
    '{{INTEREST_CLAUSE}}': interestClauseText,
    '{{STATEMENT_OF_ACCOUNT}}': statementText,
  };

  let subject = template.subject;
  let bodyText = template.body;
  for (const [token, value] of Object.entries(vars)) {
    subject = subject.split(token).join(value);
    bodyText = bodyText.split(token).join(value);
  }

  const notice = MANDATORY_LEGAL_REVIEW_NOTICE;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title>
  <style>
    @page { size: A4 portrait; margin: 16mm; }
    body { font-family: Arial, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.55; margin: 0; }
    .banner { background: #fef3c7; border: 2px solid #d97706; color: #92400e; padding: 10px 14px; font-weight: bold; text-align: center; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 16px; }
    h1 { font-size: 16px; margin: 0 0 4px; }
    .meta { color: #475569; font-size: 11px; margin-bottom: 14px; border-bottom: 1px solid #cbd5e1; padding-bottom: 8px; }
    .body { white-space: pre-wrap; word-break: break-word; }
    .footer { margin-top: 28px; font-size: 10px; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 8px; }
  </style></head><body>
    <div class="banner">${escapeHtml(notice)} — DRAFT ONLY (NEVER SENT AUTOMATICALLY)</div>
    <h1>${escapeHtml(companyName || 'Company')}</h1>
    <div class="meta">
      <div><strong>Date:</strong> ${escapeHtml(todayISO)} &nbsp;|&nbsp; <strong>Stage:</strong> ${escapeHtml(template.stage)}</div>
      <div><strong>Subject:</strong> ${escapeHtml(subject)}</div>
    </div>
    <div class="body">${escapeHtml(bodyText)}</div>
    <div class="footer">${escapeHtml(notice)} • Generated internally for manual review and dispatch.</div>
  </body></html>`;

  return {
    subject,
    bodyText,
    html,
    includesInterestOrPenalty,
    legalReviewNotice: notice,
  };
}
