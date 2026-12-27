import {
  Employee,
  EmployeeCareerHistoryRecord,
  EmployeeDocument,
  RecruitmentCandidate,
} from '../types';

const normalizeUpper = (value?: string | null): string =>
  String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();

export const isAleemEmployeeName = (name?: string | null): boolean => {
  const n = normalizeUpper(name);
  if (!n) return false;
  return (
    n === 'ALEEM MOHAMMED MOHAMMED ABBU BAI' ||
    (n.includes('ALEEM') && n.includes('MOHAMMED') && n.includes('ABBU'))
  );
};

export const isTrialNumberPlaceholder = (
  name?: string | null,
  empNo?: string | null
): boolean => {
  const n = normalizeUpper(name);
  const no = String(empNo || '').trim();
  if (no !== '3867' && no !== '3868' && no !== '3869') return false;
  return n === 'TRIAL' || n === 'TRAIL 3' || n === 'TRIAL 3';
};

const toMillis = (emp: Partial<Employee>): number => {
  const raw = (emp as any)?._updatedAt ?? emp?.updatedAt ?? emp?.createdAt;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const isNonEmpty = (val: unknown): boolean => {
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  return true;
};

const mergeAleemRecords = (records: Employee[], targetId: string, nowMs: number): Employee => {
  // Rank records so older ones form base and richer/newer non-empty fields win,
  // with an existing 'emp-3867' / empNo '3867' record prioritized for core identity.
  const ordered = [...records].sort((a, b) => {
    const tDiff = toMillis(a) - toMillis(b);
    if (tDiff !== 0) return tDiff;
    const aScore = (a.empNo === '3867' ? 2 : 0) + (a.id === 'emp-3867' ? 4 : 0);
    const bScore = (b.empNo === '3867' ? 2 : 0) + (b.id === 'emp-3867' ? 4 : 0);
    return aScore - bScore;
  });

  const merged: Record<string, any> = {};
  for (const rec of ordered) {
    Object.entries(rec).forEach(([k, v]) => {
      if (!isNonEmpty(merged[k]) || isNonEmpty(v)) {
        if (isNonEmpty(v) || merged[k] === undefined) {
          merged[k] = v;
        }
      }
    });
  }

  // Ensure canonical username does not linger on 3868 / 3869
  const rawUser = String(merged.username || '')
    .trim()
    .toLowerCase()
    .replace(/^@/, '');
  const nextUsername =
    !rawUser || rawUser === '3868' || rawUser === '3869' || rawUser === '3867'
      ? '3867'
      : rawUser;

  return {
    ...(merged as Employee),
    id: targetId,
    empNo: '3867',
    username: nextUsername,
    _updatedAt: nowMs,
    updatedAt: new Date(nowMs).toISOString(),
  } as Employee;
};

export interface ReconciliationInput {
  employees: Employee[];
  documents: EmployeeDocument[];
  employeeHistory: EmployeeCareerHistoryRecord[];
  recruitmentCandidates: RecruitmentCandidate[];
  nowMs?: number;
}

export interface ReconciliationResult {
  changed: boolean;
  employeesChanged: boolean;
  documentsChanged: boolean;
  historyChanged: boolean;
  candidatesChanged: boolean;
  employees: Employee[];
  documents: EmployeeDocument[];
  employeeHistory: EmployeeCareerHistoryRecord[];
  recruitmentCandidates: RecruitmentCandidate[];
  updatedAleemEmployee: Employee | null;
  deletedEmployeeIds: string[];
}

export function reconcileAleemEmployeeNumbering(
  input: ReconciliationInput
): ReconciliationResult {
  const nowMs = input.nowMs ?? Date.now();
  const srcEmployees = Array.isArray(input.employees) ? input.employees : [];
  const srcDocuments = Array.isArray(input.documents) ? input.documents : [];
  const srcHistory = Array.isArray(input.employeeHistory) ? input.employeeHistory : [];
  const srcCandidates = Array.isArray(input.recruitmentCandidates) ? input.recruitmentCandidates : [];

  const placeholderIds = new Set<string>();
  const keptBeforeAleemMerge: Employee[] = [];

  for (const emp of srcEmployees) {
    if (!emp || !emp.id) continue;
    // Strict guard: never touch #3838 (SHIBU DEB) or any other unrelated employee
    if (String(emp.empNo || '').trim() === '3838') {
      keptBeforeAleemMerge.push(emp);
      continue;
    }
    if (isTrialNumberPlaceholder(emp.name, emp.empNo)) {
      placeholderIds.add(emp.id);
      continue;
    }
    keptBeforeAleemMerge.push(emp);
  }

  // Locate ALEEM MOHAMMED MOHAMMED ABBU BAI records (and any duplicate QID/Passport on 3868/3869)
  const aleemDirect = keptBeforeAleemMerge.filter(e => isAleemEmployeeName(e.name));
  const aleemQids = new Set(
    aleemDirect.map(e => String(e.qid || '').trim()).filter(Boolean)
  );
  const aleemPassports = new Set(
    aleemDirect.map(e => String(e.passportNo || '').trim().toUpperCase()).filter(Boolean)
  );

  const aleemCluster: Employee[] = [];
  const nonAleemEmployees: Employee[] = [];

  for (const emp of keptBeforeAleemMerge) {
    const no = String(emp.empNo || '').trim();
    const isNameMatch = isAleemEmployeeName(emp.name);
    const qid = String(emp.qid || '').trim();
    const passport = String(emp.passportNo || '').trim().toUpperCase();
    const isDocDupOn3868 =
      (no === '3867' || no === '3868' || no === '3869') &&
      ((qid && aleemQids.has(qid)) || (passport && aleemPassports.has(passport)));

    if (isNameMatch || isDocDupOn3868) {
      aleemCluster.push(emp);
    } else {
      nonAleemEmployees.push(emp);
    }
  }

  const deletedIdsSet = new Set<string>(placeholderIds);
  const remappedIds = new Map<string, string>();
  let updatedAleemEmployee: Employee | null = null;
  let nextEmployees = [...keptBeforeAleemMerge];
  let employeesChanged = placeholderIds.size > 0;

  if (aleemCluster.length > 0) {
    const existing3867 = aleemCluster.find(e => e.id === 'emp-3867') || aleemCluster.find(e => String(e.empNo || '').trim() === '3867');
    const idTakenByOther = nonAleemEmployees.some(e => e.id === 'emp-3867');
    const targetId = !idTakenByOther
      ? 'emp-3867'
      : (existing3867?.id || aleemCluster[0].id);

    const firstAleem = aleemCluster[0];
    const alreadySingleCanonical =
      aleemCluster.length === 1 &&
      firstAleem.id === targetId &&
      String(firstAleem.empNo || '').trim() === '3867' &&
      (() => {
        const u = String(firstAleem.username || '').trim().toLowerCase().replace(/^@/, '');
        return u !== '' && u !== '3868' && u !== '3869';
      })();

    if (!alreadySingleCanonical) {
      const winner = mergeAleemRecords(aleemCluster, targetId, nowMs);
      updatedAleemEmployee = winner;
      employeesChanged = true;

      aleemCluster.forEach(dup => {
        if (dup.id !== targetId) {
          deletedIdsSet.add(dup.id);
          remappedIds.set(dup.id, targetId);
        }
      });

      const firstClusterIdx = keptBeforeAleemMerge.findIndex(e => aleemCluster.some(a => a.id === e.id));
      nextEmployees = [];
      let insertedWinner = false;
      keptBeforeAleemMerge.forEach((emp, idx) => {
        if (aleemCluster.some(a => a.id === emp.id)) {
          if (idx === firstClusterIdx && !insertedWinner) {
            nextEmployees.push(winner);
            insertedWinner = true;
          }
          return;
        }
        nextEmployees.push(emp);
      });
      if (!insertedWinner) {
        nextEmployees.unshift(winner);
      }
    }
  }

  // Reconcile Document Vault entries (purge Trial/Trail 3/Trial 3 artifacts & remap orphaned ALEEM 3868/3869 docs)
  const canonicalAleemId =
    updatedAleemEmployee?.id ||
    nextEmployees.find(e => isAleemEmployeeName(e.name))?.id ||
    'emp-3867';

  let documentsChanged = false;
  const docMap = new Map<string, EmployeeDocument>();

  for (const docItem of srcDocuments) {
    if (!docItem || !docItem.id) continue;
    const isTrialDoc =
      isTrialNumberPlaceholder(docItem.employeeName, docItem.empNo) ||
      (docItem.employeeId && placeholderIds.has(docItem.employeeId)) ||
      (/^doc-sync-[a-z]+-emp-(3867|3868|3869)$/i.test(docItem.id) &&
        isTrialNumberPlaceholder(docItem.employeeName, docItem.id.slice(-4)));
    if (isTrialDoc) {
      documentsChanged = true;
      continue;
    }

    const isRemapped = Boolean(docItem.employeeId && remappedIds.has(docItem.employeeId));
    const isOrphanAleemDoc =
      isAleemEmployeeName(docItem.employeeName) &&
      (String(docItem.empNo || '').trim() === '3868' ||
        String(docItem.empNo || '').trim() === '3869' ||
        docItem.employeeId === 'emp-3868' ||
        docItem.employeeId === 'emp-3869');

    if (isRemapped || isOrphanAleemDoc) {
      documentsChanged = true;
      const newDocId = docItem.id.replace(/emp-(3868|3869)$/i, canonicalAleemId);
      const updatedDoc: EmployeeDocument = {
        ...docItem,
        id: newDocId,
        employeeId: canonicalAleemId,
        empNo: '3867',
      };
      if (!docMap.has(newDocId)) {
        docMap.set(newDocId, updatedDoc);
      }
      continue;
    }

    docMap.set(docItem.id, docItem);
  }
  const nextDocuments = Array.from(docMap.values());
  if (nextDocuments.length !== srcDocuments.length) documentsChanged = true;

  // Reconcile Employee Career History (purge Trial/Trail 3/Trial 3 & remap orphaned ALEEM 3868/3869 history)
  let historyChanged = false;
  const histMap = new Map<string, EmployeeCareerHistoryRecord>();
  for (const rec of srcHistory) {
    if (!rec || !rec.id) continue;
    const isTrialHist =
      isTrialNumberPlaceholder(rec.employeeName, rec.employeeNumber) ||
      (rec.employeeId && placeholderIds.has(rec.employeeId)) ||
      (/^hist-join-emp-(3867|3868|3869)$/i.test(rec.id) &&
        isTrialNumberPlaceholder(rec.employeeName, rec.id.slice(-4)));
    if (isTrialHist) {
      historyChanged = true;
      continue;
    }

    const isRemapped = Boolean(rec.employeeId && remappedIds.has(rec.employeeId));
    const isOrphanAleemHist =
      isAleemEmployeeName(rec.employeeName) &&
      (String(rec.employeeNumber || '').trim() === '3868' ||
        String(rec.employeeNumber || '').trim() === '3869' ||
        rec.employeeId === 'emp-3868' ||
        rec.employeeId === 'emp-3869');

    if (isRemapped || isOrphanAleemHist) {
      historyChanged = true;
      const newHistId = rec.id.replace(/emp-(3868|3869)$/i, canonicalAleemId);
      const updatedRec: EmployeeCareerHistoryRecord = {
        ...rec,
        id: newHistId,
        employeeId: canonicalAleemId,
        employeeNumber: '3867',
      };
      if (!histMap.has(newHistId)) {
        histMap.set(newHistId, updatedRec);
      }
      continue;
    }

    histMap.set(rec.id, rec);
  }
  const nextHistory = Array.from(histMap.values());
  if (nextHistory.length !== srcHistory.length) historyChanged = true;

  // Reconcile Recruitment Candidates (ensure convertedEmployeeNo does not stay on 3868 for ALEEM/Trial)
  let candidatesChanged = false;
  const nextCandidates = srcCandidates.map(c => {
    if (!c) return c;
    const convNo = String(c.convertedEmployeeNo || '').trim();
    if (isTrialNumberPlaceholder(c.candidateName, convNo) || (c.convertedEmployeeId && placeholderIds.has(c.convertedEmployeeId))) {
      candidatesChanged = true;
      return {
        ...c,
        convertedToEmployee: false,
        convertedEmployeeId: undefined,
        convertedEmployeeNo: undefined,
      };
    }
    if (
      (c.convertedEmployeeId && remappedIds.has(c.convertedEmployeeId)) ||
      (isAleemEmployeeName(c.candidateName) && (convNo === '3868' || convNo === '3869'))
    ) {
      candidatesChanged = true;
      return {
        ...c,
        convertedEmployeeId: canonicalAleemId,
        convertedEmployeeNo: '3867',
      };
    }
    return c;
  });

  const changed =
    employeesChanged || documentsChanged || historyChanged || candidatesChanged;

  return {
    changed,
    employeesChanged,
    documentsChanged,
    historyChanged,
    candidatesChanged,
    employees: employeesChanged ? nextEmployees : srcEmployees,
    documents: documentsChanged ? nextDocuments : srcDocuments,
    employeeHistory: historyChanged ? nextHistory : srcHistory,
    recruitmentCandidates: candidatesChanged ? nextCandidates : srcCandidates,
    updatedAleemEmployee,
    deletedEmployeeIds: Array.from(deletedIdsSet),
  };
}
