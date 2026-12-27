import {
  Employee,
  EmployeeFileChangeAction,
  EmployeeFileChangeDiff,
} from '../types';

export interface FormattedAuditDateTime {
  iso: string;
  recordedDate: string;
  recordedTime: string;
  displayDateTime: string;
}

export function formatAuditDateTime(dateInput?: string | Date): FormattedAuditDateTime {
  const d = dateInput ? new Date(dateInput) : new Date();
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const iso = validDate.toISOString();
  const year = validDate.getFullYear();
  const month = String(validDate.getMonth() + 1).padStart(2, '0');
  const day = String(validDate.getDate()).padStart(2, '0');
  const hours24 = validDate.getHours();
  const minutes = String(validDate.getMinutes()).padStart(2, '0');
  const seconds = String(validDate.getSeconds()).padStart(2, '0');
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = String(hours24 % 12 || 12).padStart(2, '0');

  const recordedDate = `${year}-${month}-${day}`;
  const recordedTime = `${hours12}:${minutes}:${seconds} ${ampm}`;
  const displayDateTime = `${recordedDate} at ${recordedTime}`;

  return { iso, recordedDate, recordedTime, displayDateTime };
}

export function getManagerDisplayName(
  managerId: string | undefined,
  allEmployees: Employee[]
): string {
  if (!managerId) return 'Unassigned';
  const mgr = allEmployees.find(e => e.id === managerId || e.empNo === managerId);
  if (!mgr) return `ID: ${managerId}`;
  return `${mgr.name} (#${mgr.empNo})${mgr.designation ? ` — ${mgr.designation}` : ''}`;
}

export function wouldCreateOrgCycle(
  employees: Employee[],
  employeeId: string,
  candidateManagerId?: string
): boolean {
  if (!candidateManagerId) return false;
  if (candidateManagerId === employeeId) return true;

  const visited = new Set<string>([employeeId]);
  let currentId: string | undefined = candidateManagerId;
  let steps = 0;

  while (currentId && steps < employees.length + 5) {
    if (visited.has(currentId)) return true;
    visited.add(currentId);
    const mgr = employees.find(e => e.id === currentId);
    currentId = mgr?.reportingManagerId;
    steps++;
  }
  return false;
}

export function getReportingChain(employees: Employee[], employee: Employee): Employee[] {
  const chain: Employee[] = [];
  const visited = new Set<string>([employee.id]);
  let currentMgrId = employee.reportingManagerId;
  let guard = 0;

  while (currentMgrId && guard < employees.length + 2) {
    if (visited.has(currentMgrId)) break;
    const mgr = employees.find(e => e.id === currentMgrId);
    if (!mgr) break;
    visited.add(mgr.id);
    chain.unshift(mgr);
    currentMgrId = mgr.reportingManagerId;
    guard++;
  }
  return chain;
}

export function getOrgSubtreeCounts(
  employees: Employee[],
  managerId: string
): { directReports: Employee[]; totalSubordinates: number } {
  const directReports = employees.filter(e => e.reportingManagerId === managerId);
  const visited = new Set<string>([managerId]);
  const queue = [...directReports];
  let total = 0;

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr.id)) continue;
    visited.add(curr.id);
    total++;
    const children = employees.filter(e => e.reportingManagerId === curr.id);
    children.forEach(c => {
      if (!visited.has(c.id)) queue.push(c);
    });
  }

  return { directReports, totalSubordinates: total };
}

function normalizeVal(val: unknown): string {
  if (val === undefined || val === null) return '';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '';
  return String(val).trim();
}

