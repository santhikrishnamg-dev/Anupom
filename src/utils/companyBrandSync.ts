import type { CompanyProfile, Employee } from '../types';

export const DEFAULT_COMPANY_NAME_EN = 'Anupom Trading & Contracting Company';
export const DEFAULT_COMPANY_NAME_AR = '';

const LEGAL_SUFFIX_REGEX =
  /\b(W\.?\s*L\.?\s*L\.?|L\.?\s*L\.?\s*C\.?|S\.?\s*P\.?\s*C\.?|Q\.?\s*P\.?\s*S\.?\s*C\.?|Q\.?\s*S\.?\s*C\.?|P\.?\s*S\.?\s*C\.?|C\.?\s*O\.?|L\.?\s*T\.?\s*D\.?|I\.?\s*N\.?\s*C\.?|C\.?\s*O\.?\s*R\.?\s*P\.?)\s*\.?$/i;

const LEGAL_SUFFIX_AR_MAP: Array<[RegExp, string]> = [
  [/^w\.?\s*l\.?\s*l\.?$/i, 'ذ.م.م'],
  [/^l\.?\s*l\.?\s*c\.?$/i, 'ذ.م.م'],
  [/^s\.?\s*p\.?\s*c\.?$/i, 'ش.ش.و'],
  [/^q\.?\s*p\.?\s*s\.?\s*c\.?$/i, 'ش.م.ع.ق'],
  [/^q\.?\s*s\.?\s*c\.?$/i, 'ش.م.ق'],
  [/^p\.?\s*s\.?\s*c\.?$/i, 'ش.م.ع'],
  [/^l\.?\s*t\.?\s*d\.?$/i, 'المحدودة'],
  [/^i\.?\s*n\.?\s*c\.?$/i, 'إنك'],
  [/^c\.?\s*o\.?\s*r\.?\s*p\.?$/i, 'كورب'],
  [/^c\.?\s*o\.?$/i, 'وشركاه'],
];

const AR_LEGAL_SUFFIX_REGEX =
  /(ذ\.م\.م|ش\.ش\.و|ش\.م\.ع\.ق|ش\.م\.ق|ش\.م\.ع|المحدودة)\s*$/;

const CORPORATE_PHRASE_DICT: Array<[RegExp, string]> = [
  [/\bmanagement\s+solutions\b/gi, 'للحلول الإدارية'],
  [/\bbusiness\s+solutions\b/gi, 'لحلول الأعمال'],
  [/\bhuman\s+resources\b/gi, 'للموارد البشرية'],
  [/\bgeneral\s+trading\b/gi, 'للتجارة العامة'],
  [/\btrading\s*(?:&|and)\s*contracting\b/gi, 'للتجارة والمقاولات'],
  [/\bmiddle\s+east\b/gi, 'الشرق الأوسط'],
  [/\breal\s+estate\b/gi, 'للعقارات'],
  [/\bfacility\s+management\b/gi, 'لإدارة المرافق'],
  [/\bfacilities\s+management\b/gi, 'لإدارة المرافق'],
  [/\bproject\s+management\b/gi, 'لإدارة المشاريع'],
  [/\btechnical\s+services\b/gi, 'للخدمات الفنية'],
  [/\boil\s*(?:&|and)\s*gas\b/gi, 'للنفط والغاز'],
  [/\bsupply\s+chain\b/gi, 'لسلاسل الإمداد'],
];

