import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  cleanForFirestore,
  db,
  handleFirestoreError,
  isFirestoreQuotaExhausted,
  OperationType,
} from '../../firebase';
import { getQatarTodayISO, parseISODateParts, roundQAR } from '../../utils/qatarDateMoney';
import { addAuditLogToBatch, setAuditLogInTransaction } from './accountingAuditService';
import {
  AccActor,
  AccApprovalThresholdsRuleValue,
  AccAssetCategoryMapping,
  AccBookDepreciationRuleValue,
  AccCitRuleValue,
  AccEclMatrixSettings,
  AccFilingDeadlinesRuleValue,
  AccFxRateRuleValue,
  AccLeaveTicketPolicySettings,
  AccLegalReserveRuleValue,
  AccLossCarryForwardRuleValue,
  AccPeriod,
  AccPillarTwoRuleValue,
  AccRateSettings,
  AccRatioBenchmarkSettings,
  AccRecordRetentionRuleValue,
  AccRuleCategory,
  AccRuleChange,
  AccRuleEntry,
  AccRuleType,
  AccRuleVersion,
  AccSettings,
  AccTaxDepreciationRuleValue,
  AccVatConfigRuleValue,
  AccVisaAmortisationSettings,
  AccWhtCategory,
  AccWhtCategoryRuleValue,
  AccBudgetSettings,
  DEFAULT_BUDGET_SETTINGS,
  DEFAULT_ECL_MATRIX,
  DEFAULT_FX_RATES_TO_QAR,
  DEFAULT_LEAVE_TICKET_POLICY,
  DEFAULT_LOSS_CARRY_FORWARD_YEARS,
  DEFAULT_RATIO_BENCHMARKS,
  DEFAULT_TAX_SETTINGS,
  DEFAULT_VAT_CODES,
  DEFAULT_VISA_AMORTISATION,
  DEFAULT_WHT_CATEGORIES,
  STATUTORY_DEFAULTS_PACK_VERSION,
} from './accountingTypes';

const RATE_SETTINGS_COLLECTION = 'acc_rate_settings';
const RATE_SETTINGS_DOC_ID = 'default';
const RULE_CHANGES_COLLECTION = 'acc_rule_changes';
const SETTINGS_COLLECTION = 'acc_settings';
const ASSET_CAT_MAPS_COL = 'acc_asset_category_mappings';

const BUILTIN_ASSET_CATEGORIES: string[] = [
  'IT Equipment',
  'Vehicles',
  'Tools & Machinery',
  'Safety & PPE',
  'Mobile & Connectivity',
  'Office Furniture',
  'Office Equipment',
  'Office Assets',
  'Appliances',
  'Fixtures',
  'Equipment & Vehicles',
  'Tools & Other Equipment',
  'Other',
];

function sanitizeAssetCategoryId(category: string): string {
  return `cat_${category.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 56) || 'other'}`;
}

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function buildRuleKey(ruleType: AccRuleType, code: string): string {
  return `${ruleType}::${code.trim()}`;
}

function buildDefaultCategoryRatesPure(category: string): {
  method: 'StraightLine' | 'ReducingBalance';
  annualDeprRatePct: number;
  usefulLifeMonths: number;
  taxDeprRatePct: number;
} {
  const low = category.toLowerCase();
  let annualDeprRatePct = 15;
  let taxDeprRatePct = 15;

  if (low.includes('vehicle')) {
    annualDeprRatePct = 20;
    taxDeprRatePct = 20;
  } else if (low.includes('it ') || low === 'it equipment' || low.includes('mobile')) {
    annualDeprRatePct = 33.33;
    taxDeprRatePct = 33.33;
  } else if (low.includes('furniture') || low.includes('fixture')) {
    annualDeprRatePct = 15;
    taxDeprRatePct = 15;
  } else if (low.includes('tool') || low.includes('machinery') || low.includes('safety')) {
    annualDeprRatePct = 15;
    taxDeprRatePct = 15;
  }

  return {
    method: 'StraightLine',
    annualDeprRatePct,
    usefulLifeMonths: Math.max(12, Math.round((100 / annualDeprRatePct) * 12)),
    taxDeprRatePct,
  };
}

