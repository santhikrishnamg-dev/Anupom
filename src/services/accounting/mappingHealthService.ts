import { fetchAccountingSettings } from './accountingSettingsService';
import {
  AccAccount,
  AccAccountType,
  AccDefaultAccountMappings,
  AccPayrollComponentMappings,
  AccSettings,
  DEFAULT_PAYROLL_COMPONENT_MAPPINGS,
} from './accountingTypes';
import { fetchChartOfAccounts } from './coaService';

export type AccMappingModuleKey =
  | 'core'
  | 'ar'
  | 'ap'
  | 'banking'
  | 'fixedAssets'
  | 'payroll'
  | 'tax'
  | 'vat'
  | 'legalReserve'
  | 'operations';

export interface MappingCheckSpec {
  id: string;
  module: AccMappingModuleKey;
  moduleLabel: string;
  label: string;
  accountId: string;
  expectedTypes: AccAccountType[];
  settingsTab: 'mappings' | 'external';
  fieldKey?: keyof AccDefaultAccountMappings | 'legalReserveAccountId' | 'shareCapitalAccountId' | 'incomeTaxExpenseAccountId';
  externalSubModule?: 'acc-assets' | 'acc-payroll-posting' | 'acc-tax';
  optional?: boolean;
}

export interface MappingHealthItem extends MappingCheckSpec {
  ok: boolean;
  skipped?: boolean;
  accountCode?: string;
  accountName?: string;
  actualType?: AccAccountType;
  actualLevel?: string;
  active?: boolean;
  issue?: string;
}

export interface MappingHealthReport {
  allOk: boolean;
  checkedAt: string;
  totalCount: number;
  failedCount: number;
  items: MappingHealthItem[];
  failedItems: MappingHealthItem[];
}

export interface ExtraMappingCheck {
  label: string;
  module?: AccMappingModuleKey;
  accountId: string;
  expectedTypes?: AccAccountType[];
}

const EXPENSE_TYPES: AccAccountType[] = ['OperatingExpense', 'COGS', 'FinanceOther'];
const BANK_ASSET_TYPES: AccAccountType[] = ['Asset'];
const ANY_POSTING_TYPES: AccAccountType[] = [
  'Asset',
  'Liability',
  'Equity',
  'Revenue',
  'COGS',
  'OperatingExpense',
  'FinanceOther',
];

export function evaluateSingleAccountMapping(
  spec: MappingCheckSpec,
  accountMap: Map<string, AccAccount>
): MappingHealthItem {
  const id = (spec.accountId || '').trim();
  if (!id) {
    return {
      ...spec,
      ok: Boolean(spec.optional),
      skipped: Boolean(spec.optional),
      issue: spec.optional ? undefined : `${spec.label}: no GL account mapped.`,
    };
  }

  const acc = accountMap.get(id);
  if (!acc) {
    return {
      ...spec,
      ok: false,
      issue: `${spec.label}: mapped account "${id}" does not exist in Chart of Accounts.`,
    };
  }
  if (!acc.active) {
    return {
      ...spec,
      ok: false,
      accountCode: acc.code,
      accountName: acc.nameEn,
      actualType: acc.type,
      actualLevel: acc.level,
      active: acc.active,
      issue: `${spec.label}: account ${acc.code} (${acc.nameEn}) is Inactive.`,
    };
  }
  if (acc.level !== 'Posting') {
    return {
      ...spec,
      ok: false,
      accountCode: acc.code,
      accountName: acc.nameEn,
      actualType: acc.type,
      actualLevel: acc.level,
      active: acc.active,
      issue: `${spec.label}: account ${acc.code} (${acc.nameEn}) is a ${acc.level} header, not a Posting account.`,
    };
  }
  if (spec.expectedTypes.length > 0 && !spec.expectedTypes.includes(acc.type)) {
    return {
      ...spec,
      ok: false,
      accountCode: acc.code,
      accountName: acc.nameEn,
      actualType: acc.type,
      actualLevel: acc.level,
      active: acc.active,
      issue: `${spec.label}: account ${acc.code} (${acc.nameEn}) has type "${acc.type}", expected ${spec.expectedTypes.join(' or ')}.`,
    };
  }

  return {
    ...spec,
    ok: true,
    accountCode: acc.code,
    accountName: acc.nameEn,
    actualType: acc.type,
    actualLevel: acc.level,
    active: acc.active,
  };
}