const CORPORATE_WORD_DICT: Record<string, string> = {
  anupom: 'أنوبوم',
  management: 'للإدارة',
  solutions: 'للحلول',
  solution: 'حلول',
  services: 'للخدمات',
  service: 'خدمة',
  trading: 'للتجارة',
  contracting: 'للمقاولات',
  construction: 'للإنشاءات',
  engineering: 'للهندسة',
  consulting: 'للاستشارات',
  consultancy: 'للاستشارات',
  technologies: 'للتكنولوجيا',
  technology: 'للتكنولوجيا',
  tech: 'تك',
  systems: 'للأنظمة',
  system: 'نظام',
  holding: 'القابضة',
  holdings: 'القابضة',
  group: 'مجموعة',
  international: 'الدولية',
  global: 'العالمية',
  enterprise: 'للمشاريع',
  enterprises: 'للمشاريع',
  logistics: 'للخدمات اللوجستية',
  transport: 'للنقل',
  transportation: 'للنقل',
  maintenance: 'للصيانة',
  industrial: 'الصناعية',
  industries: 'للصناعات',
  industry: 'للصناعة',
  qatar: 'قطر',
  doha: 'الدوحة',
  gulf: 'الخليج',
  arabia: 'العربية',
  arabian: 'العربية',
  united: 'المتحدة',
  company: 'شركة',
  corp: 'كورب',
  corporation: 'مؤسسة',
  partners: 'شركاء',
  ventures: 'للمشاريع',
  capital: 'كابيتال',
  investments: 'للاستثمارات',
  investment: 'للاستثمار',
  energy: 'للطاقة',
  power: 'للطاقة',
  marine: 'البحرية',
  hospitality: 'للضيافة',
  medical: 'الطبية',
  healthcare: 'للرعاية الصحية',
  security: 'للأمن',
  media: 'للإعلام',
  digital: 'الرقمية',
  smart: 'الذكية',
  modern: 'الحديثة',
  prime: 'برايم',
  elite: 'إليت',
  apex: 'أبيكس',
  summit: 'سميت',
  horizon: 'هورايزن',
  vanguard: 'فانغارد',
  pioneer: 'بايونير',
  future: 'المستقبل',
  royal: 'رويال',
  crescent: 'الهلال',
  pearl: 'اللؤلؤة',
  lusail: 'لوسيل',
  al: 'ال',
  and: 'و',
  for: 'لـ',
  of: '',
};

/**
 * Deterministic phonetic transliteration from English word to Arabic script.
 */
function transliterateWordToArabic(rawWord: string): string {
  const word = rawWord.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!word) return '';
  if (/^\d+$/.test(word)) return word;
  if (CORPORATE_WORD_DICT[word]) return CORPORATE_WORD_DICT[word];

  let src = word;
  let out = '';

  if (src.startsWith('al') && src.length > 3) {
    out += 'ال';
    src = src.slice(2);
  }

  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    if (rest.startsWith('tion') || rest.startsWith('sion')) {
      out += 'شن';
      i += 4;
      continue;
    }
    if (rest.startsWith('igh')) {
      out += 'اي';
      i += 3;
      continue;
    }
    if (rest.startsWith('sh')) {
      out += 'ش';
      i += 2;
      continue;
    }
    if (rest.startsWith('ch')) {
      out += 'تش';
      i += 2;
      continue;
    }
    if (rest.startsWith('th')) {
      out += 'ث';
      i += 2;
      continue;
    }
    if (rest.startsWith('ph')) {
      out += 'ف';
      i += 2;
      continue;
    }
    if (rest.startsWith('kh')) {
      out += 'خ';
      i += 2;
      continue;
    }
    if (rest.startsWith('gh')) {
      out += 'غ';
      i += 2;
      continue;
    }
    if (rest.startsWith('qu')) {
      out += 'كو';
      i += 2;
      continue;
    }
    if (rest.startsWith('oo') || rest.startsWith('ou') || rest.startsWith('ow')) {
      out += 'و';
      i += 2;
      continue;
    }
    if (rest.startsWith('ee') || rest.startsWith('ea') || rest.startsWith('ie')) {
      out += 'ي';
      i += 2;
      continue;
    }
    if (rest.startsWith('ai') || rest.startsWith('ay') || rest.startsWith('ei') || rest.startsWith('ey')) {
      out += 'اي';
      i += 2;
      continue;
    }

    const ch = src[i];
    const next = src[i + 1] || '';

    if (ch === next && /[a-z]/.test(ch)) {
      i += 1;
      continue;
    }

    switch (ch) {
      case 'a':
        out += i === 0 ? 'أ' : 'ا';
        break;
      case 'b':
        out += 'ب';
        break;
      case 'c':
        out += next === 'e' || next === 'i' || next === 'y' ? 'س' : 'ك';
        break;
      case 'd':
        out += 'د';
        break;
      case 'e':
        if (i === 0) out += 'إ';
        else if (i === src.length - 1 && src.length > 2) {
          // silent trailing e
        } else {
          out += 'ي';
        }
        break;
      case 'f':
        out += 'ف';
        break;
      case 'g':
        out += next === 'e' || next === 'i' || next === 'y' ? 'ج' : 'غ';
        break;
      case 'h':
        out += 'ه';
        break;
      case 'i':
        out += i === 0 ? 'إ' : 'ي';
        break;
      case 'j':
        out += 'ج';
        break;
      case 'k':
        out += 'ك';
        break;
      case 'l':
        out += 'ل';
        break;
      case 'm':
        out += 'م';
        break;
      case 'n':
        out += 'ن';
        break;
      case 'o':
        out += i === 0 ? 'أو' : 'و';
        break;
      case 'p':
        out += 'ب';
        break;
      case 'q':
        out += 'ك';
        break;
      case 'r':
        out += 'ر';
        break;
      case 's':
        out += 'س';
        break;
      case 't':
        out += 'ت';
        break;
      case 'u':
        out += i === 0 ? 'أو' : 'و';
        break;
      case 'v':
        out += 'ف';
        break;
      case 'w':
        out += 'و';
        break;
      case 'x':
        out += 'كس';
        break;
      case 'y':
        out += 'ي';
        break;
      case 'z':
        out += 'ز';
        break;
      default:
        out += ch;
        break;
    }
    i += 1;
  }

  return out;
}