function makeInitEntry<T>(params: {
  ruleType: AccRuleType;
  code: string;
  label: string;
  category: AccRuleCategory;
  defaultValue: T;
  currentValue: T;
  effectiveFrom: string;
  actorName: string;
  nowISO: string;
}): AccRuleEntry<T> {
  const ruleKey = buildRuleKey(params.ruleType, params.code);
  return {
    ruleKey,
    ruleType: params.ruleType,
    code: params.code,
    label: params.label,
    category: params.category,
    defaultValue: params.defaultValue,
    versions: [
      {
        versionId: `ver_init_${params.ruleType.toLowerCase()}_${params.code.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        effectiveFrom: params.effectiveFrom,
        value: params.currentValue,
        changedById: 'system',
        changedByName: params.actorName,
        changedByRole: 'System',
        changedAt: params.nowISO,
        reason: 'Initial baseline configuration',
        reference: params.category === 'statutory' ? STATUTORY_DEFAULTS_PACK_VERSION : undefined,
        sourcePack: params.category === 'statutory' ? STATUTORY_DEFAULTS_PACK_VERSION : undefined,
      },
    ],
  };
}

export function buildDefaultRateSettings(
  legacySettings?: AccSettings | null,
  categoryMappings?: AccAssetCategoryMapping[],
  actorName: string = 'System Default'
): AccRateSettings {
  const nowISO = new Date().toISOString();
  const s = legacySettings || null;
  const rules: Record<string, AccRuleEntry<unknown>> = {};

  const defaultCit: AccCitRuleValue = {
    ratePct: DEFAULT_TAX_SETTINGS.corporateIncomeTaxRatePct,
    qatariGccOwnershipPct: DEFAULT_TAX_SETTINGS.qatariGccOwnershipPct ?? 0,
    foreignOwnershipPct: DEFAULT_TAX_SETTINGS.foreignOwnershipPct ?? 100,
  };
  const currentCit: AccCitRuleValue = s
    ? {
        ratePct: s.taxSettings.corporateIncomeTaxRatePct ?? defaultCit.ratePct,
        qatariGccOwnershipPct: s.taxSettings.qatariGccOwnershipPct ?? defaultCit.qatariGccOwnershipPct,
        foreignOwnershipPct: s.taxSettings.foreignOwnershipPct ?? defaultCit.foreignOwnershipPct,
      }
    : defaultCit;
  rules[buildRuleKey('CIT_RATE', 'CIT')] = makeInitEntry({
    ruleType: 'CIT_RATE',
    code: 'CIT',
    label: 'Corporate Income Tax (CIT) & Ownership Split',
    category: 'statutory',
    defaultValue: defaultCit,
    currentValue: currentCit,
    effectiveFrom: s?.taxSettings.citEffectiveFrom || '2019-01-01',
    actorName,
    nowISO,
  });

  // WHT categories
  const whtMap = new Map<string, AccWhtCategory>();
  DEFAULT_WHT_CATEGORIES.forEach(c => whtMap.set(c.code, c));
  (s?.whtCategories || []).forEach(c => {
    if (c.code) whtMap.set(c.code, c);
  });
  whtMap.forEach((cat, code) => {
    const defCat = DEFAULT_WHT_CATEGORIES.find(d => d.code === code);
    const defaultVal: AccWhtCategoryRuleValue = defCat
      ? { code: defCat.code, label: defCat.label, ratePct: defCat.ratePct, active: defCat.active, notes: defCat.notes }
      : { code: cat.code, label: cat.label, ratePct: cat.ratePct, active: cat.active, notes: cat.notes };
    const currentVal: AccWhtCategoryRuleValue = {
      code: cat.code,
      label: cat.label,
      ratePct: cat.ratePct,
      active: cat.active,
      notes: cat.notes,
    };
    const entry = makeInitEntry({
      ruleType: 'WHT_CATEGORY',
      code,
      label: `WHT — ${cat.label}`,
      category: 'statutory',
      defaultValue: defaultVal,
      currentValue: currentVal,
      effectiveFrom: cat.effectiveFrom || s?.taxSettings.whtEffectiveFrom || '2019-01-01',
      actorName,
      nowISO,
    });
    if (s?.rateReviews?.whtCategories) {
      entry.reviewedBy = s.rateReviews.whtCategories.reviewedBy;
      entry.reviewedById = s.rateReviews.whtCategories.reviewedById;
      entry.reviewedOn = s.rateReviews.whtCategories.reviewedOn;
      entry.reviewerNote = s.rateReviews.whtCategories.notes;
    }
    rules[entry.ruleKey] = entry;
  });

  // VAT config (OFF by default)
  const defaultVat: AccVatConfigRuleValue = {
    enabled: false,
    ratePct: 0,
    codes: DEFAULT_VAT_CODES.map(c => ({ ...c })),
  };
  const currentVat: AccVatConfigRuleValue = s
    ? {
        enabled: Boolean(s.taxSettings.vatEnabled),
        ratePct: s.taxSettings.vatRatePct ?? 0,
        codes:
          Array.isArray(s.taxSettings.vatCodes) && s.taxSettings.vatCodes.length > 0
            ? s.taxSettings.vatCodes.map(c => ({ ...c }))
            : DEFAULT_VAT_CODES.map(c => ({ ...c })),
      }
    : defaultVat;
  const vatEntry = makeInitEntry({
    ruleType: 'VAT_CONFIG',
    code: 'VAT',
    label: 'Value Added Tax (VAT — Optional / OFF by default)',
    category: 'statutory',
    defaultValue: defaultVat,
    currentValue: currentVat,
    effectiveFrom: s?.taxSettings.vatEffectiveFrom || '2019-01-01',
    actorName,
    nowISO,
  });
  if (s?.rateReviews?.vatCodes) {
    vatEntry.reviewedBy = s.rateReviews.vatCodes.reviewedBy;
    vatEntry.reviewedById = s.rateReviews.vatCodes.reviewedById;
    vatEntry.reviewedOn = s.rateReviews.vatCodes.reviewedOn;
    vatEntry.reviewerNote = s.rateReviews.vatCodes.notes;
  }
  rules[vatEntry.ruleKey] = vatEntry;

  // Pillar Two (OFF by default)
  const defaultP2: AccPillarTwoRuleValue = { enabled: false, minRatePct: 15 };
  const currentP2: AccPillarTwoRuleValue = s
    ? {
        enabled: Boolean(s.taxSettings.pillarTwoEnabled),
        minRatePct: s.taxSettings.pillarTwoMinRatePct ?? 15,
      }
    : defaultP2;
  rules[buildRuleKey('PILLAR_TWO', 'PILLAR_TWO')] = makeInitEntry({
    ruleType: 'PILLAR_TWO',
    code: 'PILLAR_TWO',
    label: 'OECD Pillar Two Global Minimum Tax (Optional)',
    category: 'statutory',
    defaultValue: defaultP2,
    currentValue: currentP2,
    effectiveFrom: s?.taxSettings.pillarTwoEffectiveFrom || '2025-01-01',
    actorName,
    nowISO,
  });

  // Legal Reserve
  const defaultReserve: AccLegalReserveRuleValue = { legalReservePct: 10, legalReserveCapPct: 50 };
  const currentReserve: AccLegalReserveRuleValue = s
    ? {
        legalReservePct: s.statutoryReserve.legalReservePct ?? 10,
        legalReserveCapPct: s.statutoryReserve.legalReserveCapPct ?? 50,
      }
    : defaultReserve;
  rules[buildRuleKey('LEGAL_RESERVE', 'LEGAL_RESERVE')] = makeInitEntry({
    ruleType: 'LEGAL_RESERVE',
    code: 'LEGAL_RESERVE',
    label: 'Statutory Legal Reserve Appropriation % & Share Capital Cap %',
    category: 'statutory',
    defaultValue: defaultReserve,
    currentValue: currentReserve,
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });

  // Tax & Book Depreciation per asset category
  const catMapByName = new Map<string, AccAssetCategoryMapping>();
  (categoryMappings || []).forEach(m => {
    if (m.category) catMapByName.set(m.category, m);
  });
  const allCats = Array.from(new Set([...BUILTIN_ASSET_CATEGORIES, ...Array.from(catMapByName.keys())]));
  allCats.forEach(category => {
    const pureDef = buildDefaultCategoryRatesPure(category);
    const existingMap = catMapByName.get(category);

    const taxDef: AccTaxDepreciationRuleValue = { category, taxDeprRatePct: pureDef.taxDeprRatePct };
    const taxCur: AccTaxDepreciationRuleValue = {
      category,
      taxDeprRatePct: existingMap?.defaultTaxDeprRatePct ?? pureDef.taxDeprRatePct,
    };
    const taxEntry = makeInitEntry({
      ruleType: 'TAX_DEPRECIATION',
      code: category,
      label: `Tax Depreciation Rate — ${category}`,
      category: 'statutory',
      defaultValue: taxDef,
      currentValue: taxCur,
      effectiveFrom: '2019-01-01',
      actorName,
      nowISO,
    });
    if (s?.rateReviews?.taxDepreciation) {
      taxEntry.reviewedBy = s.rateReviews.taxDepreciation.reviewedBy;
      taxEntry.reviewedById = s.rateReviews.taxDepreciation.reviewedById;
      taxEntry.reviewedOn = s.rateReviews.taxDepreciation.reviewedOn;
      taxEntry.reviewerNote = s.rateReviews.taxDepreciation.notes;
    }
    rules[taxEntry.ruleKey] = taxEntry;

    const bookDef: AccBookDepreciationRuleValue = {
      category,
      method: pureDef.method,
      usefulLifeMonths: pureDef.usefulLifeMonths,
      annualDeprRatePct: pureDef.annualDeprRatePct,
    };
    const bookCur: AccBookDepreciationRuleValue = existingMap
      ? {
          category,
          method: existingMap.defaultMethod,
          usefulLifeMonths: existingMap.defaultUsefulLifeMonths,
          annualDeprRatePct: existingMap.defaultAnnualRatePct,
        }
      : bookDef;
    rules[buildRuleKey('BOOK_DEPRECIATION', category)] = makeInitEntry({
      ruleType: 'BOOK_DEPRECIATION',
      code: category,
      label: `Book Depreciation Policy — ${category}`,
      category: 'policy',
      defaultValue: bookDef,
      currentValue: bookCur,
      effectiveFrom: '2019-01-01',
      actorName,
      nowISO,
    });
  });

  // Loss carry-forward
  const defaultLoss: AccLossCarryForwardRuleValue = { maxYears: DEFAULT_LOSS_CARRY_FORWARD_YEARS };
  rules[buildRuleKey('LOSS_CARRY_FORWARD', 'LOSS_CARRY_FORWARD')] = makeInitEntry({
    ruleType: 'LOSS_CARRY_FORWARD',
    code: 'LOSS_CARRY_FORWARD',
    label: 'Tax Loss Carry-Forward Window (Years; 0 = Unlimited)',
    category: 'statutory',
    defaultValue: defaultLoss,
    currentValue: { ...defaultLoss },
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });

  // Filing deadlines
  const defaultDeadlines: AccFilingDeadlinesRuleValue = {
    citFilingMonthsAfterYearEnd: DEFAULT_TAX_SETTINGS.citFilingMonthsAfterYearEnd ?? 4,
    whtFilingDayOfNextMonth: DEFAULT_TAX_SETTINGS.whtFilingDayOfNextMonth ?? 16,
    wpsMonthlyDueDay: DEFAULT_TAX_SETTINGS.wpsMonthlyDueDay ?? 7,
  };
  const currentDeadlines: AccFilingDeadlinesRuleValue = s
    ? {
        citFilingMonthsAfterYearEnd: s.taxSettings.citFilingMonthsAfterYearEnd ?? 4,
        whtFilingDayOfNextMonth: s.taxSettings.whtFilingDayOfNextMonth ?? 16,
        wpsMonthlyDueDay: s.taxSettings.wpsMonthlyDueDay ?? 7,
      }
    : defaultDeadlines;
  rules[buildRuleKey('FILING_DEADLINES', 'FILING_DEADLINES')] = makeInitEntry({
    ruleType: 'FILING_DEADLINES',
    code: 'FILING_DEADLINES',
    label: 'Statutory Tax & WPS Filing Deadlines',
    category: 'statutory',
    defaultValue: defaultDeadlines,
    currentValue: currentDeadlines,
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });

  // Record retention
  const defaultRetention: AccRecordRetentionRuleValue = {
    recordRetentionYears: DEFAULT_TAX_SETTINGS.recordRetentionYears ?? 10,
  };
  const currentRetention: AccRecordRetentionRuleValue = {
    recordRetentionYears: Math.max(10, s?.taxSettings.recordRetentionYears ?? 10),
  };
  rules[buildRuleKey('RECORD_RETENTION', 'RECORD_RETENTION')] = makeInitEntry({
    ruleType: 'RECORD_RETENTION',
    code: 'RECORD_RETENTION',
    label: 'Statutory Accounting Record Retention Period (Minimum 10 Years)',
    category: 'statutory',
    defaultValue: defaultRetention,
    currentValue: currentRetention,
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });

  // ---- Company Policy Rules ----

  // ECL Matrix
  const defaultEcl: AccEclMatrixSettings = { ...DEFAULT_ECL_MATRIX };
  const currentEcl: AccEclMatrixSettings = s ? { ...DEFAULT_ECL_MATRIX, ...s.eclMatrix } : defaultEcl;
  const eclEntry = makeInitEntry({
    ruleType: 'ECL_MATRIX',
    code: 'ECL_MATRIX',
    label: 'AR Expected Credit Loss (ECL / IFRS 9) Matrix',
    category: 'policy',
    defaultValue: defaultEcl,
    currentValue: currentEcl,
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });
  if (s?.rateReviews?.eclMatrix) {
    eclEntry.reviewedBy = s.rateReviews.eclMatrix.reviewedBy;
    eclEntry.reviewedById = s.rateReviews.eclMatrix.reviewedById;
    eclEntry.reviewedOn = s.rateReviews.eclMatrix.reviewedOn;
    eclEntry.reviewerNote = s.rateReviews.eclMatrix.notes;
  }
  rules[eclEntry.ruleKey] = eclEntry;

  // Leave & Air Ticket accrual
  rules[buildRuleKey('LEAVE_TICKET_ACCRUAL', 'LEAVE_TICKET_ACCRUAL')] = makeInitEntry({
    ruleType: 'LEAVE_TICKET_ACCRUAL',
    code: 'LEAVE_TICKET_ACCRUAL',
    label: 'Annual Leave & Air-Ticket Monthly Accrual Policy',
    category: 'policy',
    defaultValue: { ...DEFAULT_LEAVE_TICKET_POLICY },
    currentValue: { ...DEFAULT_LEAVE_TICKET_POLICY },
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });

  // Visa Amortisation
  const defaultVisa: AccVisaAmortisationSettings = { ...DEFAULT_VISA_AMORTISATION };
  const currentVisa: AccVisaAmortisationSettings = s
    ? { ...defaultVisa, ...s.visaAmortisation }
    : defaultVisa;
  rules[buildRuleKey('VISA_AMORTISATION', 'VISA_AMORTISATION')] = makeInitEntry({
    ruleType: 'VISA_AMORTISATION',
    code: 'VISA_AMORTISATION',
    label: 'Visa & Residency Prepaid Amortisation Policy',
    category: 'policy',
    defaultValue: defaultVisa,
    currentValue: currentVisa,
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });

  // Approval Thresholds
  const defaultThresholds: AccApprovalThresholdsRuleValue = {
    autoPostLimitQAR: 0,
    financeCheckerAboveQAR: 1,
    gmApprovalAboveQAR: 50000,
    dualSignOffAboveQAR: 250000,
    supplierPaymentApprovalAboveQAR: 5000,
  };
  const currentThresholds: AccApprovalThresholdsRuleValue = s
    ? {
        autoPostLimitQAR: s.approvalThresholds.autoPostLimitQAR ?? 0,
        financeCheckerAboveQAR: s.approvalThresholds.financeCheckerAboveQAR ?? 1,
        gmApprovalAboveQAR: s.approvalThresholds.gmApprovalAboveQAR ?? 50000,
        dualSignOffAboveQAR: s.approvalThresholds.dualSignOffAboveQAR ?? 250000,
        supplierPaymentApprovalAboveQAR: s.approvalThresholds.supplierPaymentApprovalAboveQAR ?? 5000,
      }
    : defaultThresholds;
  rules[buildRuleKey('APPROVAL_THRESHOLDS', 'APPROVAL_THRESHOLDS')] = makeInitEntry({
    ruleType: 'APPROVAL_THRESHOLDS',
    code: 'APPROVAL_THRESHOLDS',
    label: 'Accounting Approval & Dual-Sign-Off Thresholds (QAR)',
    category: 'policy',
    defaultValue: defaultThresholds,
    currentValue: currentThresholds,
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });

  // Budget Thresholds
  const defaultBudget: AccBudgetSettings = { ...DEFAULT_BUDGET_SETTINGS };
  const currentBudget: AccBudgetSettings = s?.budgetSettings
    ? { ...DEFAULT_BUDGET_SETTINGS, ...s.budgetSettings }
    : defaultBudget;
  rules[buildRuleKey('BUDGET_THRESHOLDS', 'BUDGET_THRESHOLDS')] = makeInitEntry({
    ruleType: 'BUDGET_THRESHOLDS',
    code: 'BUDGET_THRESHOLDS',
    label: 'Budget Variance Warning, Critical % & PO Commitment Policy',
    category: 'policy',
    defaultValue: defaultBudget,
    currentValue: currentBudget,
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });

  // Ratio Benchmarks
  rules[buildRuleKey('RATIO_BENCHMARKS', 'RATIO_BENCHMARKS')] = makeInitEntry({
    ruleType: 'RATIO_BENCHMARKS',
    code: 'RATIO_BENCHMARKS',
    label: 'Financial Ratio Target & Benchmark Thresholds',
    category: 'policy',
    defaultValue: { ...DEFAULT_RATIO_BENCHMARKS },
    currentValue: { ...DEFAULT_RATIO_BENCHMARKS },
    effectiveFrom: '2019-01-01',
    actorName,
    nowISO,
  });

  // FX Exchange Rates
  const fxKeys = Array.from(
    new Set([
      ...Object.keys(DEFAULT_FX_RATES_TO_QAR),
      ...Object.keys(s?.fxRates || {}),
    ])
  ).filter(c => c.toUpperCase() !== 'QAR');

  fxKeys.forEach(ccy => {
    const code = ccy.toUpperCase();
    const defRate = DEFAULT_FX_RATES_TO_QAR[code] ?? s?.fxRates?.[code] ?? 1;
    const curRate = s?.fxRates?.[code] ?? defRate;
    rules[buildRuleKey('FX_RATE', code)] = makeInitEntry({
      ruleType: 'FX_RATE',
      code,
      label: `FX Exchange Rate — 1 ${code} to QAR`,
      category: 'policy',
      defaultValue: { currency: code, rateToQAR: defRate } satisfies AccFxRateRuleValue,
      currentValue: { currency: code, rateToQAR: curRate } satisfies AccFxRateRuleValue,
      effectiveFrom: '2019-01-01',
      actorName,
      nowISO,
    });
  });

  return {
    id: 'default',
    baseCurrency: 'QAR',
    enforceMakerChecker: true,
    requireStatutorySecondApproval: true,
    reviewReminderMonths: 12,
    defaultsPackVersion: STATUTORY_DEFAULTS_PACK_VERSION,
    defaultsPackAppliedAt: nowISO,
    rules,
    updatedAt: nowISO,
    updatedBy: actorName,
  };
}

function mergeRateSettingsWithDefaults(
  raw: Partial<AccRateSettings> | null | undefined,
  legacySettings?: AccSettings | null,
  categoryMappings?: AccAssetCategoryMapping[]
): AccRateSettings {
  const baseline = buildDefaultRateSettings(legacySettings, categoryMappings);
  if (!raw || !raw.rules) return baseline;

  const mergedRules: Record<string, AccRuleEntry<unknown>> = { ...baseline.rules };
  Object.entries(raw.rules).forEach(([key, entry]) => {
    if (entry && entry.ruleKey && Array.isArray(entry.versions) && entry.versions.length > 0) {
      mergedRules[key] = {
        ...(baseline.rules[key] || {}),
        ...entry,
        versions: entry.versions.slice(),
      };
    }
  });

  return {
    id: 'default',
    baseCurrency: 'QAR',
    enforceMakerChecker: true,
    requireStatutorySecondApproval:
      raw.requireStatutorySecondApproval !== undefined ? Boolean(raw.requireStatutorySecondApproval) : true,
    reviewReminderMonths:
      typeof raw.reviewReminderMonths === 'number' && raw.reviewReminderMonths >= 1
        ? Math.trunc(raw.reviewReminderMonths)
        : 12,
    defaultsPackVersion: raw.defaultsPackVersion || STATUTORY_DEFAULTS_PACK_VERSION,
    defaultsPackAppliedAt: raw.defaultsPackAppliedAt || baseline.defaultsPackAppliedAt,
    rules: mergedRules,
    updatedAt: raw.updatedAt || baseline.updatedAt,
    updatedBy: raw.updatedBy || baseline.updatedBy,
  };
}

export async function fetchRateSettings(params?: {
  settings?: AccSettings | null;
  categoryMappings?: AccAssetCategoryMapping[];
}): Promise<AccRateSettings> {
  const fallback = buildDefaultRateSettings(params?.settings, params?.categoryMappings);
  if (isFirestoreQuotaExhausted()) return fallback;
  try {
    const snap = await getDoc(doc(db, RATE_SETTINGS_COLLECTION, RATE_SETTINGS_DOC_ID));
    if (!snap.exists()) return fallback;
    return mergeRateSettingsWithDefaults(
      snap.data() as Partial<AccRateSettings>,
      params?.settings,
      params?.categoryMappings
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${RATE_SETTINGS_COLLECTION}/${RATE_SETTINGS_DOC_ID}`);
    return fallback;
  }
}

export async function fetchRuleChanges(): Promise<AccRuleChange[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(collection(db, RULE_CHANGES_COLLECTION), orderBy('requestedAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccRuleChange);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, RULE_CHANGES_COLLECTION);
    throw err;
  }
}

// ============================================================================
// CENTRAL EFFECTIVE RULE RESOLVERS (AS-OF DATE)
// ============================================================================

export interface EffectiveRuleResult<T> {
  ruleKey: string;
  ruleType: AccRuleType;
  code: string;
  label: string;
  category: AccRuleCategory;
  value: T;
  defaultValue: T;
  versionId: string;
  effectiveFrom: string;
  isDefault: boolean;
  lastChangedBy?: string;
  lastChangedAt?: string;
  lastReason?: string;
  lastReference?: string;
  reviewedBy?: string;
  reviewedOn?: string;
  reviewerNote?: string;
}

function resolveVersionForDate<T>(
  entry: AccRuleEntry<T>,
  asOfDate: string
): AccRuleVersion<T> {
  const target = (asOfDate || getQatarTodayISO()).slice(0, 10);
  const versions = Array.isArray(entry.versions) ? entry.versions : [];
  if (versions.length === 0) {
    return {
      versionId: 'ver_default',
      effectiveFrom: '2019-01-01',
      value: entry.defaultValue,
      changedById: 'system',
      changedByName: 'System Default',
      changedByRole: 'System',
      changedAt: new Date(0).toISOString(),
    };
  }
  const sorted = versions
    .map((v, idx) => ({ v, idx }))
    .sort((a, b) => {
      if (a.v.effectiveFrom !== b.v.effectiveFrom) {
        return a.v.effectiveFrom.localeCompare(b.v.effectiveFrom);
      }
      if (a.v.changedAt !== b.v.changedAt) {
        return a.v.changedAt.localeCompare(b.v.changedAt);
      }
      return a.idx - b.idx;
    });

  let picked = sorted[0].v;
  for (const item of sorted) {
    if (item.v.effectiveFrom <= target) {
      picked = item.v;
    }
  }
  return picked;
}

export function getEffectiveRule<T>(
  rateSettings: AccRateSettings | null | undefined,
  ruleType: AccRuleType,
  code: string,
  asOfDate?: string,
  fallbackSettings?: AccSettings | null,
  categoryMappings?: AccAssetCategoryMapping[]
): EffectiveRuleResult<T> | null {
  const root = rateSettings || buildDefaultRateSettings(fallbackSettings, categoryMappings);
  const key = buildRuleKey(ruleType, code);
  const entry = root.rules[key] as AccRuleEntry<T> | undefined;
  if (!entry) return null;
  const picked = resolveVersionForDate(entry, asOfDate || getQatarTodayISO());
  const isDefault = JSON.stringify(picked.value) === JSON.stringify(entry.defaultValue);
  return {
    ruleKey: entry.ruleKey,
    ruleType: entry.ruleType,
    code: entry.code,
    label: entry.label,
    category: entry.category,
    value: picked.value,
    defaultValue: entry.defaultValue,
    versionId: picked.versionId,
    effectiveFrom: picked.effectiveFrom,
    isDefault,
    lastChangedBy: entry.lastChangedBy || picked.changedByName,
    lastChangedAt: entry.lastChangedAt || picked.changedAt,
    lastReason: entry.lastReason || picked.reason,
    lastReference: entry.lastReference || picked.reference,
    reviewedBy: entry.reviewedBy,
    reviewedOn: entry.reviewedOn,
    reviewerNote: entry.reviewerNote,
  };
}

export function getEffectiveCitRule(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccCitRuleValue> {
  const res = getEffectiveRule<AccCitRuleValue>(rateSettings, 'CIT_RATE', 'CIT', asOfDate, fallbackSettings);
  if (res) return res;
  const def: AccCitRuleValue = {
    ratePct: fallbackSettings?.taxSettings.corporateIncomeTaxRatePct ?? 10,
    qatariGccOwnershipPct: fallbackSettings?.taxSettings.qatariGccOwnershipPct ?? 0,
    foreignOwnershipPct: fallbackSettings?.taxSettings.foreignOwnershipPct ?? 100,
  };
  return {
    ruleKey: buildRuleKey('CIT_RATE', 'CIT'),
    ruleType: 'CIT_RATE',
    code: 'CIT',
    label: 'Corporate Income Tax (CIT)',
    category: 'statutory',
    value: def,
    defaultValue: def,
    versionId: 'ver_fallback_cit',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveWhtCategories(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): Array<AccWhtCategoryRuleValue & { versionId: string; effectiveFrom: string }> {
  const root = rateSettings || buildDefaultRateSettings(fallbackSettings);
  const targetDate = asOfDate || getQatarTodayISO();
  const out: Array<AccWhtCategoryRuleValue & { versionId: string; effectiveFrom: string }> = [];
  Object.values(root.rules).forEach(entry => {
    if (entry.ruleType === 'WHT_CATEGORY') {
      const picked = resolveVersionForDate(entry as AccRuleEntry<AccWhtCategoryRuleValue>, targetDate);
      out.push({
        ...picked.value,
        versionId: picked.versionId,
        effectiveFrom: picked.effectiveFrom,
      });
    }
  });
  return out;
}

export function getEffectiveWhtRate(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  categoryCode?: string,
  asOfDate?: string
): { ratePct: number; versionId: string; effectiveFrom: string; label: string } {
  const cats = getEffectiveWhtCategories(rateSettings, fallbackSettings, asOfDate);
  const code = (categoryCode || '').trim();
  const matched =
    cats.find(c => c.code === code && c.active) ||
    cats.find(c => c.code === 'NR_SERVICES' && c.active) ||
    cats.find(c => c.ratePct > 0 && c.active);
  if (matched) {
    return {
      ratePct: matched.ratePct,
      versionId: matched.versionId,
      effectiveFrom: matched.effectiveFrom,
      label: matched.label,
    };
  }
  return {
    ratePct: fallbackSettings?.taxSettings.defaultWhtRatePct ?? 5,
    versionId: 'ver_fallback_wht',
    effectiveFrom: '2019-01-01',
    label: 'Default Non-Resident WHT',
  };
}

export function getEffectiveVatRule(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccVatConfigRuleValue> {
  const res = getEffectiveRule<AccVatConfigRuleValue>(rateSettings, 'VAT_CONFIG', 'VAT', asOfDate, fallbackSettings);
  if (res) return res;
  const def: AccVatConfigRuleValue = {
    enabled: Boolean(fallbackSettings?.taxSettings.vatEnabled),
    ratePct: fallbackSettings?.taxSettings.vatRatePct ?? 0,
    codes: DEFAULT_VAT_CODES.map(c => ({ ...c })),
  };
  return {
    ruleKey: buildRuleKey('VAT_CONFIG', 'VAT'),
    ruleType: 'VAT_CONFIG',
    code: 'VAT',
    label: 'VAT Config',
    category: 'statutory',
    value: def,
    defaultValue: def,
    versionId: 'ver_fallback_vat',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectivePillarTwoRule(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccPillarTwoRuleValue> {
  const res = getEffectiveRule<AccPillarTwoRuleValue>(
    rateSettings,
    'PILLAR_TWO',
    'PILLAR_TWO',
    asOfDate,
    fallbackSettings
  );
  if (res) return res;
  const def: AccPillarTwoRuleValue = {
    enabled: Boolean(fallbackSettings?.taxSettings.pillarTwoEnabled),
    minRatePct: fallbackSettings?.taxSettings.pillarTwoMinRatePct ?? 15,
  };
  return {
    ruleKey: buildRuleKey('PILLAR_TWO', 'PILLAR_TWO'),
    ruleType: 'PILLAR_TWO',
    code: 'PILLAR_TWO',
    label: 'OECD Pillar Two',
    category: 'statutory',
    value: def,
    defaultValue: def,
    versionId: 'ver_fallback_p2',
    effectiveFrom: '2025-01-01',
    isDefault: true,
  };
}

export function getEffectiveLegalReserveRule(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccLegalReserveRuleValue> {
  const res = getEffectiveRule<AccLegalReserveRuleValue>(
    rateSettings,
    'LEGAL_RESERVE',
    'LEGAL_RESERVE',
    asOfDate,
    fallbackSettings
  );
  if (res) return res;
  const def: AccLegalReserveRuleValue = {
    legalReservePct: fallbackSettings?.statutoryReserve.legalReservePct ?? 10,
    legalReserveCapPct: fallbackSettings?.statutoryReserve.legalReserveCapPct ?? 50,
  };
  return {
    ruleKey: buildRuleKey('LEGAL_RESERVE', 'LEGAL_RESERVE'),
    ruleType: 'LEGAL_RESERVE',
    code: 'LEGAL_RESERVE',
    label: 'Statutory Legal Reserve',
    category: 'statutory',
    value: def,
    defaultValue: def,
    versionId: 'ver_fallback_reserve',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveTaxDeprRate(
  rateSettings: AccRateSettings | null | undefined,
  categoryMappings: AccAssetCategoryMapping[] | undefined,
  category: string,
  asOfDate?: string
): { taxDeprRatePct: number; versionId: string; effectiveFrom: string } {
  const res = getEffectiveRule<AccTaxDepreciationRuleValue>(
    rateSettings,
    'TAX_DEPRECIATION',
    category,
    asOfDate,
    undefined,
    categoryMappings
  );
  if (res) {
    return {
      taxDeprRatePct: res.value.taxDeprRatePct,
      versionId: res.versionId,
      effectiveFrom: res.effectiveFrom,
    };
  }
  const existing = categoryMappings?.find(m => m.category === category);
  const pure = buildDefaultCategoryRatesPure(category);
  return {
    taxDeprRatePct: existing?.defaultTaxDeprRatePct ?? pure.taxDeprRatePct,
    versionId: 'ver_fallback_tax_depr',
    effectiveFrom: '2019-01-01',
  };
}

export function getEffectiveBookDeprRule(
  rateSettings: AccRateSettings | null | undefined,
  categoryMappings: AccAssetCategoryMapping[] | undefined,
  category: string,
  asOfDate?: string
): EffectiveRuleResult<AccBookDepreciationRuleValue> {
  const res = getEffectiveRule<AccBookDepreciationRuleValue>(
    rateSettings,
    'BOOK_DEPRECIATION',
    category,
    asOfDate,
    undefined,
    categoryMappings
  );
  if (res) return res;
  const existing = categoryMappings?.find(m => m.category === category);
  const pure = buildDefaultCategoryRatesPure(category);
  const val: AccBookDepreciationRuleValue = {
    category,
    method: existing?.defaultMethod ?? pure.method,
    usefulLifeMonths: existing?.defaultUsefulLifeMonths ?? pure.usefulLifeMonths,
    annualDeprRatePct: existing?.defaultAnnualRatePct ?? pure.annualDeprRatePct,
  };
  return {
    ruleKey: buildRuleKey('BOOK_DEPRECIATION', category),
    ruleType: 'BOOK_DEPRECIATION',
    code: category,
    label: `Book Depreciation — ${category}`,
    category: 'policy',
    value: val,
    defaultValue: val,
    versionId: 'ver_fallback_book_depr',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveLossCarryForwardRule(
  rateSettings: AccRateSettings | null | undefined,
  asOfDate?: string
): EffectiveRuleResult<AccLossCarryForwardRuleValue> {
  const res = getEffectiveRule<AccLossCarryForwardRuleValue>(
    rateSettings,
    'LOSS_CARRY_FORWARD',
    'LOSS_CARRY_FORWARD',
    asOfDate
  );
  if (res) return res;
  const def: AccLossCarryForwardRuleValue = { maxYears: DEFAULT_LOSS_CARRY_FORWARD_YEARS };
  return {
    ruleKey: buildRuleKey('LOSS_CARRY_FORWARD', 'LOSS_CARRY_FORWARD'),
    ruleType: 'LOSS_CARRY_FORWARD',
    code: 'LOSS_CARRY_FORWARD',
    label: 'Loss Carry-Forward Window',
    category: 'statutory',
    value: def,
    defaultValue: def,
    versionId: 'ver_fallback_loss_cf',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveFilingDeadlines(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccFilingDeadlinesRuleValue> {
  const res = getEffectiveRule<AccFilingDeadlinesRuleValue>(
    rateSettings,
    'FILING_DEADLINES',
    'FILING_DEADLINES',
    asOfDate,
    fallbackSettings
  );
  if (res) return res;
  const def: AccFilingDeadlinesRuleValue = {
    citFilingMonthsAfterYearEnd: fallbackSettings?.taxSettings.citFilingMonthsAfterYearEnd ?? 4,
    whtFilingDayOfNextMonth: fallbackSettings?.taxSettings.whtFilingDayOfNextMonth ?? 16,
    wpsMonthlyDueDay: fallbackSettings?.taxSettings.wpsMonthlyDueDay ?? 7,
  };
  return {
    ruleKey: buildRuleKey('FILING_DEADLINES', 'FILING_DEADLINES'),
    ruleType: 'FILING_DEADLINES',
    code: 'FILING_DEADLINES',
    label: 'Filing Deadlines',
    category: 'statutory',
    value: def,
    defaultValue: def,
    versionId: 'ver_fallback_deadlines',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveRecordRetentionYears(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccRecordRetentionRuleValue> {
  const res = getEffectiveRule<AccRecordRetentionRuleValue>(
    rateSettings,
    'RECORD_RETENTION',
    'RECORD_RETENTION',
    asOfDate,
    fallbackSettings
  );
  if (res) return res;
  const def: AccRecordRetentionRuleValue = {
    recordRetentionYears: Math.max(10, fallbackSettings?.taxSettings.recordRetentionYears ?? 10),
  };
  return {
    ruleKey: buildRuleKey('RECORD_RETENTION', 'RECORD_RETENTION'),
    ruleType: 'RECORD_RETENTION',
    code: 'RECORD_RETENTION',
    label: 'Record Retention',
    category: 'statutory',
    value: def,
    defaultValue: def,
    versionId: 'ver_fallback_retention',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveEclMatrix(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccEclMatrixSettings> {
  const res = getEffectiveRule<AccEclMatrixSettings>(
    rateSettings,
    'ECL_MATRIX',
    'ECL_MATRIX',
    asOfDate,
    fallbackSettings
  );
  if (res) return res;
  const def: AccEclMatrixSettings = { ...DEFAULT_ECL_MATRIX, ...(fallbackSettings?.eclMatrix || {}) };
  return {
    ruleKey: buildRuleKey('ECL_MATRIX', 'ECL_MATRIX'),
    ruleType: 'ECL_MATRIX',
    code: 'ECL_MATRIX',
    label: 'ECL Matrix',
    category: 'policy',
    value: def,
    defaultValue: { ...DEFAULT_ECL_MATRIX },
    versionId: 'ver_fallback_ecl',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveLeaveTicketPolicy(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccLeaveTicketPolicySettings> {
  const res = getEffectiveRule<AccLeaveTicketPolicySettings>(
    rateSettings,
    'LEAVE_TICKET_ACCRUAL',
    'LEAVE_TICKET_ACCRUAL',
    asOfDate,
    fallbackSettings
  );
  if (res) return res;
  return {
    ruleKey: buildRuleKey('LEAVE_TICKET_ACCRUAL', 'LEAVE_TICKET_ACCRUAL'),
    ruleType: 'LEAVE_TICKET_ACCRUAL',
    code: 'LEAVE_TICKET_ACCRUAL',
    label: 'Leave & Air-Ticket Accrual Policy',
    category: 'policy',
    value: { ...DEFAULT_LEAVE_TICKET_POLICY },
    defaultValue: { ...DEFAULT_LEAVE_TICKET_POLICY },
    versionId: 'ver_fallback_leave',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveVisaAmortisation(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccVisaAmortisationSettings> {
  const res = getEffectiveRule<AccVisaAmortisationSettings>(
    rateSettings,
    'VISA_AMORTISATION',
    'VISA_AMORTISATION',
    asOfDate,
    fallbackSettings
  );
  if (res) return res;
  const def: AccVisaAmortisationSettings = {
    ...DEFAULT_VISA_AMORTISATION,
    ...(fallbackSettings?.visaAmortisation || {}),
  };
  return {
    ruleKey: buildRuleKey('VISA_AMORTISATION', 'VISA_AMORTISATION'),
    ruleType: 'VISA_AMORTISATION',
    code: 'VISA_AMORTISATION',
    label: 'Visa Amortisation Policy',
    category: 'policy',
    value: def,
    defaultValue: { ...DEFAULT_VISA_AMORTISATION },
    versionId: 'ver_fallback_visa',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveApprovalThresholds(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccApprovalThresholdsRuleValue> {
  const res = getEffectiveRule<AccApprovalThresholdsRuleValue>(
    rateSettings,
    'APPROVAL_THRESHOLDS',
    'APPROVAL_THRESHOLDS',
    asOfDate,
    fallbackSettings
  );
  if (res) return res;
  const def: AccApprovalThresholdsRuleValue = {
    autoPostLimitQAR: fallbackSettings?.approvalThresholds.autoPostLimitQAR ?? 0,
    financeCheckerAboveQAR: fallbackSettings?.approvalThresholds.financeCheckerAboveQAR ?? 1,
    gmApprovalAboveQAR: fallbackSettings?.approvalThresholds.gmApprovalAboveQAR ?? 50000,
    dualSignOffAboveQAR: fallbackSettings?.approvalThresholds.dualSignOffAboveQAR ?? 250000,
    supplierPaymentApprovalAboveQAR: fallbackSettings?.approvalThresholds.supplierPaymentApprovalAboveQAR ?? 5000,
  };
  return {
    ruleKey: buildRuleKey('APPROVAL_THRESHOLDS', 'APPROVAL_THRESHOLDS'),
    ruleType: 'APPROVAL_THRESHOLDS',
    code: 'APPROVAL_THRESHOLDS',
    label: 'Approval Thresholds',
    category: 'policy',
    value: def,
    defaultValue: def,
    versionId: 'ver_fallback_thresholds',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveBudgetThresholds(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): EffectiveRuleResult<AccBudgetSettings> {
  const res = getEffectiveRule<AccBudgetSettings>(
    rateSettings,
    'BUDGET_THRESHOLDS',
    'BUDGET_THRESHOLDS',
    asOfDate,
    fallbackSettings
  );
  if (res) return res;
  const def: AccBudgetSettings = {
    ...DEFAULT_BUDGET_SETTINGS,
    ...(fallbackSettings?.budgetSettings || {}),
  };
  return {
    ruleKey: buildRuleKey('BUDGET_THRESHOLDS', 'BUDGET_THRESHOLDS'),
    ruleType: 'BUDGET_THRESHOLDS',
    code: 'BUDGET_THRESHOLDS',
    label: 'Budget Thresholds',
    category: 'policy',
    value: def,
    defaultValue: { ...DEFAULT_BUDGET_SETTINGS },
    versionId: 'ver_fallback_budget',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveRatioBenchmarks(
  rateSettings: AccRateSettings | null | undefined,
  asOfDate?: string
): EffectiveRuleResult<AccRatioBenchmarkSettings> {
  const res = getEffectiveRule<AccRatioBenchmarkSettings>(
    rateSettings,
    'RATIO_BENCHMARKS',
    'RATIO_BENCHMARKS',
    asOfDate
  );
  if (res) return res;
  return {
    ruleKey: buildRuleKey('RATIO_BENCHMARKS', 'RATIO_BENCHMARKS'),
    ruleType: 'RATIO_BENCHMARKS',
    code: 'RATIO_BENCHMARKS',
    label: 'Ratio Benchmarks',
    category: 'policy',
    value: { ...DEFAULT_RATIO_BENCHMARKS },
    defaultValue: { ...DEFAULT_RATIO_BENCHMARKS },
    versionId: 'ver_fallback_ratios',
    effectiveFrom: '2019-01-01',
    isDefault: true,
  };
}

export function getEffectiveFxRatesTable(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings?: AccSettings | null,
  asOfDate?: string
): Record<string, number> {
  const root = rateSettings || buildDefaultRateSettings(fallbackSettings);
  const target = asOfDate || getQatarTodayISO();
  const out: Record<string, number> = { QAR: 1 };
  Object.values(root.rules).forEach(entry => {
    if (entry.ruleType === 'FX_RATE') {
      const picked = resolveVersionForDate(entry as AccRuleEntry<AccFxRateRuleValue>, target);
      if (picked.value && picked.value.currency && Number(picked.value.rateToQAR) > 0) {
        out[picked.value.currency.toUpperCase()] = Number(picked.value.rateToQAR);
      }
    }
  });
  return out;
}

export function getEffectiveFxRate(
  rateSettings: AccRateSettings | null | undefined,
  fallbackSettings: AccSettings | null | undefined,
  currency: string,
  asOfDate?: string
): { rateToQAR: number; versionId: string } {
  const code = (currency || 'QAR').trim().toUpperCase();
  if (code === 'QAR') return { rateToQAR: 1, versionId: 'locked_qar' };
  const res = getEffectiveRule<AccFxRateRuleValue>(rateSettings, 'FX_RATE', code, asOfDate, fallbackSettings);
  if (res && Number(res.value.rateToQAR) > 0) {
    return { rateToQAR: Number(res.value.rateToQAR), versionId: res.versionId };
  }
  const fallback = fallbackSettings?.fxRates?.[code] ?? DEFAULT_FX_RATES_TO_QAR[code] ?? 1;
  return { rateToQAR: fallback, versionId: 'ver_fallback_fx' };
}

// ============================================================================
// OVERDUE STATUTORY REVIEW DETECTION
// ============================================================================

function monthsBetweenISO(fromISO: string, toISO: string): number {
  const a = parseISODateParts(fromISO);
  const b = parseISODateParts(toISO);
  if (!a || !b) return 9999;
  return (b.year - a.year) * 12 + (b.month - a.month) + (b.day < a.day ? -0.5 : 0);
}

export interface UnreviewedStatutoryRuleAlert {
  ruleKey: string;
  ruleType: AccRuleType;
  code: string;
  label: string;
  reviewedOn?: string;
  monthsSinceReview: number | null;
}

export function computeUnreviewedStatutoryRules(
  rateSettings: AccRateSettings | null | undefined,
  todayISO: string = getQatarTodayISO()
): UnreviewedStatutoryRuleAlert[] {
  if (!rateSettings) return [];
  const threshold = Math.max(1, rateSettings.reviewReminderMonths || 12);
  const overdue: UnreviewedStatutoryRuleAlert[] = [];

  Object.values(rateSettings.rules).forEach(entry => {
    if (entry.category !== 'statutory') return;
    if (!entry.reviewedOn) {
      overdue.push({
        ruleKey: entry.ruleKey,
        ruleType: entry.ruleType,
        code: entry.code,
        label: entry.label,
        monthsSinceReview: null,
      });
      return;
    }
    const months = monthsBetweenISO(entry.reviewedOn, todayISO);
    if (months >= threshold) {
      overdue.push({
        ruleKey: entry.ruleKey,
        ruleType: entry.ruleType,
        code: entry.code,
        label: entry.label,
        reviewedOn: entry.reviewedOn,
        monthsSinceReview: Math.floor(months),
      });
    }
  });

  return overdue.sort((a, b) => a.label.localeCompare(b.label));
}

// ============================================================================
// VALIDATION HELPERS (PERIOD GUARD & VALUE RANGES)
// ============================================================================

export function validateEffectiveFromPeriod(effectiveFrom: string, periods: AccPeriod[]): void {
  const clean = (effectiveFrom || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean) || !parseISODateParts(clean)) {
    throw new Error('Effective From date must be a valid date (YYYY-MM-DD).');
  }

  const hardClosedMatch = periods.find(
    p => p.status === 'Hard-close' && p.startDate <= clean && clean <= p.endDate
  );
  if (hardClosedMatch) {
    throw new Error(
      `Effective From (${clean}) falls inside hard-closed period "${hardClosedMatch.label}". Rate changes cannot target hard-closed periods.`
    );
  }

  const openPeriods = periods
    .filter(p => p.status === 'Open')
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  if (openPeriods.length > 0 && clean < openPeriods[0].startDate) {
    throw new Error(
      `Effective From (${clean}) cannot be earlier than the earliest Open period start date (${openPeriods[0].startDate}, ${openPeriods[0].label}).`
    );
  }
}

function assertPctRange(n: number, label: string): void {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 100) {
    throw new Error(`${label} must be between 0% and 100%.`);
  }
}

function assertNonNegative(n: number, label: string): void {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) {
    throw new Error(`${label} must be 0 or greater.`);
  }
}

export function validateRuleValue(ruleType: AccRuleType, value: unknown): void {
  if (!value || typeof value !== 'object') {
    throw new Error('Rule value payload is missing or invalid.');
  }
  const v = value as Record<string, unknown>;

  switch (ruleType) {
    case 'CIT_RATE': {
      const ratePct = Number(v.ratePct);
      const qg = Number(v.qatariGccOwnershipPct);
      const fr = Number(v.foreignOwnershipPct);
      assertPctRange(ratePct, 'CIT rate %');
      assertPctRange(qg, 'Qatari/GCC ownership %');
      assertPctRange(fr, 'Foreign ownership %');
      if (Math.abs(qg + fr - 100) > 0.01) {
        throw new Error('Qatari/GCC ownership % + Foreign ownership % must equal 100%.');
      }
      break;
    }
    case 'WHT_CATEGORY': {
      const code = String(v.code || '').trim();
      const label = String(v.label || '').trim();
      const ratePct = Number(v.ratePct);
      if (!code || code.length > 32) {
        throw new Error('WHT category code is required (max 32 characters).');
      }
      if (!label) {
        throw new Error('WHT category description is required.');
      }
      assertPctRange(ratePct, 'WHT rate %');
      break;
    }
    case 'VAT_CONFIG': {
      const ratePct = Number(v.ratePct);
      assertPctRange(ratePct, 'Standard VAT rate %');
      const codes = Array.isArray(v.codes) ? v.codes : [];
      codes.forEach((c: Record<string, unknown>) => {
        assertPctRange(Number(c.ratePct), `VAT code ${String(c.code || '')} rate %`);
      });
      break;
    }
    case 'PILLAR_TWO': {
      assertPctRange(Number(v.minRatePct), 'Pillar Two minimum rate %');
      break;
    }
    case 'LEGAL_RESERVE': {
      const pct = Number(v.legalReservePct);
      const cap = Number(v.legalReserveCapPct);
      assertPctRange(pct, 'Annual legal reserve %');
      assertPctRange(cap, 'Legal reserve share capital cap %');
      if (cap < pct) {
        throw new Error('Legal reserve cap % must be greater than or equal to the annual legal reserve %.');
      }
      break;
    }
    case 'TAX_DEPRECIATION': {
      if (!String(v.category || '').trim()) throw new Error('Asset category name is required.');
      assertPctRange(Number(v.taxDeprRatePct), 'Tax depreciation rate %');
      break;
    }
    case 'LOSS_CARRY_FORWARD': {
      const maxYears = Number(v.maxYears);
      if (!Number.isFinite(maxYears) || !Number.isInteger(maxYears) || maxYears < 0 || maxYears > 50) {
        throw new Error('Loss carry-forward years must be a whole number between 0 and 50 (0 = unlimited).');
      }
      break;
    }
    case 'FILING_DEADLINES': {
      const cit = Number(v.citFilingMonthsAfterYearEnd);
      const wht = Number(v.whtFilingDayOfNextMonth);
      const wps = Number(v.wpsMonthlyDueDay);
      if (!Number.isInteger(cit) || cit < 1 || cit > 12) {
        throw new Error('CIT filing months after year-end must be between 1 and 12.');
      }
      if (!Number.isInteger(wht) || wht < 1 || wht > 28) {
        throw new Error('WHT monthly due day must be between 1 and 28.');
      }
      if (!Number.isInteger(wps) || wps < 1 || wps > 28) {
        throw new Error('WPS monthly due day must be between 1 and 28.');
      }
      break;
    }
    case 'RECORD_RETENTION': {
      const yrs = Number(v.recordRetentionYears);
      if (!Number.isFinite(yrs) || !Number.isInteger(yrs) || yrs < 10 || yrs > 50) {
        throw new Error('Record retention period must be at least 10 years (minimum statutory retention).');
      }
      break;
    }
    case 'ECL_MATRIX': {
      const c = Number(v.currentPct);
      const d1 = Number(v.days1to30Pct);
      const d2 = Number(v.days31to60Pct);
      const d3 = Number(v.days61to90Pct);
      const d4 = Number(v.days91to120Pct);
      const d5 = Number(v.over120Pct);
      assertPctRange(c, 'Current ECL %');
      assertPctRange(d1, '1-30 Days ECL %');
      assertPctRange(d2, '31-60 Days ECL %');
      assertPctRange(d3, '61-90 Days ECL %');
      assertPctRange(d4, '91-120 Days ECL %');
      assertPctRange(d5, 'Over 120 Days ECL %');
      if (d1 < c || d2 < d1 || d3 < d2 || d4 < d3 || d5 < d4) {
        throw new Error('ECL ageing bucket percentages must be non-decreasing across older ageing buckets.');
      }
      break;
    }
    case 'BOOK_DEPRECIATION': {
      if (!String(v.category || '').trim()) throw new Error('Asset category name is required.');
      if (v.method !== 'StraightLine' && v.method !== 'ReducingBalance') {
        throw new Error('Depreciation method must be StraightLine or ReducingBalance.');
      }
      const life = Number(v.usefulLifeMonths);
      if (!Number.isFinite(life) || !Number.isInteger(life) || life < 1 || life > 1200) {
        throw new Error('Useful life must be between 1 and 1200 months.');
      }
      assertPctRange(Number(v.annualDeprRatePct), 'Book depreciation rate %');
      break;
    }
    case 'LEAVE_TICKET_ACCRUAL': {
      assertNonNegative(Number(v.annualAirTicketAmountQAR), 'Annual air ticket allowance (QAR)');
      const src = String(v.leaveDaysSource || '');
      if (!['qatar-law-tenure', 'fixed-21', 'fixed-28', 'employee-entitlement'].includes(src)) {
        throw new Error('Invalid annual leave days accrual basis.');
      }
      const days = Number(v.customAnnualLeaveDays);
      if (!Number.isFinite(days) || days < 0 || days > 90) {
        throw new Error('Annual leave days must be between 0 and 90.');
      }
      break;
    }
    case 'VISA_AMORTISATION': {
      const m = Number(v.defaultMonths);
      if (!Number.isInteger(m) || m < 1 || m > 60) {
        throw new Error('Default visa amortisation months must be between 1 and 60.');
      }
      break;
    }
    case 'APPROVAL_THRESHOLDS': {
      assertNonNegative(Number(v.autoPostLimitQAR), 'Auto-post limit (QAR)');
      assertNonNegative(Number(v.financeCheckerAboveQAR), 'Finance checker threshold (QAR)');
      assertNonNegative(Number(v.gmApprovalAboveQAR), 'GM approval threshold (QAR)');
      assertNonNegative(Number(v.dualSignOffAboveQAR), 'Dual sign-off threshold (QAR)');
      assertNonNegative(Number(v.supplierPaymentApprovalAboveQAR), 'Supplier payment approval threshold (QAR)');
      break;
    }
    case 'BUDGET_THRESHOLDS': {
      const warn = Number(v.warningThresholdPct);
      const crit = Number(v.criticalThresholdPct);
      if (!Number.isFinite(warn) || warn < 10 || warn > 200) {
        throw new Error('Budget warning threshold % must be between 10% and 200%.');
      }
      if (!Number.isFinite(crit) || crit < warn || crit > 300) {
        throw new Error('Budget critical threshold % must be greater than or equal to warning threshold %.');
      }
      break;
    }
    case 'RATIO_BENCHMARKS': {
      assertPctRange(Number(v.debtToAssetsMaxPct), 'Total Liabilities / Total Assets max %');
      if (!String(v.currentRatioRange || '').trim() || !String(v.quickRatioMin || '').trim()) {
        throw new Error('Ratio benchmark labels cannot be empty.');
      }
      break;
    }
    case 'FX_RATE': {
      const ccy = String(v.currency || '').trim().toUpperCase();
      if (!ccy || ccy.length < 3 || ccy.length > 6) {
        throw new Error('Currency code must be 3 to 6 characters (e.g. USD, EUR).');
      }
      if (ccy === 'QAR') {
        throw new Error('Base currency QAR is locked at 1.0000 and cannot be modified.');
      }
      const rate = Number(v.rateToQAR);
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error(`FX rate for ${ccy} must be strictly greater than 0.`);
      }
      break;
    }
  }
}

// ============================================================================
// RULE MUTATIONS & TWO-PERSON STATUTORY APPROVAL WORKFLOW
// ============================================================================

function requireCurrentAuthUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Signed-in Firebase user session is required to modify accounting rules.');
  }
  return uid;
}

function buildUpdatedLegacySettings(
  current: AccSettings,
  ruleType: AccRuleType,
  code: string,
  value: unknown,
  effectiveFrom: string
): AccSettings {
  const next: AccSettings = {
    ...current,
    taxSettings: { ...current.taxSettings },
    statutoryReserve: { ...current.statutoryReserve },
    eclMatrix: { ...current.eclMatrix },
    visaAmortisation: { ...current.visaAmortisation },
    approvalThresholds: { ...current.approvalThresholds, enforceMakerChecker: true },
    budgetSettings: { ...(current.budgetSettings || DEFAULT_BUDGET_SETTINGS) },
    fxRates: { ...current.fxRates, QAR: 1 },
    whtCategories: current.whtCategories.map(w => ({ ...w })),
  };

  switch (ruleType) {
    case 'CIT_RATE': {
      const v = value as AccCitRuleValue;
      next.taxSettings.corporateIncomeTaxRatePct = v.ratePct;
      next.taxSettings.qatariGccOwnershipPct = v.qatariGccOwnershipPct;
      next.taxSettings.foreignOwnershipPct = v.foreignOwnershipPct;
      next.taxSettings.citEffectiveFrom = effectiveFrom;
      break;
    }
    case 'WHT_CATEGORY': {
      const v = value as AccWhtCategoryRuleValue;
      const idx = next.whtCategories.findIndex(w => w.code === code);
      const item: AccWhtCategory = {
        code: v.code,
        label: v.label,
        ratePct: v.ratePct,
        effectiveFrom,
        notes: v.notes,
        active: v.active,
      };
      if (idx >= 0) next.whtCategories[idx] = item;
      else next.whtCategories.push(item);
      break;
    }
    case 'VAT_CONFIG': {
      const v = value as AccVatConfigRuleValue;
      next.taxSettings.vatEnabled = Boolean(v.enabled);
      next.taxSettings.vatRatePct = v.ratePct;
      next.taxSettings.vatEffectiveFrom = effectiveFrom;
      next.taxSettings.vatCodes = v.codes.map(c => ({ ...c }));
      break;
    }
    case 'PILLAR_TWO': {
      const v = value as AccPillarTwoRuleValue;
      next.taxSettings.pillarTwoEnabled = Boolean(v.enabled);
      next.taxSettings.pillarTwoMinRatePct = v.minRatePct;
      next.taxSettings.pillarTwoEffectiveFrom = effectiveFrom;
      break;
    }
    case 'LEGAL_RESERVE': {
      const v = value as AccLegalReserveRuleValue;
      next.statutoryReserve.legalReservePct = v.legalReservePct;
      next.statutoryReserve.legalReserveCapPct = v.legalReserveCapPct;
      break;
    }
    case 'FILING_DEADLINES': {
      const v = value as AccFilingDeadlinesRuleValue;
      next.taxSettings.citFilingMonthsAfterYearEnd = v.citFilingMonthsAfterYearEnd;
      next.taxSettings.whtFilingDayOfNextMonth = v.whtFilingDayOfNextMonth;
      next.taxSettings.wpsMonthlyDueDay = v.wpsMonthlyDueDay;
      break;
    }
    case 'RECORD_RETENTION': {
      const v = value as AccRecordRetentionRuleValue;
      next.taxSettings.recordRetentionYears = v.recordRetentionYears;
      break;
    }
    case 'ECL_MATRIX': {
      next.eclMatrix = { ...(value as AccEclMatrixSettings) };
      break;
    }
    case 'VISA_AMORTISATION': {
      next.visaAmortisation = { ...(value as AccVisaAmortisationSettings) };
      break;
    }
    case 'APPROVAL_THRESHOLDS': {
      const v = value as AccApprovalThresholdsRuleValue;
      next.approvalThresholds = {
        ...next.approvalThresholds,
        autoPostLimitQAR: v.autoPostLimitQAR,
        financeCheckerAboveQAR: v.financeCheckerAboveQAR,
        gmApprovalAboveQAR: v.gmApprovalAboveQAR,
        dualSignOffAboveQAR: v.dualSignOffAboveQAR,
        supplierPaymentApprovalAboveQAR: v.supplierPaymentApprovalAboveQAR,
        enforceMakerChecker: true,
      };
      break;
    }
    case 'BUDGET_THRESHOLDS': {
      next.budgetSettings = { ...(value as AccBudgetSettings) };
      break;
    }
    case 'FX_RATE': {
      const v = value as AccFxRateRuleValue;
      next.fxRates[v.currency.toUpperCase()] = roundQAR(v.rateToQAR);
      break;
    }
    default:
      break;
  }
  return next;
}

async function bestEffortSyncLegacySettings(
  actor: AccActor,
  legacySettings: AccSettings | null | undefined,
  updates: Array<{ ruleType: AccRuleType; code: string; value: unknown; effectiveFrom: string }>
): Promise<void> {
  // Admin has isAccRulesEditor() but intentionally NOT isAccManager() on acc_settings/default.
  if (actor.role === 'Admin' || !legacySettings) return;
  try {
    let next = legacySettings;
    for (const u of updates) {
      next = buildUpdatedLegacySettings(next, u.ruleType, u.code, u.value, u.effectiveFrom);
    }
    const batch = writeBatch(db);
    batch.set(
      doc(db, SETTINGS_COLLECTION, 'default'),
      cleanForFirestore({
        ...next,
        id: 'default',
        baseCurrency: 'QAR',
        updatedAt: new Date().toISOString(),
        updatedBy: actor.userName,
      })
    );
    await batch.commit();
  } catch {
    // Non-fatal: rateSettings in acc_rate_settings/default is the authoritative rule source.
  }
}

export async function submitRuleChange(params: {
  rateSettings: AccRateSettings;
  legacySettings?: AccSettings | null;
  categoryMappings?: AccAssetCategoryMapping[];
  periods: AccPeriod[];
  ruleType: AccRuleType;
  code: string;
  label: string;
  category: AccRuleCategory;
  proposedValue: unknown;
  effectiveFrom: string;
  reason?: string;
  reference?: string;
  actionKind?: 'Edit' | 'Create' | 'ResetDefault';
  actor: AccActor;
}): Promise<{ rateSettings: AccRateSettings; change: AccRuleChange; pendingApproval: boolean }> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const uid = requireCurrentAuthUid();
  const {
    rateSettings,
    legacySettings,
    categoryMappings,
    periods,
    ruleType,
    code,
    label,
    category,
    proposedValue,
    effectiveFrom,
    reason,
    reference,
    actionKind = 'Edit',
    actor,
  } = params;

  const cleanCode = ruleType === 'FX_RATE' ? code.trim().toUpperCase() : code.trim();
  const cleanReason = (reason || '').trim();
  const cleanReference = (reference || '').trim();

  validateEffectiveFromPeriod(effectiveFrom, periods);
  validateRuleValue(ruleType, proposedValue);

  if (category === 'statutory' && cleanReference.length < 3) {
    throw new Error(
      'A Law / Gazette / GTA Circular reference is required when changing a statutory rule.'
    );
  }
  if (category === 'policy' && cleanReason.length < 3) {
    throw new Error('A clear business reason is required when changing a company policy rule.');
  }

  const ruleKey = buildRuleKey(ruleType, cleanCode);
  const existingEntry = rateSettings.rules[ruleKey];
  const previousValue = existingEntry
    ? resolveVersionForDate(existingEntry, effectiveFrom).value
    : null;

  const nowISO = new Date().toISOString();
  const changeId = makeSafeId('rulechg');
  const needsSecondApproval =
    category === 'statutory' && rateSettings.requireStatutorySecondApproval;

  if (needsSecondApproval) {
    const changeRecord: AccRuleChange = cleanForFirestore({
      id: changeId,
      ruleKey,
      ruleType,
      code: cleanCode,
      label,
      category,
      actionKind: existingEntry ? actionKind : 'Create',
      status: 'Pending',
      effectiveFrom,
      previousValue,
      proposedValue,
      reason: cleanReason || undefined,
      reference: cleanReference || undefined,
      proposerId: actor.userId,
      proposerUid: uid,
      proposerEmpNo: actor.empNo,
      proposerName: actor.userName,
      proposerRole: actor.role,
      requestedAt: nowISO,
    });

    const batch = writeBatch(db);
    batch.set(doc(db, RULE_CHANGES_COLLECTION, changeId), changeRecord);
    addAuditLogToBatch(batch, {
      actor,
      action: 'PROPOSE_STATUTORY_RULE_CHANGE',
      entityType: 'AccRuleChange',
      entityId: changeId,
      summary: `Proposed ${category} change to ${label} effective ${effectiveFrom} (Ref: ${cleanReference}) — awaiting 2nd approval`,
      before: previousValue as Record<string, unknown> | null,
      after: changeRecord as unknown as Record<string, unknown>,
    });

    try {
      await batch.commit();
      return { rateSettings, change: changeRecord, pendingApproval: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${RULE_CHANGES_COLLECTION}/${changeId}`);
      throw err;
    }
  }

  // Immediate apply (Company Policy OR Statutory when 2-person approval toggle is OFF)
  const versionId = makeSafeId('ver');
  const versionObj: AccRuleVersion<unknown> = cleanForFirestore({
    versionId,
    effectiveFrom,
    value: proposedValue,
    changedById: actor.userId,
    changedByName: actor.userName,
    changedByRole: actor.role,
    changedAt: nowISO,
    reason: cleanReason || undefined,
    reference: cleanReference || undefined,
  });

  const changeRecord: AccRuleChange = cleanForFirestore({
    id: changeId,
    ruleKey,
    ruleType,
    code: cleanCode,
    label,
    category,
    actionKind: existingEntry ? actionKind : 'Create',
    status: 'Applied',
    effectiveFrom,
    previousValue,
    proposedValue,
    reason: cleanReason || undefined,
    reference: cleanReference || undefined,
    versionId,
    proposerId: actor.userId,
    proposerUid: uid,
    proposerEmpNo: actor.empNo,
    proposerName: actor.userName,
    proposerRole: actor.role,
    requestedAt: nowISO,
    reviewedAt: nowISO,
  });

  const updatedRoot = await runTransaction(db, async tx => {
    const rateRef = doc(db, RATE_SETTINGS_COLLECTION, RATE_SETTINGS_DOC_ID);
    const rateSnap = await tx.get(rateRef);
    const baseRoot = rateSnap.exists()
      ? mergeRateSettingsWithDefaults(
          rateSnap.data() as Partial<AccRateSettings>,
          legacySettings,
          categoryMappings
        )
      : mergeRateSettingsWithDefaults(rateSettings, legacySettings, categoryMappings);

    const catMapRef =
      ruleType === 'TAX_DEPRECIATION' || ruleType === 'BOOK_DEPRECIATION'
        ? doc(db, ASSET_CAT_MAPS_COL, sanitizeAssetCategoryId(cleanCode))
        : null;
    const catMapSnap = catMapRef ? await tx.get(catMapRef) : null;

    const currentEntry = baseRoot.rules[ruleKey];
    const nextEntry: AccRuleEntry<unknown> = cleanForFirestore({
      ruleKey,
      ruleType,
      code: cleanCode,
      label: currentEntry?.label || label,
      category,
      defaultValue: currentEntry?.defaultValue ?? proposedValue,
      versions: [...(currentEntry?.versions || []), versionObj],
      lastChangedBy: actor.userName,
      lastChangedById: actor.userId,
      lastChangedAt: nowISO,
      lastReason: cleanReason || undefined,
      lastReference: cleanReference || undefined,
      reviewedBy: currentEntry?.reviewedBy,
      reviewedById: currentEntry?.reviewedById,
      reviewedOn: currentEntry?.reviewedOn,
      reviewerNote: currentEntry?.reviewerNote,
    });

    const nextSettings: AccRateSettings = cleanForFirestore({
      ...baseRoot,
      id: 'default',
      baseCurrency: 'QAR',
      enforceMakerChecker: true,
      rules: {
        ...baseRoot.rules,
        [ruleKey]: nextEntry,
      },
      updatedAt: nowISO,
      updatedBy: actor.userName,
    });

    tx.set(rateRef, nextSettings);
    tx.set(doc(db, RULE_CHANGES_COLLECTION, changeId), changeRecord);

    if (catMapRef && catMapSnap?.exists()) {
      if (ruleType === 'TAX_DEPRECIATION') {
        const tv = proposedValue as AccTaxDepreciationRuleValue;
        tx.update(catMapRef, cleanForFirestore({
          defaultTaxDeprRatePct: tv.taxDeprRatePct,
          updatedAt: nowISO,
          updatedBy: actor.userName,
        }));
      } else if (ruleType === 'BOOK_DEPRECIATION') {
        const bv = proposedValue as AccBookDepreciationRuleValue;
        tx.update(catMapRef, cleanForFirestore({
          defaultMethod: bv.method,
          defaultUsefulLifeMonths: bv.usefulLifeMonths,
          defaultAnnualRatePct: bv.annualDeprRatePct,
          updatedAt: nowISO,
          updatedBy: actor.userName,
        }));
      }
    }

    setAuditLogInTransaction(tx, {
      actor,
      action: 'APPLY_RULE_CHANGE',
      entityType: 'AccRateSettings',
      entityId: ruleKey,
      summary: `Applied ${category} rule "${label}" effective ${effectiveFrom}`,
      before: previousValue as Record<string, unknown> | null,
      after: proposedValue as Record<string, unknown>,
    });

    return nextSettings;
  }).catch(err => {
    handleFirestoreError(err, OperationType.WRITE, `${RATE_SETTINGS_COLLECTION}/${RATE_SETTINGS_DOC_ID}`);
    throw err;
  });

  await bestEffortSyncLegacySettings(actor, legacySettings, [
    { ruleType, code: cleanCode, value: proposedValue, effectiveFrom },
  ]);

  return { rateSettings: updatedRoot, change: changeRecord, pendingApproval: false };
}

export async function approveStatutoryRuleChange(params: {
  change: AccRuleChange;
  rateSettings: AccRateSettings;
  legacySettings?: AccSettings | null;
  categoryMappings?: AccAssetCategoryMapping[];
  periods: AccPeriod[];
  decisionNote?: string;
  actor: AccActor;
}): Promise<{ rateSettings: AccRateSettings; change: AccRuleChange }> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const uid = requireCurrentAuthUid();
  const { change, rateSettings, legacySettings, categoryMappings, periods, decisionNote, actor } = params;

  if (change.status !== 'Pending') {
    throw new Error(`Rule change "${change.id}" is already ${change.status}.`);
  }
  if (actor.userId === change.proposerId || uid === change.proposerUid) {
    throw new Error(
      'Two-person statutory governance blocks self-approval. A different authorised user must approve this change.'
    );
  }

  validateEffectiveFromPeriod(change.effectiveFrom, periods);
  if (change.ruleType !== 'GOVERNANCE_POLICY') {
    validateRuleValue(change.ruleType, change.proposedValue);
  }

  const nowISO = new Date().toISOString();
  const versionId = makeSafeId('ver');

  const result = await runTransaction(db, async tx => {
    const chgRef = doc(db, RULE_CHANGES_COLLECTION, change.id);
    const chgSnap = await tx.get(chgRef);
    if (!chgSnap.exists()) {
      throw new Error('Pending rule change record not found.');
    }
    const freshChange = chgSnap.data() as AccRuleChange;
    if (freshChange.status !== 'Pending') {
      throw new Error(`Rule change is no longer Pending (status: ${freshChange.status}).`);
    }
    if (actor.userId === freshChange.proposerId || uid === freshChange.proposerUid) {
      throw new Error('Proposer cannot approve their own statutory rule change.');
    }

    const rateRef = doc(db, RATE_SETTINGS_COLLECTION, RATE_SETTINGS_DOC_ID);
    const rateSnap = await tx.get(rateRef);
    const baseRoot = rateSnap.exists()
      ? mergeRateSettingsWithDefaults(
          rateSnap.data() as Partial<AccRateSettings>,
          legacySettings,
          categoryMappings
        )
      : mergeRateSettingsWithDefaults(rateSettings, legacySettings, categoryMappings);

    const catMapRef =
      freshChange.ruleType === 'TAX_DEPRECIATION' || freshChange.ruleType === 'BOOK_DEPRECIATION'
        ? doc(db, ASSET_CAT_MAPS_COL, sanitizeAssetCategoryId(freshChange.code))
        : null;
    const catMapSnap = catMapRef ? await tx.get(catMapRef) : null;

    const currentEntry = baseRoot.rules[freshChange.ruleKey];
    const versionObj: AccRuleVersion<unknown> = cleanForFirestore({
      versionId,
      effectiveFrom: freshChange.effectiveFrom,
      value: freshChange.proposedValue,
      changedById: freshChange.proposerId,
      changedByName: freshChange.proposerName,
      changedByRole: freshChange.proposerRole,
      changedAt: freshChange.requestedAt,
      approvedById: actor.userId,
      approvedByName: actor.userName,
      approvedAt: nowISO,
      reason: freshChange.reason,
      reference: freshChange.reference,
    });

    const nextEntry: AccRuleEntry<unknown> = cleanForFirestore({
      ruleKey: freshChange.ruleKey,
      ruleType: freshChange.ruleType as AccRuleType,
      code: freshChange.code,
      label: currentEntry?.label || freshChange.label,
      category: freshChange.category,
      defaultValue: currentEntry?.defaultValue ?? freshChange.proposedValue,
      versions: [...(currentEntry?.versions || []), versionObj],
      lastChangedBy: `${freshChange.proposerName} (Approved: ${actor.userName})`,
      lastChangedById: freshChange.proposerId,
      lastChangedAt: nowISO,
      lastReason: freshChange.reason,
      lastReference: freshChange.reference,
      reviewedBy: currentEntry?.reviewedBy,
      reviewedById: currentEntry?.reviewedById,
      reviewedOn: currentEntry?.reviewedOn,
      reviewerNote: currentEntry?.reviewerNote,
    });

    const nextSettings: AccRateSettings = cleanForFirestore({
      ...baseRoot,
      id: 'default',
      baseCurrency: 'QAR',
      enforceMakerChecker: true,
      rules: {
        ...baseRoot.rules,
        [freshChange.ruleKey]: nextEntry,
      },
      updatedAt: nowISO,
      updatedBy: actor.userName,
    });

    const approvedChange: AccRuleChange = cleanForFirestore({
      ...freshChange,
      status: 'Approved',
      versionId,
      approverId: actor.userId,
      approverUid: uid,
      approverEmpNo: actor.empNo,
      approverName: actor.userName,
      approverRole: actor.role,
      reviewedAt: nowISO,
      decisionNote: (decisionNote || '').trim() || undefined,
    });

    tx.set(rateRef, nextSettings);
    tx.set(chgRef, approvedChange);

    if (catMapRef && catMapSnap?.exists() && freshChange.ruleType === 'TAX_DEPRECIATION') {
      const tv = freshChange.proposedValue as AccTaxDepreciationRuleValue;
      tx.update(catMapRef, cleanForFirestore({
        defaultTaxDeprRatePct: tv.taxDeprRatePct,
        updatedAt: nowISO,
        updatedBy: actor.userName,
      }));
    }

    setAuditLogInTransaction(tx, {
      actor,
      action: 'APPROVE_STATUTORY_RULE_CHANGE',
      entityType: 'AccRuleChange',
      entityId: freshChange.id,
      summary: `Approved statutory rule "${freshChange.label}" effective ${freshChange.effectiveFrom} (proposed by ${freshChange.proposerName})`,
      before: freshChange.previousValue as Record<string, unknown> | null,
      after: approvedChange as unknown as Record<string, unknown>,
    });

    return { rateSettings: nextSettings, change: approvedChange };
  }).catch(err => {
    handleFirestoreError(err, OperationType.WRITE, `${RULE_CHANGES_COLLECTION}/${change.id}`);
    throw err;
  });

  if (change.ruleType !== 'GOVERNANCE_POLICY') {
    await bestEffortSyncLegacySettings(actor, legacySettings, [
      {
        ruleType: change.ruleType,
        code: change.code,
        value: change.proposedValue,
        effectiveFrom: change.effectiveFrom,
      },
    ]);
  }

  return result;
}

export async function rejectStatutoryRuleChange(params: {
  change: AccRuleChange;
  decisionNote: string;
  actor: AccActor;
}): Promise<AccRuleChange> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const uid = requireCurrentAuthUid();
  const { change, decisionNote, actor } = params;
  const note = (decisionNote || '').trim();
  if (note.length < 3) {
    throw new Error('A rejection reason is required.');
  }
  if (change.status !== 'Pending') {
    throw new Error(`Rule change "${change.id}" is already ${change.status}.`);
  }
  if (actor.userId === change.proposerId || uid === change.proposerUid) {
    throw new Error('Proposer cannot reject via checker flow; another authorised user must review.');
  }

  const nowISO = new Date().toISOString();
  const rejected = cleanForFirestore<AccRuleChange>({
    ...change,
    status: 'Rejected',
    approverId: actor.userId,
    approverUid: uid,
    approverEmpNo: actor.empNo,
    approverName: actor.userName,
    approverRole: actor.role,
    reviewedAt: nowISO,
    decisionNote: note,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, RULE_CHANGES_COLLECTION, change.id), rejected);
  addAuditLogToBatch(batch, {
    actor,
    action: 'REJECT_STATUTORY_RULE_CHANGE',
    entityType: 'AccRuleChange',
    entityId: change.id,
    summary: `Rejected statutory rule proposal "${change.label}": ${note}`,
    before: change as unknown as Record<string, unknown>,
    after: rejected as unknown as Record<string, unknown>,
  });

  try {
    await batch.commit();
    return rejected;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${RULE_CHANGES_COLLECTION}/${change.id}`);
    throw err;
  }
}

export async function confirmRuleReviewed(params: {
  rateSettings: AccRateSettings;
  legacySettings?: AccSettings | null;
  categoryMappings?: AccAssetCategoryMapping[];
  ruleKey: string;
  reviewerNote?: string;
  actor: AccActor;
}): Promise<AccRateSettings> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  requireCurrentAuthUid();
  const { rateSettings, legacySettings, categoryMappings, ruleKey, reviewerNote, actor } = params;
  const todayISO = getQatarTodayISO();
  const nowISO = new Date().toISOString();
  const cleanNote = (reviewerNote || '').trim() || undefined;

  return runTransaction(db, async tx => {
    const rateRef = doc(db, RATE_SETTINGS_COLLECTION, RATE_SETTINGS_DOC_ID);
    const rateSnap = await tx.get(rateRef);
    const baseRoot = rateSnap.exists()
      ? mergeRateSettingsWithDefaults(
          rateSnap.data() as Partial<AccRateSettings>,
          legacySettings,
          categoryMappings
        )
      : mergeRateSettingsWithDefaults(rateSettings, legacySettings, categoryMappings);

    const entry = baseRoot.rules[ruleKey];
    if (!entry) {
      throw new Error(`Rule "${ruleKey}" was not found.`);
    }

    const updatedEntry: AccRuleEntry<unknown> = cleanForFirestore({
      ...entry,
      reviewedBy: actor.userName,
      reviewedById: actor.userId,
      reviewedOn: todayISO,
      reviewerNote: cleanNote,
    });

    const nextSettings: AccRateSettings = cleanForFirestore({
      ...baseRoot,
      rules: {
        ...baseRoot.rules,
        [ruleKey]: updatedEntry,
      },
      updatedAt: nowISO,
      updatedBy: actor.userName,
    });

    tx.set(rateRef, nextSettings);
    setAuditLogInTransaction(tx, {
      actor,
      action: 'CONFIRM_RULE_REVIEWED',
      entityType: 'AccRateSettings',
      entityId: ruleKey,
      summary: `Confirmed annual review of "${entry.label}" on ${todayISO}`,
      before: { reviewedOn: entry.reviewedOn || null, reviewedBy: entry.reviewedBy || null },
      after: { reviewedOn: todayISO, reviewedBy: actor.userName, reviewerNote: cleanNote || null },
    });

    return nextSettings;
  }).catch(err => {
    handleFirestoreError(err, OperationType.WRITE, `${RATE_SETTINGS_COLLECTION}/${RATE_SETTINGS_DOC_ID}`);
    throw err;
  });
}

export async function resetRuleToDefault(params: {
  rateSettings: AccRateSettings;
  legacySettings?: AccSettings | null;
  categoryMappings?: AccAssetCategoryMapping[];
  periods: AccPeriod[];
  ruleKey: string;
  effectiveFrom: string;
  reason?: string;
  reference?: string;
  actor: AccActor;
}): Promise<{ rateSettings: AccRateSettings; change: AccRuleChange; pendingApproval: boolean }> {
  const entry = params.rateSettings.rules[params.ruleKey];
  if (!entry) {
    throw new Error(`Rule "${params.ruleKey}" was not found.`);
  }
  return submitRuleChange({
    rateSettings: params.rateSettings,
    legacySettings: params.legacySettings,
    categoryMappings: params.categoryMappings,
    periods: params.periods,
    ruleType: entry.ruleType,
    code: entry.code,
    label: entry.label,
    category: entry.category,
    proposedValue: entry.defaultValue,
    effectiveFrom: params.effectiveFrom,
    reason: params.reason || `Reset to ${STATUTORY_DEFAULTS_PACK_VERSION} starting value`,
    reference:
      params.reference ||
      (entry.category === 'statutory' ? `${STATUTORY_DEFAULTS_PACK_VERSION} reset` : undefined),
    actionKind: 'ResetDefault',
    actor: params.actor,
  });
}

export async function applyStatutoryDefaultsPackV1(params: {
  rateSettings: AccRateSettings;
  legacySettings?: AccSettings | null;
  categoryMappings?: AccAssetCategoryMapping[];
  periods: AccPeriod[];
  effectiveFrom: string;
  reference: string;
  actor: AccActor;
}): Promise<{
  rateSettings: AccRateSettings;
  appliedCount: number;
  queuedCount: number;
  changes: AccRuleChange[];
}> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const uid = requireCurrentAuthUid();
  const { rateSettings, legacySettings, categoryMappings, periods, effectiveFrom, reference, actor } = params;

  validateEffectiveFromPeriod(effectiveFrom, periods);
  const cleanRef = (reference || '').trim();
  if (cleanRef.length < 3) {
    throw new Error('A reference or confirmation note is required to apply the Statutory defaults pack v1.');
  }

  const defaultsPackRoot = buildDefaultRateSettings(null, undefined, actor.userName);
  const statutoryEntries = Object.values(rateSettings.rules).filter(e => e.category === 'statutory');
  const diffs: Array<{ entry: AccRuleEntry<unknown>; targetVal: unknown; currentVal: unknown }> = [];

  statutoryEntries.forEach(entry => {
    const packEntry = defaultsPackRoot.rules[entry.ruleKey];
    const targetVal = packEntry ? packEntry.defaultValue : entry.defaultValue;
    const currentVal = resolveVersionForDate(entry, effectiveFrom).value;
    if (JSON.stringify(currentVal) !== JSON.stringify(targetVal)) {
      diffs.push({ entry, targetVal, currentVal });
    }
  });

  if (diffs.length === 0) {
    return { rateSettings, appliedCount: 0, queuedCount: 0, changes: [] };
  }

  const nowISO = new Date().toISOString();
  const needsSecondApproval = rateSettings.requireStatutorySecondApproval;
  const createdChanges: AccRuleChange[] = [];

  if (needsSecondApproval) {
    const batch = writeBatch(db);
    diffs.forEach(({ entry, targetVal, currentVal }) => {
      const chgId = makeSafeId('rulechg');
      const chg: AccRuleChange = cleanForFirestore({
        id: chgId,
        ruleKey: entry.ruleKey,
        ruleType: entry.ruleType,
        code: entry.code,
        label: entry.label,
        category: 'statutory',
        actionKind: 'DefaultsPack',
        status: 'Pending',
        effectiveFrom,
        previousValue: currentVal,
        proposedValue: targetVal,
        reason: `Apply ${STATUTORY_DEFAULTS_PACK_VERSION}`,
        reference: cleanRef,
        proposerId: actor.userId,
        proposerUid: uid,
        proposerEmpNo: actor.empNo,
        proposerName: actor.userName,
        proposerRole: actor.role,
        requestedAt: nowISO,
      });
      createdChanges.push(chg);
      batch.set(doc(db, RULE_CHANGES_COLLECTION, chgId), chg);
    });

    addAuditLogToBatch(batch, {
      actor,
      action: 'PROPOSE_STATUTORY_DEFAULTS_PACK',
      entityType: 'AccRuleChange',
      entityId: 'defaults_pack_v1',
      summary: `Queued ${diffs.length} statutory defaults pack v1 updates effective ${effectiveFrom} for 2nd approval (Ref: ${cleanRef})`,
      before: null,
      after: { effectiveFrom, reference: cleanRef, count: diffs.length },
    });

    try {
      await batch.commit();
      return {
        rateSettings,
        appliedCount: 0,
        queuedCount: createdChanges.length,
        changes: createdChanges,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, RULE_CHANGES_COLLECTION);
      throw err;
    }
  }

  const updatedRoot = await runTransaction(db, async tx => {
    const rateRef = doc(db, RATE_SETTINGS_COLLECTION, RATE_SETTINGS_DOC_ID);
    const rateSnap = await tx.get(rateRef);
    const baseRoot = rateSnap.exists()
      ? mergeRateSettingsWithDefaults(
          rateSnap.data() as Partial<AccRateSettings>,
          legacySettings,
          categoryMappings
        )
      : mergeRateSettingsWithDefaults(rateSettings, legacySettings, categoryMappings);

    const nextRules = { ...baseRoot.rules };
    for (const { entry, targetVal, currentVal } of diffs) {
      const chgId = makeSafeId('rulechg');
      const verId = makeSafeId('ver');
      const ver: AccRuleVersion<unknown> = cleanForFirestore({
        versionId: verId,
        effectiveFrom,
        value: targetVal,
        changedById: actor.userId,
        changedByName: actor.userName,
        changedByRole: actor.role,
        changedAt: nowISO,
        reason: `Apply ${STATUTORY_DEFAULTS_PACK_VERSION}`,
        reference: cleanRef,
        sourcePack: STATUTORY_DEFAULTS_PACK_VERSION,
      });
      const existing = nextRules[entry.ruleKey] || entry;
      nextRules[entry.ruleKey] = cleanForFirestore({
        ...existing,
        versions: [...(existing.versions || []), ver],
        lastChangedBy: actor.userName,
        lastChangedById: actor.userId,
        lastChangedAt: nowISO,
        lastReason: `Apply ${STATUTORY_DEFAULTS_PACK_VERSION}`,
        lastReference: cleanRef,
      });

      const chg: AccRuleChange = cleanForFirestore({
        id: chgId,
        ruleKey: entry.ruleKey,
        ruleType: entry.ruleType,
        code: entry.code,
        label: entry.label,
        category: 'statutory',
        actionKind: 'DefaultsPack',
        status: 'Applied',
        effectiveFrom,
        previousValue: currentVal,
        proposedValue: targetVal,
        reason: `Apply ${STATUTORY_DEFAULTS_PACK_VERSION}`,
        reference: cleanRef,
        versionId: verId,
        proposerId: actor.userId,
        proposerUid: uid,
        proposerEmpNo: actor.empNo,
        proposerName: actor.userName,
        proposerRole: actor.role,
        requestedAt: nowISO,
        reviewedAt: nowISO,
      });
      createdChanges.push(chg);
      tx.set(doc(db, RULE_CHANGES_COLLECTION, chgId), chg);
    }

    const nextSettings: AccRateSettings = cleanForFirestore({
      ...baseRoot,
      defaultsPackVersion: STATUTORY_DEFAULTS_PACK_VERSION,
      defaultsPackAppliedAt: nowISO,
      rules: nextRules,
      updatedAt: nowISO,
      updatedBy: actor.userName,
    });

    tx.set(rateRef, nextSettings);
    setAuditLogInTransaction(tx, {
      actor,
      action: 'APPLY_STATUTORY_DEFAULTS_PACK',
      entityType: 'AccRateSettings',
      entityId: 'defaults_pack_v1',
      summary: `Applied ${STATUTORY_DEFAULTS_PACK_VERSION} (${diffs.length} statutory rules) effective ${effectiveFrom}`,
      before: null,
      after: { effectiveFrom, reference: cleanRef, count: diffs.length },
    });
    return nextSettings;
  }).catch(err => {
    handleFirestoreError(err, OperationType.WRITE, `${RATE_SETTINGS_COLLECTION}/${RATE_SETTINGS_DOC_ID}`);
    throw err;
  });

  await bestEffortSyncLegacySettings(
    actor,
    legacySettings,
    diffs.map(d => ({
      ruleType: d.entry.ruleType,
      code: d.entry.code,
      value: d.targetVal,
      effectiveFrom,
    }))
  );

  return {
    rateSettings: updatedRoot,
    appliedCount: createdChanges.length,
    queuedCount: 0,
    changes: createdChanges,
  };
}

export async function updateRuleGovernanceConfig(params: {
  rateSettings: AccRateSettings;
  legacySettings?: AccSettings | null;
  categoryMappings?: AccAssetCategoryMapping[];
  requireStatutorySecondApproval: boolean;
  reviewReminderMonths: number;
  reason: string;
  actor: AccActor;
}): Promise<{ rateSettings: AccRateSettings; change: AccRuleChange }> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore quota is currently paused.');
  }
  const uid = requireCurrentAuthUid();
  const {
    rateSettings,
    legacySettings,
    categoryMappings,
    requireStatutorySecondApproval,
    reviewReminderMonths,
    reason,
    actor,
  } = params;

  const cleanReason = (reason || '').trim();
  if (cleanReason.length < 3) {
    throw new Error('A reason is required to change Rules & Rates governance controls.');
  }
  const months = Math.trunc(Number(reviewReminderMonths));
  if (!Number.isFinite(months) || months < 1 || months > 60) {
    throw new Error('Annual review reminder interval must be between 1 and 60 months.');
  }

  const nowISO = new Date().toISOString();
  const todayISO = getQatarTodayISO();
  const changeId = makeSafeId('rulechg');
  const prevState = {
    requireStatutorySecondApproval: rateSettings.requireStatutorySecondApproval,
    reviewReminderMonths: rateSettings.reviewReminderMonths,
  };
  const nextState = {
    requireStatutorySecondApproval: Boolean(requireStatutorySecondApproval),
    reviewReminderMonths: months,
  };

  const change: AccRuleChange = cleanForFirestore({
    id: changeId,
    ruleKey: 'GOVERNANCE_POLICY::DEFAULT',
    ruleType: 'GOVERNANCE_POLICY',
    code: 'DEFAULT',
    label: 'Statutory Second Approval & Review Reminder Governance',
    category: 'policy',
    actionKind: 'GovernanceToggle',
    status: 'Applied',
    effectiveFrom: todayISO,
    previousValue: prevState,
    proposedValue: nextState,
    reason: cleanReason,
    proposerId: actor.userId,
    proposerUid: uid,
    proposerEmpNo: actor.empNo,
    proposerName: actor.userName,
    proposerRole: actor.role,
    requestedAt: nowISO,
    reviewedAt: nowISO,
  });

  const nextRoot = await runTransaction(db, async tx => {
    const rateRef = doc(db, RATE_SETTINGS_COLLECTION, RATE_SETTINGS_DOC_ID);
    const rateSnap = await tx.get(rateRef);
    const baseRoot = rateSnap.exists()
      ? mergeRateSettingsWithDefaults(
          rateSnap.data() as Partial<AccRateSettings>,
          legacySettings,
          categoryMappings
        )
      : mergeRateSettingsWithDefaults(rateSettings, legacySettings, categoryMappings);

    const nextSettings: AccRateSettings = cleanForFirestore({
      ...baseRoot,
      requireStatutorySecondApproval: Boolean(requireStatutorySecondApproval),
      reviewReminderMonths: months,
      updatedAt: nowISO,
      updatedBy: actor.userName,
    });

    tx.set(rateRef, nextSettings);
    tx.set(doc(db, RULE_CHANGES_COLLECTION, changeId), change);
    setAuditLogInTransaction(tx, {
      actor,
      action: 'UPDATE_RULE_GOVERNANCE_POLICY',
      entityType: 'AccRateSettings',
      entityId: 'governance',
      summary: `Updated Rules governance (2nd approval: ${requireStatutorySecondApproval ? 'ON' : 'OFF'}, review reminder: ${months} mo)`,
      before: prevState,
      after: nextState,
    });
    return nextSettings;
  }).catch(err => {
    handleFirestoreError(err, OperationType.WRITE, `${RATE_SETTINGS_COLLECTION}/${RATE_SETTINGS_DOC_ID}`);
    throw err;
  });

  return { rateSettings: nextRoot, change };
}