export function buildMappingSpecs(settings: AccSettings, includeVatWhenDisabled = false): MappingCheckSpec[] {
  const m = settings.defaultMappings;
  const p: AccPayrollComponentMappings = {
    ...DEFAULT_PAYROLL_COMPONENT_MAPPINGS,
    ...(settings.payrollMappings || {}),
  };
  const vatEnabled = Boolean(settings.taxSettings?.vatEnabled);

  const specs: MappingCheckSpec[] = [
    // CORE / GL
    {
      id: 'core.retainedEarnings',
      module: 'core',
      moduleLabel: 'Core & Year-End',
      label: 'Retained Earnings',
      accountId: m.retainedEarningsAccountId || 'acc_3113',
      expectedTypes: ['Equity'],
      settingsTab: 'mappings',
      fieldKey: 'retainedEarningsAccountId',
    },
    {
      id: 'core.currentYearEarnings',
      module: 'core',
      moduleLabel: 'Core & Year-End',
      label: 'Current Year Earnings',
      accountId: m.currentYearEarningsAccountId || 'acc_3114',
      expectedTypes: ['Equity'],
      settingsTab: 'mappings',
      fieldKey: 'currentYearEarningsAccountId',
    },
    {
      id: 'core.openingBalanceEquity',
      module: 'core',
      moduleLabel: 'Core & Year-End',
      label: 'Opening Balance Equity',
      accountId: m.openingBalanceEquityAccountId || 'acc_3115',
      expectedTypes: ['Equity'],
      settingsTab: 'mappings',
      fieldKey: 'openingBalanceEquityAccountId',
    },
    {
      id: 'core.fxGainLoss',
      module: 'core',
      moduleLabel: 'Core & Year-End',
      label: 'FX Gain / (Loss)',
      accountId: m.fxGainLossAccountId || 'acc_7112',
      expectedTypes: ['FinanceOther', 'OperatingExpense', 'Revenue'],
      settingsTab: 'mappings',
      fieldKey: 'fxGainLossAccountId',
    },

    // AR
    {
      id: 'ar.control',
      module: 'ar',
      moduleLabel: 'Accounts Receivable (AR)',
      label: 'Accounts Receivable (AR Control)',
      accountId: m.arControlAccountId || 'acc_1121',
      expectedTypes: ['Asset'],
      settingsTab: 'mappings',
      fieldKey: 'arControlAccountId',
    },
    {
      id: 'ar.retentionReceivable',
      module: 'ar',
      moduleLabel: 'Accounts Receivable (AR)',
      label: 'Retention Receivable',
      accountId: m.retentionReceivableAccountId || 'acc_1122',
      expectedTypes: ['Asset'],
      settingsTab: 'mappings',
      fieldKey: 'retentionReceivableAccountId',
    },
    {
      id: 'ar.pdcReceivable',
      module: 'ar',
      moduleLabel: 'Accounts Receivable (AR)',
      label: 'PDC Receivable',
      accountId: m.pdcReceivableAccountId || 'acc_1123',
      expectedTypes: ['Asset'],
      settingsTab: 'mappings',
      fieldKey: 'pdcReceivableAccountId',
    },
    {
      id: 'ar.eclAllowance',
      module: 'ar',
      moduleLabel: 'Accounts Receivable (AR)',
      label: 'Allowance for Expected Credit Losses (ECL)',
      accountId: m.eclAllowanceAccountId || 'acc_1124',
      expectedTypes: ['Asset'],
      settingsTab: 'mappings',
      fieldKey: 'eclAllowanceAccountId',
    },
    {
      id: 'ar.advanceFromCustomers',
      module: 'ar',
      moduleLabel: 'Accounts Receivable (AR)',
      label: 'Advances from Customers',
      accountId: m.advanceFromCustomersAccountId || 'acc_2141',
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'advanceFromCustomersAccountId',
    },
    {
      id: 'ar.defaultRevenue',
      module: 'ar',
      moduleLabel: 'Accounts Receivable (AR)',
      label: 'Default Sales / Project Revenue',
      accountId: m.defaultRevenueAccountId || 'acc_4111',
      expectedTypes: ['Revenue'],
      settingsTab: 'mappings',
      fieldKey: 'defaultRevenueAccountId',
    },
    {
      id: 'ar.salesDiscounts',
      module: 'ar',
      moduleLabel: 'Accounts Receivable (AR)',
      label: 'Sales Discounts & Back-Charge Deductions',
      accountId: m.salesDiscountsAccountId || 'acc_4113',
      expectedTypes: ['Revenue', 'OperatingExpense', 'COGS'],
      settingsTab: 'mappings',
      fieldKey: 'salesDiscountsAccountId',
    },
    {
      id: 'ar.badDebtExpense',
      module: 'ar',
      moduleLabel: 'Accounts Receivable (AR)',
      label: 'Bad Debt / ECL Impairment Expense',
      accountId: m.badDebtExpenseAccountId || 'acc_6117',
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'badDebtExpenseAccountId',
    },

    // AP
    {
      id: 'ap.control',
      module: 'ap',
      moduleLabel: 'Accounts Payable (AP)',
      label: 'Accounts Payable (AP Control)',
      accountId: m.apControlAccountId || 'acc_2111',
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'apControlAccountId',
    },
    {
      id: 'ap.retentionPayable',
      module: 'ap',
      moduleLabel: 'Accounts Payable (AP)',
      label: 'Retention Payable',
      accountId: m.retentionPayableAccountId || 'acc_2112',
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'retentionPayableAccountId',
    },
    {
      id: 'ap.pdcPayable',
      module: 'ap',
      moduleLabel: 'Accounts Payable (AP)',
      label: 'PDC Payable',
      accountId: m.pdcPayableAccountId || 'acc_2113',
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'pdcPayableAccountId',
    },
    {
      id: 'ap.advanceToSuppliers',
      module: 'ap',
      moduleLabel: 'Accounts Payable (AP)',
      label: 'Advances to Suppliers',
      accountId: m.advanceToSuppliersAccountId || 'acc_1133',
      expectedTypes: ['Asset'],
      settingsTab: 'mappings',
      fieldKey: 'advanceToSuppliersAccountId',
    },
    {
      id: 'ap.defaultExpense',
      module: 'ap',
      moduleLabel: 'Accounts Payable (AP)',
      label: 'Default Operating / General Expense',
      accountId: m.defaultExpenseAccountId || 'acc_6118',
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'defaultExpenseAccountId',
    },

    // BANKING
    {
      id: 'banking.cashOnHand',
      module: 'banking',
      moduleLabel: 'Banking & Cash',
      label: 'Cash on Hand',
      accountId: m.cashOnHandAccountId || 'acc_1111',
      expectedTypes: BANK_ASSET_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'cashOnHandAccountId',
    },
    {
      id: 'banking.pettyCash',
      module: 'banking',
      moduleLabel: 'Banking & Cash',
      label: 'Petty Cash Control',
      accountId: m.pettyCashAccountId || 'acc_1112',
      expectedTypes: BANK_ASSET_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'pettyCashAccountId',
    },
    {
      id: 'banking.defaultBank',
      module: 'banking',
      moduleLabel: 'Banking & Cash',
      label: 'Default Operating Bank',
      accountId: m.defaultBankAccountId || 'acc_1113',
      expectedTypes: BANK_ASSET_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'defaultBankAccountId',
    },
    {
      id: 'banking.bankCharges',
      module: 'banking',
      moduleLabel: 'Banking & Cash',
      label: 'Bank Charges & Commission',
      accountId: m.bankChargesAccountId || 'acc_7111',
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'bankChargesAccountId',
    },
    {
      id: 'banking.prepaidVisa',
      module: 'banking',
      moduleLabel: 'Banking & Cash',
      label: 'Prepaid Visa & Residence Permit Fees',
      accountId: m.prepaidVisaAccountId || 'acc_1132',
      expectedTypes: ['Asset'],
      settingsTab: 'mappings',
      fieldKey: 'prepaidVisaAccountId',
    },
    {
      id: 'banking.visaExpense',
      module: 'banking',
      moduleLabel: 'Banking & Cash',
      label: 'Visa & Immigration Renewal Expense',
      accountId: m.visaExpenseAccountId || 'acc_6116',
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'visaExpenseAccountId',
    },

    // FIXED ASSETS
    {
      id: 'fa.depreciationExpense',
      module: 'fixedAssets',
      moduleLabel: 'Fixed Assets',
      label: 'Depreciation Expense',
      accountId: m.depreciationExpenseAccountId || 'acc_6115',
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'depreciationExpenseAccountId',
    },
    {
      id: 'fa.cwip',
      module: 'fixedAssets',
      moduleLabel: 'Fixed Assets',
      label: 'Capital Work-in-Progress (CWIP)',
      accountId: m.cwipAccountId || 'acc_1219',
      expectedTypes: ['Asset'],
      settingsTab: 'mappings',
      fieldKey: 'cwipAccountId',
    },
    {
      id: 'fa.disposalGainLoss',
      module: 'fixedAssets',
      moduleLabel: 'Fixed Assets',
      label: 'Gain / (Loss) on Disposal of Fixed Assets',
      accountId: m.assetDisposalGainLossAccountId || 'acc_7118',
      expectedTypes: ['FinanceOther', 'OperatingExpense', 'Revenue'],
      settingsTab: 'mappings',
      fieldKey: 'assetDisposalGainLossAccountId',
    },

    // INVENTORY & FLEET OPERATIONS
    {
      id: 'ops.inventoryAsset',
      module: 'operations',
      moduleLabel: 'Inventory & Fleet',
      label: 'Inventory & Site Consumables Asset',
      accountId: m.inventoryAccountId || 'acc_1141',
      expectedTypes: ['Asset'],
      settingsTab: 'mappings',
      fieldKey: 'inventoryAccountId',
    },
    {
      id: 'ops.inventoryCogs',
      module: 'operations',
      moduleLabel: 'Inventory & Fleet',
      label: 'Direct Materials & Consumables Issue (COGS)',
      accountId: m.inventoryCogsAccountId || 'acc_5113',
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'inventoryCogsAccountId',
    },
    {
      id: 'ops.fleetFuel',
      module: 'operations',
      moduleLabel: 'Inventory & Fleet',
      label: 'Project Fuel & Transportation',
      accountId: m.fleetFuelAccountId || 'acc_5116',
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'fleetFuelAccountId',
    },
    {
      id: 'ops.fleetMaintenance',
      module: 'operations',
      moduleLabel: 'Inventory & Fleet',
      label: 'Repairs, Maintenance & Fleet Operating',
      accountId: m.fleetMaintenanceAccountId || 'acc_6117',
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'mappings',
      fieldKey: 'fleetMaintenanceAccountId',
    },

    // PAYROLL POSTING
    {
      id: 'payroll.basicSalary',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Payroll: Basic Salary Expense',
      accountId: p.basicSalaryAccountId,
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'external',
      externalSubModule: 'acc-payroll-posting',
    },
    {
      id: 'payroll.directLabour',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Payroll: Direct Site Labour (COGS)',
      accountId: p.directLabourAccountId,
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'external',
      externalSubModule: 'acc-payroll-posting',
    },
    {
      id: 'payroll.salariesPayable',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Accrued Salaries Payable',
      accountId: m.salariesPayableAccountId || p.salariesPayableAccountId,
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'salariesPayableAccountId',
    },
    {
      id: 'payroll.wpsPayable',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'WPS Salary Payable',
      accountId: m.wpsPayableAccountId || p.wpsPayableAccountId,
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'wpsPayableAccountId',
    },
    {
      id: 'payroll.wpsBank',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Payroll: WPS Clearing Bank',
      accountId: p.wpsBankAccountId,
      expectedTypes: BANK_ASSET_TYPES,
      settingsTab: 'external',
      externalSubModule: 'acc-payroll-posting',
    },
    {
      id: 'payroll.eosbExpense',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Payroll: EOSB Expense',
      accountId: p.eosbExpenseAccountId,
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'external',
      externalSubModule: 'acc-payroll-posting',
    },
    {
      id: 'payroll.eosbProvision',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'EOSB Provision',
      accountId: m.eosbProvisionAccountId || p.eosbProvisionAccountId,
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'eosbProvisionAccountId',
    },
    {
      id: 'payroll.leaveTicketExpense',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Payroll: Leave & Air-Ticket Expense',
      accountId: p.leaveTicketExpenseAccountId,
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'external',
      externalSubModule: 'acc-payroll-posting',
    },
    {
      id: 'payroll.leaveTicketProvision',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Leave & Air-Ticket Provision',
      accountId: m.leaveTicketProvisionAccountId || p.leaveTicketProvisionAccountId,
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'leaveTicketProvisionAccountId',
    },
    {
      id: 'payroll.staffLoans',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Staff Loans & Advances',
      accountId: m.staffLoansAccountId || p.staffLoansAccountId,
      expectedTypes: ['Asset'],
      settingsTab: 'mappings',
      fieldKey: 'staffLoansAccountId',
    },
    {
      id: 'payroll.prepaidHrFees',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Payroll: Prepaid HR / Visa Fees',
      accountId: p.prepaidHrFeesAccountId,
      expectedTypes: ['Asset'],
      settingsTab: 'external',
      externalSubModule: 'acc-payroll-posting',
    },
    {
      id: 'payroll.hrFeesExpense',
      module: 'payroll',
      moduleLabel: 'Payroll & EOSB',
      label: 'Payroll: HR Fees Amortisation Expense',
      accountId: p.hrFeesExpenseAccountId,
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'external',
      externalSubModule: 'acc-payroll-posting',
    },

    // TAX
    {
      id: 'tax.whtPayable',
      module: 'tax',
      moduleLabel: 'Tax & Compliance',
      label: 'Withholding Tax (WHT) Payable',
      accountId: m.whtPayableAccountId || 'acc_2131',
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'whtPayableAccountId',
    },
    {
      id: 'tax.incomeTaxPayable',
      module: 'tax',
      moduleLabel: 'Tax & Compliance',
      label: 'Corporate Income Tax Payable',
      accountId: m.incomeTaxPayableAccountId || 'acc_2132',
      expectedTypes: ['Liability'],
      settingsTab: 'mappings',
      fieldKey: 'incomeTaxPayableAccountId',
    },
    {
      id: 'tax.incomeTaxExpense',
      module: 'tax',
      moduleLabel: 'Tax & Compliance',
      label: 'Income Tax Expense',
      accountId: settings.taxSettings?.incomeTaxExpenseAccountId || 'acc_7117',
      expectedTypes: EXPENSE_TYPES,
      settingsTab: 'external',
      externalSubModule: 'acc-tax',
    },

    // LEGAL RESERVE
    {
      id: 'legalReserve.shareCapital',
      module: 'legalReserve',
      moduleLabel: 'Statutory & Legal Reserve',
      label: 'Share Capital Account',
      accountId: settings.statutoryReserve?.shareCapitalAccountId || 'acc_3111',
      expectedTypes: ['Equity'],
      settingsTab: 'mappings',
      fieldKey: 'shareCapitalAccountId',
    },
    {
      id: 'legalReserve.legalReserve',
      module: 'legalReserve',
      moduleLabel: 'Statutory & Legal Reserve',
      label: 'Legal Reserve Account',
      accountId: settings.statutoryReserve?.legalReserveAccountId || 'acc_3112',
      expectedTypes: ['Equity'],
      settingsTab: 'mappings',
      fieldKey: 'legalReserveAccountId',
    },
  ];

  if (vatEnabled || includeVatWhenDisabled) {
    specs.push(
      {
        id: 'vat.input',
        module: 'vat',
        moduleLabel: 'VAT (Tax & Compliance)',
        label: 'Input VAT Recoverable',
        accountId: m.vatInputAccountId || 'acc_1143',
        expectedTypes: ['Asset'],
        settingsTab: 'mappings',
        fieldKey: 'vatInputAccountId',
        optional: !vatEnabled,
      },
      {
        id: 'vat.output',
        module: 'vat',
        moduleLabel: 'VAT (Tax & Compliance)',
        label: 'Output VAT Payable',
        accountId: m.vatOutputAccountId || 'acc_2133',
        expectedTypes: ['Liability'],
        settingsTab: 'mappings',
        fieldKey: 'vatOutputAccountId',
        optional: !vatEnabled,
      }
    );
  }

  return specs;
}