/**
 * Normalizes an Arabic company name string.
 */
export function normalizeArabicBrandString(val?: string): string {
  if (!val || typeof val !== 'string') return '';
  return val.trim();
}

/**
 * Strips trailing corporate legal suffix (W.L.L., L.L.C., etc.) from an English company name.
 */
export function stripLegalSuffixEn(name: string): string {
  return (name || '').trim().replace(LEGAL_SUFFIX_REGEX, '').replace(/[,\s-]+$/g, '').trim();
}

/**
 * Strips trailing corporate legal suffix (ذ.م.م, etc.) from an Arabic company name.
 */
export function stripLegalSuffixAr(nameAr: string): string {
  return (nameAr || '').trim().replace(AR_LEGAL_SUFFIX_REGEX, '').trim();
}

/**
 * Extracts short brand name (e.g. "Anupom" from "Anupom Trading & Contracting Company").
 */
export function getCompanyShortName(name?: string): string {
  const core = stripLegalSuffixEn(name || DEFAULT_COMPANY_NAME_EN);
  if (!core) return 'Anupom';
  const cleaned = core
    .replace(/\b(management\s+solutions|business\s+solutions|solutions|management|trading|contracting|services|engineering|group|holding|company|international)\b/gi, '')
    .replace(/&/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 2) return cleaned;
  return core.split(/\s+/)[0] || core;
}

export function getCompanyShortNameAr(nameAr?: string): string {
  const core = stripLegalSuffixAr(nameAr || DEFAULT_COMPANY_NAME_AR);
  if (!core) return '';
  const cleaned = core
    .replace(/(للحلول الإدارية|لحلول الأعمال|للحلول|للإدارة|للتجارة|والمقاولات|للمقاولات|للخدمات|للهندسة|القابضة|مجموعة|الدولية)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 2) return cleaned;
  return core.split(/\s+/)[0] || core;
}

/**
 * URL/filename-safe company slug for CSV, PDF, and Excel exports.
 */
export function getCompanySlug(name?: string): string {
  const short = getCompanyShortName(name);
  const slug = short.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return slug || 'Company';
}

/**
 * Deterministically translates/transliterates an English company name to Arabic corporate style.
 */
