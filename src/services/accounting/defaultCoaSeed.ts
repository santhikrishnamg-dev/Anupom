import {
  AccAccountType,
  AccCashFlowClass,
  AccCoaLevel,
  AccDefaultAccountMappings,
  AccNormalBalance,
  AccStatementLine,
} from './accountingTypes';

export interface CoaSeedNode {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  level: AccCoaLevel;
  type: AccAccountType;
  parentId: string | null;
  normalBalance: AccNormalBalance;
  cashFlowClass: AccCashFlowClass;
  statementLine: AccStatementLine;
  allowManualPosting: boolean;
  costCentreRequired: boolean;
  active: boolean;
}

const a = (
  code: string,
  nameEn: string,
  nameAr: string,
  level: AccCoaLevel,
  type: AccAccountType,
  parentCode: string | null,
  normalBalance: AccNormalBalance,
  cashFlowClass: AccCashFlowClass,
  statementLine: AccStatementLine,
  opts?: { allowManualPosting?: boolean; costCentreRequired?: boolean; active?: boolean }
): CoaSeedNode => ({
  id: `acc_${code}`,
  code,
  nameEn,
  nameAr,
  level,
  type,
  parentId: parentCode ? `acc_${parentCode}` : null,
  normalBalance,
  cashFlowClass,
  statementLine,
  allowManualPosting: opts?.allowManualPosting ?? (level === 'Posting'),
  costCentreRequired: opts?.costCentreRequired ?? false,
  active: opts?.active ?? true,
});

