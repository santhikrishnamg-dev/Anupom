import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBudgetVsActualReport,
  buildMonthlyExpenseMatrix,
  enumerateMonthsBetween,
} from './projectReportsEngine';
import { buildDefaultProjectCostCategories } from './projectCostEngine';

test('enumerateMonthsBetween enumerates inclusive YYYY-MM columns', () => {
  assert.deepEqual(enumerateMonthsBetween('2026-10', '2027-01'), ['2026-10', '2026-11', '2026-12', '2027-01']);
});

test('buildMonthlyExpenseMatrix builds months as columns and categories as rows with exact totals', () => {
  const cats = buildDefaultProjectCostCategories();
  const matrix = buildMonthlyExpenseMatrix({
    categories: cats,
    fromMonth: '2026-10',
    toMonth: '2026-12',
    projectId: 'p1',
    projectLabel: 'North Field',
    costs: [
      { id: 'c1', month: '2026-10', projectId: 'p1', categoryId: 'cat-salaries-ot', categoryName: 'Salaries and OT', isOverhead: false, amountQAR: 1000 },
      { id: 'c2', month: '2026-11', projectId: 'p1', categoryId: 'cat-salaries-ot', categoryName: 'Salaries and OT', isOverhead: false, amountQAR: 1500 },
      { id: 'c3', month: '2026-11', projectId: 'p1', categoryId: 'cat-overhead', categoryName: 'Overhead', isOverhead: true, amountQAR: 500 },
      { id: 'c4', month: '2026-11', projectId: 'p2', categoryId: 'cat-food', categoryName: 'Food', isOverhead: false, amountQAR: 9999 },
    ] as any,
  });
  const sal = matrix.rows.find(r => r.categoryId === 'cat-salaries-ot')!;
  assert.equal(sal.monthAmounts['2026-10'], 1000);
  assert.equal(sal.monthAmounts['2026-11'], 1500);
  assert.equal(sal.rowTotal, 2500);
  assert.equal(matrix.columnTotals['2026-11'], 2000);
  assert.equal(matrix.grandTotal, 3000);
});

test('buildBudgetVsActualReport prorates approved budgets and computes variance and utilization', () => {
  const rows = buildBudgetVsActualReport({
    projects: [{ id: 'p1', code: 'PRJ-01', name: 'North Field' } as any],
    budgets: [
      {
        id: 'b1',
        status: 'Approved',
        fiscalYearCode: 'FY2026',
        lines: [{ project: 'PRJ-01', annualTotalQAR: 12000 }],
      } as any,
    ],
    costs: [
      { id: 'c1', month: '2026-10', projectId: 'p1', amountQAR: 1000 },
      { id: 'c2', month: '2026-11', projectId: 'p1', amountQAR: 1500 },
      { id: 'c3', month: '2026-12', projectId: 'p1', amountQAR: 200 },
    ] as any,
    fromMonth: '2026-10',
    toMonth: '2026-12',
    projectId: 'p1',
  });
  assert.equal(rows[0].budgetQAR, 3000); // 12000 * 3/12
  assert.equal(rows[0].actualQAR, 2700);
  assert.equal(rows[0].varianceQAR, 300);
  assert.equal(rows[0].utilizationPct, 90);
});