export function validateMappings(
  accounts: AccAccount[],
  settings: AccSettings,
  options?: {
    modules?: AccMappingModuleKey[];
    extraChecks?: ExtraMappingCheck[];
    throwOnError?: boolean;
  }
): MappingHealthReport {
  const accountMap = new Map(accounts.map(a => [a.id, a]));
  const moduleFilter = options?.modules ? new Set(options.modules) : null;
  const includeVat = Boolean(moduleFilter?.has('vat'));

  let specs = buildMappingSpecs(settings, includeVat);
  if (moduleFilter) {
    specs = specs.filter(s => moduleFilter.has(s.module));
  }

  if (options?.extraChecks && options.extraChecks.length > 0) {
    options.extraChecks.forEach((ex, idx) => {
      specs.push({
        id: `extra.${idx}.${ex.accountId}`,
        module: ex.module || (options?.modules?.[0] ?? 'core'),
        moduleLabel: 'Transaction Mapping',
        label: ex.label,
        accountId: ex.accountId,
        expectedTypes: ex.expectedTypes && ex.expectedTypes.length > 0 ? ex.expectedTypes : ANY_POSTING_TYPES,
        settingsTab: 'mappings',
      });
    });
  }

  const items = specs.map(spec => evaluateSingleAccountMapping(spec, accountMap));
  const failedItems = items.filter(i => !i.ok);

  const report: MappingHealthReport = {
    allOk: failedItems.length === 0,
    checkedAt: new Date().toISOString(),
    totalCount: items.length,
    failedCount: failedItems.length,
    items,
    failedItems,
  };

  if (options?.throwOnError && !report.allOk) {
    const details = failedItems
      .slice(0, 5)
      .map(i => i.issue || i.label)
      .join(' | ');
    const more = failedItems.length > 5 ? ` (+${failedItems.length - 5} more)` : '';
    throw new Error(
      `Accounting GL mapping check failed — fix these broken account mappings in Accounting Settings before posting: ${details}${more}`
    );
  }

  return report;
}

export async function assertModuleMappingsValid(params: {
  modules: AccMappingModuleKey[];
  settings?: AccSettings;
  accounts?: AccAccount[];
  extraChecks?: ExtraMappingCheck[];
}): Promise<MappingHealthReport> {
  const [accounts, settings] = await Promise.all([
    params.accounts && params.accounts.length > 0
      ? Promise.resolve(params.accounts)
      : fetchChartOfAccounts(),
    params.settings
      ? Promise.resolve(params.settings)
      : fetchAccountingSettings('default'),
  ]);

  return validateMappings(accounts, settings, {
    modules: params.modules,
    extraChecks: params.extraChecks,
    throwOnError: true,
  });
}