export function computeEmployeeFieldDiffs(
  prevEmp: Employee,
  nextEmp: Employee,
  allEmployees: Employee[]
): EmployeeFileChangeDiff[] {
  const diffs: EmployeeFileChangeDiff[] = [];

  const pushDiff = (
    field: string,
    label: string,
    category: string,
    oldRaw: unknown,
    newRaw: unknown,
    isSensitive = false
  ) => {
    const oldVal = normalizeVal(oldRaw);
    const newVal = normalizeVal(newRaw);
    if (oldVal === newVal) return;
    diffs.push({
      field,
      label,
      category,
      oldValue: oldVal || '—',
      newValue: newVal || '—',
      isSensitive
    });
  };

  // Core & Personal
  pushDiff('empNo', 'Employee No', 'Core Profile', prevEmp.empNo, nextEmp.empNo);
  pushDiff('name', 'Full Name', 'Core Profile', prevEmp.name, nextEmp.name);
  pushDiff('dob', 'Date of Birth', 'Core Profile', prevEmp.dob, nextEmp.dob);
  pushDiff('nationality', 'Nationality', 'Core Profile', prevEmp.nationality, nextEmp.nationality);
  pushDiff('gender', 'Gender', 'Core Profile', prevEmp.gender, nextEmp.gender);
  pushDiff('email', 'Email Address', 'Core Profile', prevEmp.email, nextEmp.email);
  pushDiff('phone', 'Phone Number', 'Core Profile', prevEmp.phone, nextEmp.phone);
  pushDiff('sponsor', 'Visa Sponsor', 'Core Profile', prevEmp.sponsor, nextEmp.sponsor);
  pushDiff('maritalStatus', 'Marital Status', 'Core Profile', prevEmp.maritalStatus, nextEmp.maritalStatus);
  pushDiff('dependents', 'Dependents', 'Core Profile', prevEmp.dependents, nextEmp.dependents);

  if (normalizeVal(prevEmp.photoUrl) !== normalizeVal(nextEmp.photoUrl)) {
    diffs.push({
      field: 'photoUrl',
      label: 'Profile Portrait Photo',
      category: 'Core Profile',
      oldValue: prevEmp.photoUrl ? 'Photo Attached' : 'No Photo',
      newValue: nextEmp.photoUrl ? 'Updated Photo Attached' : 'Photo Removed'
    });
  }

  // Legal & Compliance
  pushDiff('qid', 'QID Number', 'Legal & IDs', prevEmp.qid, nextEmp.qid);
  pushDiff('qidExpiry', 'QID Expiry Date', 'Legal & IDs', prevEmp.qidExpiry, nextEmp.qidExpiry);
  pushDiff('visaType', 'Visa Type', 'Legal & IDs', prevEmp.visaType, nextEmp.visaType);
  pushDiff('visaExpiry', 'Visa Expiry Date', 'Legal & IDs', prevEmp.visaExpiry, nextEmp.visaExpiry);
  pushDiff('passportNo', 'Passport Number', 'Legal & IDs', prevEmp.passportNo, nextEmp.passportNo);
  pushDiff('passportExpiry', 'Passport Expiry Date', 'Legal & IDs', prevEmp.passportExpiry, nextEmp.passportExpiry);
  pushDiff('gatePassNo', 'Gate Pass Number', 'Legal & IDs', prevEmp.gatePassNo, nextEmp.gatePassNo);
  pushDiff('gatePassExpiry', 'Gate Pass Expiry Date', 'Legal & IDs', prevEmp.gatePassExpiry, nextEmp.gatePassExpiry);
  pushDiff('workPermitExpiry', 'Work Permit Expiry Date', 'Legal & IDs', prevEmp.workPermitExpiry, nextEmp.workPermitExpiry);

  // Employment & Org Chart
  pushDiff('category', 'Employee Category', 'Employment', prevEmp.category, nextEmp.category);
  pushDiff('designation', 'Designation', 'Employment', prevEmp.designation, nextEmp.designation);
  pushDiff('department', 'Department', 'Employment', prevEmp.department, nextEmp.department);
  pushDiff('project', 'Project Assignment', 'Employment', prevEmp.project, nextEmp.project);
  pushDiff('workLocation', 'Work Location', 'Employment', prevEmp.workLocation, nextEmp.workLocation);
  pushDiff('contractType', 'Contract Type', 'Employment', prevEmp.contractType, nextEmp.contractType);
  pushDiff('doj', 'Date of Joining (DOJ)', 'Employment', prevEmp.doj, nextEmp.doj);
  pushDiff('probationEndDate', 'Probation End Date', 'Employment', prevEmp.probationEndDate, nextEmp.probationEndDate);
  pushDiff('status', 'Employment Status', 'Employment', prevEmp.status, nextEmp.status);
  pushDiff('lastWorkingDay', 'Last Working Day', 'Employment', prevEmp.lastWorkingDay, nextEmp.lastWorkingDay);
  pushDiff('terminationReason', 'Separation Reason', 'Employment', prevEmp.terminationReason, nextEmp.terminationReason);
  pushDiff('manualLeaveTaken', 'Manual Leave Taken Adjustment', 'Employment', prevEmp.manualLeaveTaken, nextEmp.manualLeaveTaken);

  if (normalizeVal(prevEmp.reportingManagerId) !== normalizeVal(nextEmp.reportingManagerId)) {
    diffs.push({
      field: 'reportingManagerId',
      label: 'Reporting / Line Manager (Org Chart)',
      category: 'Organization Chart',
      oldValue: getManagerDisplayName(prevEmp.reportingManagerId, allEmployees),
      newValue: getManagerDisplayName(nextEmp.reportingManagerId, allEmployees)
    });
  }

  // Compensation & Bank (sensitive)
  pushDiff('basicSalary', 'Basic Salary (QAR)', 'Compensation & WPS', prevEmp.basicSalary, nextEmp.basicSalary, true);
  pushDiff('housingAllowance', 'Housing Allowance (QAR)', 'Compensation & WPS', prevEmp.housingAllowance, nextEmp.housingAllowance, true);
  pushDiff('foodAllowance', 'Food Allowance (QAR)', 'Compensation & WPS', prevEmp.foodAllowance, nextEmp.foodAllowance, true);
  pushDiff('transportAllowance', 'Transport Allowance (QAR)', 'Compensation & WPS', prevEmp.transportAllowance, nextEmp.transportAllowance, true);
  pushDiff('otAllowance', 'Overtime Allowance (QAR)', 'Compensation & WPS', prevEmp.otAllowance, nextEmp.otAllowance, true);
  pushDiff('otherAllowance', 'Other Allowance (QAR)', 'Compensation & WPS', prevEmp.otherAllowance, nextEmp.otherAllowance, true);
  pushDiff('grossSalary', 'Gross Monthly Salary (QAR)', 'Compensation & WPS', prevEmp.grossSalary, nextEmp.grossSalary, true);
  pushDiff('bankName', 'Bank Name', 'Compensation & WPS', prevEmp.bankName, nextEmp.bankName, true);
  pushDiff('iban', 'WPS IBAN Number', 'Compensation & WPS', prevEmp.iban, nextEmp.iban, true);

  // Role & Access
  pushDiff('role', 'System User Role', 'Role & Access', prevEmp.role, nextEmp.role);
  pushDiff('username', 'Login Username', 'Role & Access', prevEmp.username, nextEmp.username);
  if (prevEmp.loginEnabled !== nextEmp.loginEnabled) {
    diffs.push({
      field: 'loginEnabled',
      label: 'Login Access Status',
      category: 'Role & Access',
      oldValue: prevEmp.loginEnabled !== false ? 'Active' : 'Locked',
      newValue: nextEmp.loginEnabled !== false ? 'Active' : 'Locked'
    });
  }
  if (normalizeVal(prevEmp.loginPassword) !== normalizeVal(nextEmp.loginPassword)) {
    diffs.push({
      field: 'loginPassword',
      label: 'Login Password / PIN',
      category: 'Role & Access',
      oldValue: '••••••••',
      newValue: 'Password Updated'
    });
  }

  // Family Details
  const pf = prevEmp.familyDetails || {};
  const nf = nextEmp.familyDetails || {};
  pushDiff('familyDetails.spouseName', 'Spouse Name', 'Family Details', pf.spouseName, nf.spouseName);
  pushDiff('familyDetails.spousePhone', 'Spouse Phone', 'Family Details', pf.spousePhone, nf.spousePhone);
  pushDiff('familyDetails.childrenCount', 'Children Count', 'Family Details', pf.childrenCount, nf.childrenCount);
  pushDiff('familyDetails.childrenDetails', 'Children Details', 'Family Details', pf.childrenDetails, nf.childrenDetails);
  pushDiff('familyDetails.fatherName', "Father's Name", 'Family Details', pf.fatherName, nf.fatherName);
  pushDiff('familyDetails.motherName', "Mother's Name", 'Family Details', pf.motherName, nf.motherName);
  pushDiff('familyDetails.emergencyContactName', 'Family Emergency Contact', 'Family Details', pf.emergencyContactName, nf.emergencyContactName);
  pushDiff('familyDetails.emergencyContactRelation', 'Emergency Relation', 'Family Details', pf.emergencyContactRelation, nf.emergencyContactRelation);
  pushDiff('familyDetails.emergencyContactPhone', 'Emergency Phone', 'Family Details', pf.emergencyContactPhone, nf.emergencyContactPhone);
  pushDiff('familyDetails.familyNotes', 'Family Notes', 'Family Details', pf.familyNotes, nf.familyNotes);

  // Home Country Contact
  const ph = prevEmp.homeCountryContact || {};
  const nh = nextEmp.homeCountryContact || {};
  pushDiff('homeCountryContact.country', 'Home Country', 'Home Country Contact', ph.country, nh.country);
  pushDiff('homeCountryContact.stateProvince', 'Home State / Province', 'Home Country Contact', ph.stateProvince, nh.stateProvince);
  pushDiff('homeCountryContact.cityVillage', 'Home City / Village', 'Home Country Contact', ph.cityVillage, nh.cityVillage);
  pushDiff('homeCountryContact.postalCode', 'Postal / PIN Code', 'Home Country Contact', ph.postalCode, nh.postalCode);
  pushDiff('homeCountryContact.permanentAddress', 'Permanent Address', 'Home Country Contact', ph.permanentAddress, nh.permanentAddress);
  pushDiff('homeCountryContact.homeMobileWhatsApp', 'Home Mobile / WhatsApp', 'Home Country Contact', ph.homeMobileWhatsApp, nh.homeMobileWhatsApp);
  pushDiff('homeCountryContact.homePhone', 'Home Landline Phone', 'Home Country Contact', ph.homePhone, nh.homePhone);
  pushDiff('homeCountryContact.primaryContactPerson', 'Home Contact Person', 'Home Country Contact', ph.primaryContactPerson, nh.primaryContactPerson);
  pushDiff('homeCountryContact.relationToEmployee', 'Home Contact Relation', 'Home Country Contact', ph.relationToEmployee, nh.relationToEmployee);
  pushDiff('homeCountryContact.nearestAirportOrStation', 'Nearest Airport / Station', 'Home Country Contact', ph.nearestAirportOrStation, nh.nearestAirportOrStation);
  pushDiff('homeCountryContact.homeCountryIdOrAadhaar', 'Home National ID / Aadhaar', 'Home Country Contact', ph.homeCountryIdOrAadhaar, nh.homeCountryIdOrAadhaar);

  return diffs;
}