export function translateCompanyNameToArabic(nameEn: string): string {
  const trimmed = (nameEn || '').trim();
  if (!trimmed) return DEFAULT_COMPANY_NAME_AR;

  let body = trimmed;
  let arabicSuffix = '';
  const suffixMatch = trimmed.match(LEGAL_SUFFIX_REGEX);
  if (suffixMatch && suffixMatch[1]) {
    const rawSuffix = suffixMatch[1].trim();
    for (const [re, arSuf] of LEGAL_SUFFIX_AR_MAP) {
      if (re.test(rawSuffix)) {
        arabicSuffix = arSuf;
        break;
      }
    }
    body = trimmed.slice(0, suffixMatch.index).replace(/[,\s-]+$/g, '').trim();
  }

  // Replace known corporate multi-word phrases with temporary placeholders so word splitting keeps them intact
  const phraseTokens: string[] = [];
  let tokenized = body;
  CORPORATE_PHRASE_DICT.forEach(([re, arPhrase]) => {
    tokenized = tokenized.replace(re, () => {
      const idx = phraseTokens.length;
      phraseTokens.push(arPhrase);
      return ` __PHRASE_${idx}__ `;
    });
  });

  // Handle hyphenated Arabic prefix like Al-Noor or Al Noor
  tokenized = tokenized.replace(/\bAl[- ]([A-Za-z]+)/gi, (_, word) => {
    const ar = CORPORATE_WORD_DICT[word.toLowerCase()] || transliterateWordToArabic(word);
    return ar.startsWith('ال') ? ar : `ال${ar}`;
  });

  const parts = tokenized
    .replace(/&/g, ' & ')
    .split(/[\s,/]+/)
    .map(p => p.trim())
    .filter(Boolean);

  const translatedParts: string[] = [];
  for (const part of parts) {
    const phMatch = part.match(/^__PHRASE_(\d+)__$/);
    if (phMatch) {
      translatedParts.push(phraseTokens[Number(phMatch[1])]);
      continue;
    }
    if (part === '&') {
      translatedParts.push('و');
      continue;
    }
    // Preserve pure Arabic text if user mixed it
    if (/[\u0600-\u06FF]/.test(part)) {
      translatedParts.push(part);
      continue;
    }
    const clean = part.replace(/[^a-zA-Z0-9-]/g, '');
    if (!clean) continue;
    const dictHit = CORPORATE_WORD_DICT[clean.toLowerCase()];
    if (dictHit !== undefined) {
      if (dictHit) translatedParts.push(dictHit);
    } else if (clean.includes('-')) {
      const sub = clean
        .split('-')
        .filter(Boolean)
        .map(s => CORPORATE_WORD_DICT[s.toLowerCase()] || transliterateWordToArabic(s))
        .join(' ');
      if (sub) translatedParts.push(sub);
    } else {
      translatedParts.push(transliterateWordToArabic(clean));
    }
  }

  let joined = translatedParts.join(' ').replace(/\s+و\s+/g, ' و').replace(/\s+/g, ' ').trim();
  if (!joined) joined = 'الشركة';
  return arabicSuffix ? `${joined} ${arabicSuffix}` : joined;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchCaseReplacement(matched: string, replacement: string): string {
  const letters = matched.replace(/[^a-zA-Z]/g, '');
  if (letters && matched === matched.toUpperCase()) {
    return replacement.toUpperCase();
  }
  return replacement;
}

export interface CompanyRenameContext {
  prevName?: string;
  prevNameArabic?: string;
  nextName: string;
  nextNameArabic: string;
}

/**
 * Replaces occurrences of old company names (English & Arabic, full & core & short brand)
 * with the new company name/Arabic name.
 */
export function replaceCompanyNameInText(
  input: string | undefined | null,
  ctx: CompanyRenameContext
): string {
  if (!input || typeof input !== 'string') return input || '';

  const nextName = (ctx.nextName || '').trim() || DEFAULT_COMPANY_NAME_EN;
  const nextNameAr = (ctx.nextNameArabic || '').trim() || translateCompanyNameToArabic(nextName);
  const nextCore = stripLegalSuffixEn(nextName) || nextName;
  const nextShort = getCompanyShortName(nextName);
  const nextArCore = stripLegalSuffixAr(nextNameAr) || nextNameAr;
  const nextArShort = getCompanyShortNameAr(nextNameAr);

  let out = input;

  // 1. Collect candidate English replacements ordered longest -> shortest
  const enPairs: Array<[string, string]> = [];
  const addEnPair = (from: string | undefined, to: string) => {
    const f = (from || '').trim();
    if (!f || f.toLowerCase() === to.toLowerCase()) return;
    enPairs.push([f, to]);
  };

  if (ctx.prevName) {
    addEnPair(ctx.prevName, nextName);
    const prevCore = stripLegalSuffixEn(ctx.prevName);
    if (prevCore && prevCore.toLowerCase() !== ctx.prevName.toLowerCase()) {
      addEnPair(prevCore, nextCore);
    }
    const prevShort = getCompanyShortName(ctx.prevName);
    if (prevShort.length >= 3 && prevShort.toLowerCase() !== nextShort.toLowerCase()) {
      addEnPair(`${prevShort} Internal`, `${nextShort} Internal`);
      addEnPair(prevShort, nextShort);
    }
  }

  // No legacy brand auto-substitution; only rename from explicit prevName -> nextName.

  // Deduplicate by lowercase source and sort longest first
  const seenEn = new Set<string>();
  const uniqueEnPairs = enPairs
    .filter(([from]) => {
      const k = from.toLowerCase();
      if (seenEn.has(k)) return false;
      seenEn.add(k);
      return true;
    })
    .sort((a, b) => b[0].length - a[0].length);

  if (uniqueEnPairs.length > 0) {
    const enRuleEntries = uniqueEnPairs.map(([from, to]) => {
      const patternBody = escapeRegExp(from).replace(/\\\s+| +/g, '\\s+');
      const startsWord = /^[A-Za-z0-9]/.test(from);
      const endsWord = /[A-Za-z0-9]$/.test(from);
      return {
        fromPattern: `${startsWord ? '\\b' : ''}${patternBody}${endsWord ? '\\b' : ''}`,
        re: new RegExp(`^${startsWord ? '\\b' : ''}${patternBody}${endsWord ? '\\b' : ''}$`, 'i'),
        to,
      };
    });
    const combinedEnRe = new RegExp(
      enRuleEntries.map(r => `(?:${r.fromPattern})`).join('|'),
      'gi'
    );
    out = out.replace(combinedEnRe, matched => {
      for (const rule of enRuleEntries) {
        if (rule.re.test(matched)) {
          return matchCaseReplacement(matched, rule.to);
        }
      }
      return matched;
    });
  }

  // 2. Collect candidate Arabic replacements ordered longest -> shortest
  const arPairs: Array<[string, string]> = [];
  const addArPair = (from: string | undefined, to: string) => {
    const f = (from || '').trim();
    if (!f || f === to) return;
    arPairs.push([f, to]);
  };

  if (ctx.prevNameArabic) {
    addArPair(ctx.prevNameArabic, nextNameAr);
    const prevArCore = stripLegalSuffixAr(ctx.prevNameArabic);
    if (prevArCore && prevArCore !== ctx.prevNameArabic) {
      addArPair(prevArCore, nextArCore);
    }
    const prevArShort = getCompanyShortNameAr(ctx.prevNameArabic);
    if (prevArShort.length >= 2 && prevArShort !== nextArShort) {
      addArPair(prevArShort, nextArShort);
    }
  }
  // Only replace explicit previous Arabic name when provided.

  const seenAr = new Set<string>();
  const uniqueArPairs = arPairs
    .filter(([from]) => {
      if (seenAr.has(from)) return false;
      seenAr.add(from);
      return true;
    })
    .sort((a, b) => b[0].length - a[0].length);

  if (uniqueArPairs.length > 0) {
    const arRuleEntries = uniqueArPairs.map(([from, to]) => {
      const pattern = escapeRegExp(from).replace(/\s+/g, '\\s+');
      return {
        pattern,
        re: new RegExp(`^${pattern}$`),
        to,
      };
    });
    const combinedArRe = new RegExp(
      arRuleEntries.map(r => `(?:${r.pattern})`).join('|'),
      'g'
    );
    out = out.replace(combinedArRe, matched => {
      for (const rule of arRuleEntries) {
        if (rule.re.test(matched)) {
          return rule.to;
        }
      }
      return matched;
    });
  }

  return out;
}

/**
 * Checks whether an employee is sponsored directly by the active company
 * (as opposed to an external/partner secondment sponsor).
 */
export function isCompanySponsoredEmployee(
  employee: Pick<Employee, 'sponsor'> | string | null | undefined,
  companyProfile?: Pick<CompanyProfile, 'name' | 'nameArabic'> | null
): boolean {
  const sponsorRaw =
    typeof employee === 'string'
      ? employee
      : employee && typeof employee === 'object'
        ? employee.sponsor || ''
        : '';
  const sponsor = sponsorRaw.trim().toLowerCase();
  if (!sponsor) return true;
  if (sponsor.includes('partner') || sponsor.includes('secondment') || sponsor.includes('external')) {
    return false;
  }

  const activeName = (companyProfile?.name || '').trim().toLowerCase();
  const activeCore = stripLegalSuffixEn(activeName).toLowerCase();
  const activeShort = getCompanyShortName(companyProfile?.name).toLowerCase();

  if (activeName && (sponsor === activeName || sponsor.includes(activeName))) return true;
  if (activeCore && activeCore.length >= 3 && sponsor.includes(activeCore)) return true;
  if (activeShort && activeShort.length >= 3 && sponsor.includes(activeShort)) return true;

  // Canonical internal sponsor identifiers
  return (
    sponsor.includes('anupom') ||
    sponsor === 'atc' ||
    sponsor.startsWith('atc ') ||
    sponsor.endsWith(' atc')
  );
}
