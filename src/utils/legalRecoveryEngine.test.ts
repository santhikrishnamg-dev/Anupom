import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultRecoveryTemplates,
  canApproveDoubtfulDebtProvision,
  DEFAULT_LEGAL_RECOVERY_SETTINGS,
  evaluateContractAlerts,
  MANDATORY_LEGAL_REVIEW_NOTICE,
  renderRecoveryLetter,
  suggestRecoveryStageForOverdueDays,
} from './legalRecoveryEngine';

test('evaluateContractAlerts detects expired, expiring soon, and missing signed copy', () => {
  const alerts = evaluateContractAlerts({
    todayISO: '2026-06-15',
    expiryAlertDays: 60,
    contracts: [
      { id: 'c1', projectId: 'p1', projectName: 'Expired Proj', clientName: 'A', contractPoNumber: 'PO1', expiryDate: '2026-06-01' } as any,
      { id: 'c2', projectId: 'p2', projectName: 'Soon Proj', clientName: 'B', contractPoNumber: 'PO2', expiryDate: '2026-07-01', signedCopyName: 'signed.pdf' } as any,
    ],
  });
  assert.ok(alerts.some(a => a.type === 'EXPIRED' && a.projectId === 'p1'));
  assert.ok(alerts.some(a => a.type === 'MISSING_SIGNED_COPY' && a.projectId === 'p1'));
  assert.ok(alerts.some(a => a.type === 'EXPIRING_SOON' && a.projectId === 'p2'));
});

test('suggestRecoveryStageForOverdueDays follows configured triggers', () => {
  assert.equal(suggestRecoveryStageForOverdueDays(3, DEFAULT_LEGAL_RECOVERY_SETTINGS), null);
  assert.equal(suggestRecoveryStageForOverdueDays(10, DEFAULT_LEGAL_RECOVERY_SETTINGS), 'Reminder 1');
  assert.equal(suggestRecoveryStageForOverdueDays(25, DEFAULT_LEGAL_RECOVERY_SETTINGS), 'Reminder 2');
  assert.equal(suggestRecoveryStageForOverdueDays(40, DEFAULT_LEGAL_RECOVERY_SETTINGS), 'Final Demand');
  assert.equal(suggestRecoveryStageForOverdueDays(60, DEFAULT_LEGAL_RECOVERY_SETTINGS), 'Legal Notice');
  assert.equal(suggestRecoveryStageForOverdueDays(90, DEFAULT_LEGAL_RECOVERY_SETTINGS), 'Case Filed');
  assert.equal(suggestRecoveryStageForOverdueDays(150, DEFAULT_LEGAL_RECOVERY_SETTINGS), 'Judgment/Settlement');
});

test('canApproveDoubtfulDebtProvision enforces Finance role and maker != checker', () => {
  assert.equal(canApproveDoubtfulDebtProvision({ role: 'Project Manager', actorName: 'Bob', enteredBy: 'Alice' }).allowed, false);
  assert.equal(canApproveDoubtfulDebtProvision({ role: 'Accounts', actorName: 'Alice', enteredBy: 'Alice' }).allowed, false);
  assert.equal(canApproveDoubtfulDebtProvision({ role: 'Accounts', actorName: 'Bob', enteredBy: 'Alice' }).allowed, true);
});

test('renderRecoveryLetter includes mandatory notice, escapes HTML, and blocks interest unless contract permits', () => {
  const tpl = buildDefaultRecoveryTemplates()[0];
  const invoice: any = {
    id: 'inv1',
    invoiceNo: 'INV-001',
    clientId: 'cl1',
    clientName: 'Client <X>',
    dueDate: '2026-05-01',
    balanceDueQAR: 5000,
  };
  const blocked = renderRecoveryLetter({
    template: tpl,
    companyName: 'Anupom',
    invoice,
    contract: { allowsInterestOrPenalty: false } as any,
    clientOpenInvoices: [invoice],
    todayISO: '2026-06-15',
    requestedInterestAmountQAR: 250,
  });
  assert.equal(blocked.includesInterestOrPenalty, false);
  assert.ok(blocked.bodyText.includes('No interest or late payment penalties'));
  assert.ok(blocked.html.includes(MANDATORY_LEGAL_REVIEW_NOTICE));
  assert.ok(blocked.html.includes('Client &lt;X&gt;') || !blocked.html.includes('Client <X>'));

  const allowed = renderRecoveryLetter({
    template: tpl,
    companyName: 'Anupom',
    invoice,
    contract: { allowsInterestOrPenalty: true, interestRatePct: 5 } as any,
    clientOpenInvoices: [invoice],
    todayISO: '2026-06-15',
    requestedInterestAmountQAR: 250,
  });
  assert.equal(allowed.includesInterestOrPenalty, true);
  assert.ok(allowed.bodyText.includes('250.00'));
});