export function classifyEmployeeUpdateAction(diffs: EmployeeFileChangeDiff[]): EmployeeFileChangeAction {
  if (diffs.length === 0) return 'Updated';
  if (diffs.every(d => d.field === 'reportingManagerId')) return 'Org Chart Updated';
  if (diffs.every(d => d.category === 'Role & Access')) return 'Role / Access Updated';
  if (diffs.every(d => d.field === 'status' || d.field === 'lastWorkingDay' || d.field === 'terminationReason')) {
    return 'Status Changed';
  }
  return 'Updated';
}

export function buildInitialCreationSnapshotDiffs(
  emp: Employee,
  allEmployees: Employee[]
): EmployeeFileChangeDiff[] {
  const diffs: EmployeeFileChangeDiff[] = [
    { field: 'empNo', label: 'Employee No', category: 'Core Profile', oldValue: '—', newValue: emp.empNo || '—' },
    { field: 'name', label: 'Full Name', category: 'Core Profile', oldValue: '—', newValue: emp.name || '—' },
    { field: 'category', label: 'Category', category: 'Employment', oldValue: '—', newValue: emp.category || '—' },
    { field: 'designation', label: 'Designation', category: 'Employment', oldValue: '—', newValue: emp.designation || '—' },
    { field: 'department', label: 'Department', category: 'Employment', oldValue: '—', newValue: emp.department || '—' },
    { field: 'project', label: 'Project', category: 'Employment', oldValue: '—', newValue: emp.project || '—' },
    { field: 'doj', label: 'Date of Joining', category: 'Employment', oldValue: '—', newValue: emp.doj || '—' },
    { field: 'status', label: 'Initial Status', category: 'Employment', oldValue: '—', newValue: emp.status || 'Active' },
    {
      field: 'reportingManagerId',
      label: 'Reporting / Line Manager',
      category: 'Organization Chart',
      oldValue: '—',
      newValue: getManagerDisplayName(emp.reportingManagerId, allEmployees)
    },
    { field: 'qid', label: 'QID Number', category: 'Legal & IDs', oldValue: '—', newValue: emp.qid || '—' },
    { field: 'role', label: 'System Role', category: 'Role & Access', oldValue: '—', newValue: emp.role || 'Employee' },
    { field: 'basicSalary', label: 'Basic Salary (QAR)', category: 'Compensation & WPS', oldValue: '—', newValue: String(emp.basicSalary ?? 0), isSensitive: true },
    { field: 'grossSalary', label: 'Gross Salary (QAR)', category: 'Compensation & WPS', oldValue: '—', newValue: String(emp.grossSalary ?? 0), isSensitive: true }
  ];
  return diffs;
}