export const DEFAULT_IFRS_COA_SEED: CoaSeedNode[] = [
  // ======================== 1000 ASSETS ========================
  a('1000', 'Assets', 'الأصول', 'Class', 'Asset', null, 'Debit', 'None', 'BS-CashAndBank', { allowManualPosting: false }),
  a('1100', 'Current Assets', 'الأصول المتداولة', 'Group', 'Asset', '1000', 'Debit', 'None', 'BS-CashAndBank', { allowManualPosting: false }),
  a('1110', 'Cash and Bank Balances', 'النقد والأرصدة البنكية', 'Control', 'Asset', '1100', 'Debit', 'CashEquivalent', 'BS-CashAndBank', { allowManualPosting: false }),
  a('1111', 'Cash on Hand', 'النقد بالصندوق', 'Posting', 'Asset', '1110', 'Debit', 'CashEquivalent', 'BS-CashAndBank'),
  a('1112', 'Petty Cash', 'العهدة النقدية المصغرة', 'Posting', 'Asset', '1110', 'Debit', 'CashEquivalent', 'BS-CashAndBank'),
  a('1113', 'Bank Accounts — Operating', 'الحسابات البنكية التشغيلية', 'Posting', 'Asset', '1110', 'Debit', 'CashEquivalent', 'BS-CashAndBank'),
  a('1114', 'Bank Account — WPS Payroll Clearing', 'حساب البنك — نظام حماية الأجور', 'Posting', 'Asset', '1110', 'Debit', 'CashEquivalent', 'BS-CashAndBank'),

  a('1120', 'Receivables & Post-Dated Cheques', 'الذمم المدينة والشيكات الآجلة', 'Control', 'Asset', '1100', 'Debit', 'Operating', 'BS-TradeAndOtherReceivables', { allowManualPosting: false }),
  a('1121', 'PDC Receivable', 'أوراق قبض / شيكات مؤجلة التحصيل', 'Posting', 'Asset', '1120', 'Debit', 'Operating', 'BS-TradeAndOtherReceivables'),
  a('1122', 'Trade Receivables', 'الذمم المدينة التجارية', 'Posting', 'Asset', '1120', 'Debit', 'Operating', 'BS-TradeAndOtherReceivables', { allowManualPosting: false }),
  a('1123', 'Retention Receivable', 'محتجزات ضمان لدى العملاء', 'Posting', 'Asset', '1120', 'Debit', 'Operating', 'BS-TradeAndOtherReceivables'),
  a('1124', 'Allowance for Expected Credit Losses (ECL)', 'مخصص خسائر الائتمان المتوقعة', 'Posting', 'Asset', '1120', 'Credit', 'Operating', 'BS-TradeAndOtherReceivables'),

  a('1130', 'Staff Advances & Prepayments', 'سلف الموظفين والمصروفات المدفوعة مقدماً', 'Control', 'Asset', '1100', 'Debit', 'Operating', 'BS-PrepaymentsAndAdvances', { allowManualPosting: false }),
  a('1131', 'Staff Loans and Advances', 'قروض وسلف الموظفين', 'Posting', 'Asset', '1130', 'Debit', 'Operating', 'BS-PrepaymentsAndAdvances'),
  a('1132', 'Prepayments — Visa, QID & Ministry Fees', 'مدفوعات مقدمة — التأشيرات والإقامة ورسوم الوزارة', 'Posting', 'Asset', '1130', 'Debit', 'Operating', 'BS-PrepaymentsAndAdvances'),
  a('1133', 'Prepayments — Insurance', 'مدفوعات مقدمة — التأمين', 'Posting', 'Asset', '1130', 'Debit', 'Operating', 'BS-PrepaymentsAndAdvances'),
  a('1134', 'Prepayments — Rent & Facilities', 'مدفوعات مقدمة — الإيجارات', 'Posting', 'Asset', '1130', 'Debit', 'Operating', 'BS-PrepaymentsAndAdvances'),
  a('1135', 'Advances to Suppliers', 'دفعات مقدمة للموردين', 'Posting', 'Asset', '1130', 'Debit', 'Operating', 'BS-PrepaymentsAndAdvances'),

  a('1140', 'Inventory & Other Current Assets', 'المخزون والأصول المتداولة الأخرى', 'Control', 'Asset', '1100', 'Debit', 'Operating', 'BS-Inventory', { allowManualPosting: false }),
  a('1141', 'Inventory & Site Consumables', 'المخزون والمواد الاستهلاكية', 'Posting', 'Asset', '1140', 'Debit', 'Operating', 'BS-Inventory'),
  a('1142', 'Other Receivables', 'ذمم مدينة أخرى', 'Posting', 'Asset', '1140', 'Debit', 'Operating', 'BS-TradeAndOtherReceivables'),
  a('1143', 'Input VAT Recoverable (Placeholder)', 'ضريبة القيمة المضافة المدخلة (غير مفعل)', 'Posting', 'Asset', '1140', 'Debit', 'Operating', 'BS-TradeAndOtherReceivables', { active: false }),

  a('1200', 'Non-Current Assets', 'الأصول غير المتداولة', 'Group', 'Asset', '1000', 'Debit', 'Investing', 'BS-PropertyPlantEquipment', { allowManualPosting: false }),
  a('1210', 'Property, Plant and Equipment (PPE)', 'الممتلكات والمنشآت والمعدات', 'Control', 'Asset', '1200', 'Debit', 'Investing', 'BS-PropertyPlantEquipment', { allowManualPosting: false }),
  a('1211', 'Land and Buildings', 'الأراضي والمباني', 'Posting', 'Asset', '1210', 'Debit', 'Investing', 'BS-PropertyPlantEquipment'),
  a('1212', 'Accumulated Depreciation — Land and Buildings', 'مجمع إهلاك — الأراضي والمباني', 'Posting', 'Asset', '1210', 'Credit', 'Operating', 'BS-PropertyPlantEquipment', { allowManualPosting: false }),
  a('1213', 'Leasehold Improvements', 'تحسينات العقارات المستأجرة', 'Posting', 'Asset', '1210', 'Debit', 'Investing', 'BS-PropertyPlantEquipment'),
  a('1214', 'Accumulated Depreciation — Leasehold Improvements', 'مجمع إهلاك — تحسينات العقارات المستأجرة', 'Posting', 'Asset', '1210', 'Credit', 'Operating', 'BS-PropertyPlantEquipment', { allowManualPosting: false }),
  a('1215', 'Furniture and Fixtures', 'الأثاث والتجهيزات', 'Posting', 'Asset', '1210', 'Debit', 'Investing', 'BS-PropertyPlantEquipment'),
  a('1216', 'Accumulated Depreciation — Furniture and Fixtures', 'مجمع إهلاك — الأثاث والتجهيزات', 'Posting', 'Asset', '1210', 'Credit', 'Operating', 'BS-PropertyPlantEquipment', { allowManualPosting: false }),
  a('1217', 'Office Equipment', 'الأجهزة المكتبية', 'Posting', 'Asset', '1210', 'Debit', 'Investing', 'BS-PropertyPlantEquipment'),
  a('1218', 'Accumulated Depreciation — Office Equipment', 'مجمع إهلاك — الأجهزة المكتبية', 'Posting', 'Asset', '1210', 'Credit', 'Operating', 'BS-PropertyPlantEquipment', { allowManualPosting: false }),
  a('1219', 'IT Equipment & Software Hardware', 'معدات تقنية المعلومات', 'Posting', 'Asset', '1210', 'Debit', 'Investing', 'BS-PropertyPlantEquipment'),
  a('1220', 'Accumulated Depreciation — IT Equipment', 'مجمع إهلاك — معدات تقنية المعلومات', 'Posting', 'Asset', '1210', 'Credit', 'Operating', 'BS-PropertyPlantEquipment', { allowManualPosting: false }),
  a('1221', 'Motor Vehicles', 'المركبات والآليات', 'Posting', 'Asset', '1210', 'Debit', 'Investing', 'BS-PropertyPlantEquipment'),
  a('1222', 'Accumulated Depreciation — Motor Vehicles', 'مجمع إهلاك — المركبات والآليات', 'Posting', 'Asset', '1210', 'Credit', 'Operating', 'BS-PropertyPlantEquipment', { allowManualPosting: false }),
  a('1223', 'Tools and Machinery', 'العدد والآلات والمعدات الهندسية', 'Posting', 'Asset', '1210', 'Debit', 'Investing', 'BS-PropertyPlantEquipment'),
  a('1224', 'Accumulated Depreciation — Tools and Machinery', 'مجمع إهلاك — العدد والآلات', 'Posting', 'Asset', '1210', 'Credit', 'Operating', 'BS-PropertyPlantEquipment', { allowManualPosting: false }),
  a('1225', 'Capital Work in Progress (CWIP)', 'أعمال رأسمالية تحت التنفيذ', 'Posting', 'Asset', '1210', 'Debit', 'Investing', 'BS-PropertyPlantEquipment'),

  a('1230', 'Intangibles, Right-of-Use & Deposits', 'الأصول غير الملموسة وحق الاستخدام والودائع', 'Control', 'Asset', '1200', 'Debit', 'Investing', 'BS-IntangiblesAndROU', { allowManualPosting: false }),
  a('1231', 'Intangible Assets', 'الأصول غير الملموسة', 'Posting', 'Asset', '1230', 'Debit', 'Investing', 'BS-IntangiblesAndROU'),
  a('1232', 'Accumulated Amortization — Intangibles', 'مجمع إطفاء — الأصول غير الملموسة', 'Posting', 'Asset', '1230', 'Credit', 'Operating', 'BS-IntangiblesAndROU', { allowManualPosting: false }),
  a('1233', 'Right-of-Use Assets (IFRS 16)', 'أصول حق الاستخدام', 'Posting', 'Asset', '1230', 'Debit', 'Investing', 'BS-IntangiblesAndROU'),
  a('1234', 'Accumulated Depreciation — Right-of-Use Assets', 'مجمع إهلاك — أصول حق الاستخدام', 'Posting', 'Asset', '1230', 'Credit', 'Operating', 'BS-IntangiblesAndROU', { allowManualPosting: false }),
  a('1235', 'Security Deposits & Guarantees', 'ودائع الضمان والتأمينات المستردة', 'Posting', 'Asset', '1230', 'Debit', 'Investing', 'BS-OtherNonCurrentAssets'),

  // ======================== 2000 LIABILITIES ========================
  a('2000', 'Liabilities', 'الالتزامات', 'Class', 'Liability', null, 'Credit', 'None', 'BS-TradeAndOtherPayables', { allowManualPosting: false }),
  a('2100', 'Current Liabilities', 'الالتزامات المتداولة', 'Group', 'Liability', '2000', 'Credit', 'None', 'BS-TradeAndOtherPayables', { allowManualPosting: false }),
  a('2110', 'Trade Payables & Retentions', 'الذمم الدائنة والمحتجزات', 'Control', 'Liability', '2100', 'Credit', 'Operating', 'BS-TradeAndOtherPayables', { allowManualPosting: false }),
  a('2111', 'Trade Payables', 'الذمم الدائنة للموردين', 'Posting', 'Liability', '2110', 'Credit', 'Operating', 'BS-TradeAndOtherPayables', { allowManualPosting: false }),
  a('2112', 'PDC Payable', 'أوراق دفع / شيكات مؤجلة الصرف', 'Posting', 'Liability', '2110', 'Credit', 'Operating', 'BS-TradeAndOtherPayables'),
  a('2113', 'Retention Payable', 'محتجزات ضمان للمقاولين والموردين', 'Posting', 'Liability', '2110', 'Credit', 'Operating', 'BS-TradeAndOtherPayables'),
  a('2114', 'Advances from Customers', 'دفعات مقدمة من العملاء', 'Posting', 'Liability', '2110', 'Credit', 'Operating', 'BS-TradeAndOtherPayables'),

  a('2120', 'Accruals & Payroll Liabilities', 'المستحقات والتزامات الرواتب', 'Control', 'Liability', '2100', 'Credit', 'Operating', 'BS-PayrollAndProvisions', { allowManualPosting: false }),
  a('2121', 'Accrued Expenses', 'مصروفات مستحقة', 'Posting', 'Liability', '2120', 'Credit', 'Operating', 'BS-PayrollAndProvisions'),
  a('2122', 'Accrued Salaries & Wages', 'رواتب وأجور مستحقة', 'Posting', 'Liability', '2120', 'Credit', 'Operating', 'BS-PayrollAndProvisions'),
  a('2123', 'WPS Salary Payable', 'رواتب مستحقة الدفع — نظام حماية الأجور', 'Posting', 'Liability', '2120', 'Credit', 'Operating', 'BS-PayrollAndProvisions'),
  a('2124', 'Leave and Air-Ticket Provision', 'مخصص الإجازات وتذاكر السفر', 'Posting', 'Liability', '2120', 'Credit', 'Operating', 'BS-PayrollAndProvisions'),

  a('2130', 'Tax Payables & Related Parties', 'الضرائب المستحقة والأطراف ذات العلاقة', 'Control', 'Liability', '2100', 'Credit', 'Operating', 'BS-TaxLiabilities', { allowManualPosting: false }),
  a('2131', 'Withholding Tax (WHT) Payable', 'ضريبة الاستقطاع المستحقة', 'Posting', 'Liability', '2130', 'Credit', 'Operating', 'BS-TaxLiabilities'),
  a('2132', 'Corporate Income Tax Payable', 'ضريبة الدخل المستحقة', 'Posting', 'Liability', '2130', 'Credit', 'Operating', 'BS-TaxLiabilities'),
  a('2133', 'Output VAT Payable (Placeholder)', 'ضريبة القيمة المضافة المخرجة (غير مفعل)', 'Posting', 'Liability', '2130', 'Credit', 'Operating', 'BS-TaxLiabilities', { active: false }),
  a('2134', 'VAT Settlement / Clearing (Placeholder)', 'حساب تسوية ضريبة القيمة المضافة (غير مفعل)', 'Posting', 'Liability', '2130', 'Credit', 'Operating', 'BS-TaxLiabilities', { active: false }),
  a('2135', 'Due to Related Parties', 'مستحق لأطراف ذات علاقة', 'Posting', 'Liability', '2130', 'Credit', 'Financing', 'BS-TradeAndOtherPayables'),

  a('2140', 'Short-Term Borrowings & Current Leases', 'القروض قصيرة الأجل والتزامات الإيجار الجارية', 'Control', 'Liability', '2100', 'Credit', 'Financing', 'BS-BorrowingsAndLeases', { allowManualPosting: false }),
  a('2141', 'Bank Overdraft & Short-Term Loans', 'سحب على المكشوف وقروض قصيرة الأجل', 'Posting', 'Liability', '2140', 'Credit', 'Financing', 'BS-BorrowingsAndLeases'),
  a('2142', 'Lease Liabilities — Current', 'التزامات عقود الإيجار — متداولة', 'Posting', 'Liability', '2140', 'Credit', 'Financing', 'BS-BorrowingsAndLeases'),

  a('2200', 'Non-Current Liabilities', 'الالتزامات غير المتداولة', 'Group', 'Liability', '2000', 'Credit', 'Financing', 'BS-NonCurrentProvisionsAndDebt', { allowManualPosting: false }),
  a('2210', 'Long-Term Provisions, Debt & Tax', 'المخصصات طويلة الأجل والقروض والضرائب المؤجلة', 'Control', 'Liability', '2200', 'Credit', 'Operating', 'BS-NonCurrentProvisionsAndDebt', { allowManualPosting: false }),
  a('2211', 'End-of-Service Benefit (EOSB) Provision', 'مخصص مكافأة نهاية الخدمة', 'Posting', 'Liability', '2210', 'Credit', 'Operating', 'BS-NonCurrentProvisionsAndDebt'),
  a('2212', 'Long-Term Loans & Facilities', 'قروض وتسهيلات طويلة الأجل', 'Posting', 'Liability', '2210', 'Credit', 'Financing', 'BS-NonCurrentProvisionsAndDebt'),
  a('2213', 'Lease Liabilities — Non-Current', 'التزامات عقود الإيجار — غير متداولة', 'Posting', 'Liability', '2210', 'Credit', 'Financing', 'BS-NonCurrentProvisionsAndDebt'),
  a('2214', 'Deferred Tax Liabilities', 'التزامات ضريبية مؤجلة', 'Posting', 'Liability', '2210', 'Credit', 'Operating', 'BS-NonCurrentProvisionsAndDebt'),

  // ======================== 3000 EQUITY ========================
  a('3000', 'Equity', 'حقوق الملكية', 'Class', 'Equity', null, 'Credit', 'Financing', 'BS-ShareCapitalAndReserves', { allowManualPosting: false }),
  a('3100', 'Share Capital & Reserves', 'رأس المال والاحتياطيات والأرباح المحتجزة', 'Group', 'Equity', '3000', 'Credit', 'Financing', 'BS-ShareCapitalAndReserves', { allowManualPosting: false }),
  a('3110', 'Owners Equity Control', 'حسابات حقوق الملكية', 'Control', 'Equity', '3100', 'Credit', 'Financing', 'BS-ShareCapitalAndReserves', { allowManualPosting: false }),
  a('3111', 'Share Capital', 'رأس المال', 'Posting', 'Equity', '3110', 'Credit', 'Financing', 'BS-ShareCapitalAndReserves'),
  a('3112', 'Statutory / Legal Reserve', 'الاحتياطي القانوني', 'Posting', 'Equity', '3110', 'Credit', 'Financing', 'BS-ShareCapitalAndReserves'),
  a('3113', 'Retained Earnings', 'الأرباح المبقاة / المحتجزة', 'Posting', 'Equity', '3110', 'Credit', 'None', 'BS-RetainedEarnings'),
  a('3114', 'Current Year Earnings (Closing)', 'أرباح / خسائر العام الحالي', 'Posting', 'Equity', '3110', 'Credit', 'None', 'BS-RetainedEarnings', { allowManualPosting: false }),
  a('3115', 'Partners / Shareholder Current Account', 'جاري الشركاء', 'Posting', 'Equity', '3110', 'Credit', 'Financing', 'BS-ShareCapitalAndReserves'),
  a('3119', 'Opening Balance Equity', 'حساب تسوية الأرصدة الافتتاحية', 'Posting', 'Equity', '3110', 'Credit', 'None', 'BS-RetainedEarnings', { allowManualPosting: false }),

  // ======================== 4000 REVENUE ========================
  a('4000', 'Revenue', 'الإيرادات', 'Class', 'Revenue', null, 'Credit', 'Operating', 'IS-Revenue', { allowManualPosting: false }),
  a('4100', 'Operating Revenue', 'الإيرادات التشغيلية', 'Group', 'Revenue', '4000', 'Credit', 'Operating', 'IS-Revenue', { allowManualPosting: false }),
  a('4110', 'Contract & Service Revenue', 'إيرادات العقود والخدمات', 'Control', 'Revenue', '4100', 'Credit', 'Operating', 'IS-Revenue', { allowManualPosting: false }),
  a('4111', 'Contracting & Project Revenue', 'إيرادات المقاولات والمشاريع', 'Posting', 'Revenue', '4110', 'Credit', 'Operating', 'IS-Revenue', { costCentreRequired: true }),
  a('4112', 'Manpower & Management Services Revenue', 'إيرادات خدمات القوى العاملة والإدارة', 'Posting', 'Revenue', '4110', 'Credit', 'Operating', 'IS-Revenue', { costCentreRequired: true }),
  a('4113', 'Equipment Rental & Trading Revenue', 'إيرادات تأجير المعدات والتجارة', 'Posting', 'Revenue', '4110', 'Credit', 'Operating', 'IS-Revenue'),
  a('4114', 'Other Operating Revenue', 'إيرادات تشغيلية أخرى', 'Posting', 'Revenue', '4110', 'Credit', 'Operating', 'IS-Revenue'),
  a('4115', 'Sales Discounts & Credit Notes', 'خصومات المبيعات وإشعارات الدائن', 'Posting', 'Revenue', '4110', 'Debit', 'Operating', 'IS-Revenue'),

  // ======================== 5000 COST OF SALES ========================
  a('5000', 'Cost of Sales', 'تكلفة الإيرادات / المبيعات', 'Class', 'COGS', null, 'Debit', 'Operating', 'IS-CostOfSales', { allowManualPosting: false }),
  a('5100', 'Direct Project & Service Costs', 'التكاليف المباشرة للمشاريع والخدمات', 'Group', 'COGS', '5000', 'Debit', 'Operating', 'IS-CostOfSales', { allowManualPosting: false }),
  a('5110', 'Direct Cost Control', 'حسابات التكاليف المباشرة', 'Control', 'COGS', '5100', 'Debit', 'Operating', 'IS-CostOfSales', { allowManualPosting: false }),
  a('5111', 'Direct Labour & Site Payroll', 'العمالة المباشرة ورواتب المواقع', 'Posting', 'COGS', '5110', 'Debit', 'Operating', 'IS-CostOfSales', { costCentreRequired: true }),
  a('5112', 'Subcontractor Costs', 'تكاليف مقاولي الباطن', 'Posting', 'COGS', '5110', 'Debit', 'Operating', 'IS-CostOfSales', { costCentreRequired: true }),
  a('5113', 'Direct Materials & Site Consumables', 'المواد المباشرة والمستهلكات', 'Posting', 'COGS', '5110', 'Debit', 'Operating', 'IS-CostOfSales', { costCentreRequired: true }),
  a('5114', 'Equipment Hire & Site Machinery', 'إيجار المعدات والآليات بالمواقع', 'Posting', 'COGS', '5110', 'Debit', 'Operating', 'IS-CostOfSales', { costCentreRequired: true }),
  a('5115', 'Mobilization, Visa & Site Logistics', 'تكاليف الاستقدام والتأشيرات واللوجستيات', 'Posting', 'COGS', '5110', 'Debit', 'Operating', 'IS-CostOfSales', { costCentreRequired: true }),
  a('5116', 'Project Fuel & Transportation', 'الوقود والنقل للمشاريع', 'Posting', 'COGS', '5110', 'Debit', 'Operating', 'IS-CostOfSales', { costCentreRequired: true }),

  // ======================== 6000 OPERATING EXPENSES ========================
  a('6000', 'Operating Expenses', 'المصروفات التشغيلية والإدارية', 'Class', 'OperatingExpense', null, 'Debit', 'Operating', 'IS-OperatingExpenses', { allowManualPosting: false }),
  a('6100', 'General & Administrative Expenses', 'المصروفات العمومية والإدارية', 'Group', 'OperatingExpense', '6000', 'Debit', 'Operating', 'IS-OperatingExpenses', { allowManualPosting: false }),
  a('6110', 'Staff, Office & Depreciation Expenses', 'مصروفات الموظفين والمكتب والإهلاك', 'Control', 'OperatingExpense', '6100', 'Debit', 'Operating', 'IS-OperatingExpenses', { allowManualPosting: false }),
  a('6111', 'Administrative Salaries & Allowances', 'الرواتب والبدلات الإدارية', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),
  a('6112', 'EOSB & Leave Provision Expense', 'مصروف مخصص نهاية الخدمة والإجازات', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),
  a('6113', 'Rent & Office Facilities', 'الإيجارات ومرافق المكتب', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),
  a('6114', 'Utilities & Telecommunications', 'الكهرباء والمياه والاتصالات', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),
  a('6115', 'Insurance Expense', 'مصروفات التأمين', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),
  a('6116', 'Government, Visa, QID & Legal Fees', 'رسوم الجهات الحكومية والإقامات والقانونية', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),
  a('6117', 'Repairs, Maintenance & Fleet Operating', 'الصيانة والإصلاح وتشغيل الأسطول', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),
  a('6118', 'Professional, Audit & Consultancy Fees', 'الأتعاب المهنية والتدقيق والاستشارات', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),
  a('6119', 'Marketing, Travel & General Admin', 'التسويق والسفر والمصروفات الإدارية المتنوعة', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),
  a('6120', 'Depreciation & Amortization Expense', 'مصروف الإهلاك والإطفاء', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-DepreciationAmortization'),
  a('6121', 'Expected Credit Loss / Bad Debt Expense', 'مصروف خسائر الائتمان المتوقعة / الديون المعدومة', 'Posting', 'OperatingExpense', '6110', 'Debit', 'Operating', 'IS-OperatingExpenses'),

  // ======================== 7000 FINANCE AND OTHER ========================
  a('7000', 'Finance and Other Income / Expense', 'الإيرادات والمصروفات التمويلية والأخرى', 'Class', 'FinanceOther', null, 'Debit', 'Financing', 'IS-FinanceAndOther', { allowManualPosting: false }),
  a('7100', 'Finance Costs, FX & Income Tax', 'التكاليف التمويلية وفروق العملة والضرائب', 'Group', 'FinanceOther', '7000', 'Debit', 'Financing', 'IS-FinanceAndOther', { allowManualPosting: false }),
  a('7110', 'Finance & Non-Operating Control', 'حسابات التمويل والإيرادات والمصروفات الأخرى', 'Control', 'FinanceOther', '7100', 'Debit', 'Financing', 'IS-FinanceAndOther', { allowManualPosting: false }),
  a('7111', 'Bank Charges & Commission', 'الرسوم والعمولات البنكية', 'Posting', 'FinanceOther', '7110', 'Debit', 'Operating', 'IS-FinanceAndOther'),
  a('7112', 'Interest & Finance Costs', 'الفوائد وتكاليف التمويل', 'Posting', 'FinanceOther', '7110', 'Debit', 'Financing', 'IS-FinanceAndOther'),
  a('7113', 'Lease Finance Charges (IFRS 16)', 'أعباء تمويل عقود الإيجار', 'Posting', 'FinanceOther', '7110', 'Debit', 'Financing', 'IS-FinanceAndOther'),
  a('7114', 'Foreign Exchange Gain / (Loss)', 'أرباح / خسائر فروق العملة', 'Posting', 'FinanceOther', '7110', 'Credit', 'Operating', 'IS-FinanceAndOther'),
  a('7115', 'Gain / (Loss) on Disposal of Assets', 'أرباح / خسائر استبعاد الأصول', 'Posting', 'FinanceOther', '7110', 'Credit', 'Investing', 'IS-FinanceAndOther'),
  a('7116', 'Other Non-Operating Income', 'إيرادات غير تشغيلية أخرى', 'Posting', 'FinanceOther', '7110', 'Credit', 'Operating', 'IS-FinanceAndOther'),
  a('7117', 'Corporate Income Tax Expense', 'مصروف ضريبة الدخل للشركات', 'Posting', 'FinanceOther', '7110', 'Debit', 'Operating', 'IS-IncomeTax'),
];

export const DEFAULT_ACCOUNT_MAPPING_CODES: Record<keyof AccDefaultAccountMappings, string> = {
  arControlAccountId: 'acc_1122',
  apControlAccountId: 'acc_2111',
  retainedEarningsAccountId: 'acc_3113',
  currentYearEarningsAccountId: 'acc_3114',
  openingBalanceEquityAccountId: 'acc_3119',
  fxGainLossAccountId: 'acc_7114',
  bankChargesAccountId: 'acc_7111',
  eosbProvisionAccountId: 'acc_2211',
  salariesPayableAccountId: 'acc_2122',
  wpsPayableAccountId: 'acc_2123',
  leaveTicketProvisionAccountId: 'acc_2124',
  pettyCashAccountId: 'acc_1112',
  cashOnHandAccountId: 'acc_1111',
  defaultBankAccountId: 'acc_1113',
  retentionReceivableAccountId: 'acc_1123',
  retentionPayableAccountId: 'acc_2113',
  whtPayableAccountId: 'acc_2131',
  incomeTaxPayableAccountId: 'acc_2132',
  vatInputAccountId: 'acc_1143',
  vatOutputAccountId: 'acc_2133',
  advanceToSuppliersAccountId: 'acc_1135',
  advanceFromCustomersAccountId: 'acc_2114',
  staffLoansAccountId: 'acc_1131',
  depreciationExpenseAccountId: 'acc_6120',
  pdcReceivableAccountId: 'acc_1121',
  eclAllowanceAccountId: 'acc_1124',
  badDebtExpenseAccountId: 'acc_6121',
  defaultRevenueAccountId: 'acc_4111',
  salesDiscountsAccountId: 'acc_4115',
  pdcPayableAccountId: 'acc_2112',
  prepaidVisaAccountId: 'acc_1132',
  visaExpenseAccountId: 'acc_6116',
  defaultExpenseAccountId: 'acc_6119',
  cwipAccountId: 'acc_1225',
  assetDisposalGainLossAccountId: 'acc_7115',
  inventoryAccountId: 'acc_1141',
  inventoryCogsAccountId: 'acc_5113',
  fleetFuelAccountId: 'acc_5116',
  fleetMaintenanceAccountId: 'acc_6117',
};
