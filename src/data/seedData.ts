import {
  Employee,
  CompanyProfile,
  CompanyDepartment,
  CompanyDesignation,
  CompanyBranch,
  PublicHoliday,
  EmployeeDocument,
  LeaveRequest,
  LoanRecord,
  CompanyProject,
  CompanyWorkLocation,
  PurchaseRequest,
  PurchaseOrder,
  CompanyAsset,
  InventoryItem,
  ItemIssuanceRecord,
  Vendor,
  AttendanceRecord,
  BiometricSettings,
  JobPosting,
  JobApplicant,
  IndeedIntegrationSettings,
  VisaRenewalRequisition
} from '../types';

export const initialLoans: LoanRecord[] = [];

export const initialCompany: CompanyProfile = {
  name: 'Anupom Trading & Contracting Company',
  nameArabic: '',
  crNumber: '',
  taxNumber: '',
  address: '',
  city: 'Doha',
  country: 'Qatar',
  phone: '',
  email: '',
  website: '',
  pobox: '',
  costCenters: [],
  tenantId: 'anupom_trading',
  tierName: 'Enterprise Unlimited Tier',
  max_employee_limit: -1,
  is_unlimited: true
};

export const initialDepartments: CompanyDepartment[] = [];

export const initialDesignations: CompanyDesignation[] = [];

export const initialBranches: CompanyBranch[] = [];

export const initialHolidays: PublicHoliday[] = [
  { id: 'hol-1', title: 'Qatar National Sports Day', titleArabic: 'اليوم الرياضي للدولة', startDate: '2026-02-10', endDate: '2026-02-10', daysCount: 1, isMandatory: true, notes: 'Second Tuesday of February every year' },
  { id: 'hol-2', title: 'Eid Al-Fitr Holiday', titleArabic: 'عطلة عيد الفطر المبارك', startDate: '2026-03-20', endDate: '2026-03-22', daysCount: 3, isMandatory: true, notes: '3 Working days paid leave as per Qatar Labour Law' },
  { id: 'hol-3', title: 'Eid Al-Adha Holiday', titleArabic: 'عطلة عيد الأضحى المبارك', startDate: '2026-05-27', endDate: '2026-05-29', daysCount: 3, isMandatory: true, notes: '3 Working days paid leave as per Qatar Labour Law' },
  { id: 'hol-4', title: 'Qatar National Day', titleArabic: 'اليوم الوطني لقطر', startDate: '2026-12-18', endDate: '2026-12-18', daysCount: 1, isMandatory: true, notes: 'December 18 annual national holiday' }
];

export const initialEmployees: Employee[] = [];

export const initialDocuments: EmployeeDocument[] = [];

export const initialLeaveRequests: LeaveRequest[] = [];

export const initialProjects: CompanyProject[] = [];

export const initialWorkLocations: CompanyWorkLocation[] = [];

export const initialVendors: Vendor[] = [];

export const initialPurchaseRequests: PurchaseRequest[] = [];

export const initialPurchaseOrders: PurchaseOrder[] = [];

export const initialAssets: CompanyAsset[] = [];

export const initialInventoryItems: InventoryItem[] = [];

export const initialIssuances: ItemIssuanceRecord[] = [];

export const initialBiometricSettings: BiometricSettings = {
  enabled: false,
  deviceBrand: 'ZKTeco ADMS',
  deviceIp: '',
  devicePort: '4370',
  deviceName: '',
  location: '',
  syncFrequency: 'Hourly',
  lastSyncedAt: '',
  autoApprovePunches: false,
  status: 'Disconnected'
};

export const initialAttendanceRecords: AttendanceRecord[] = [];

export const initialIndeedSettings: IndeedIntegrationSettings = {
  enabled: false,
  employerId: '',
  employerEmail: '',
  companyWebsiteUrl: '',
  companyCareersUrl: '',
  indeedEmployerPortalUrl: 'https://employers.indeed.com',
  indeedPublicFeedUrl: '',
  indeedApiStatus: 'Paused',
  lastSyncedAt: '',
  autoPublishToIndeed: false,
  autoPublishToCompanyWebsite: false,
  indeedWebhookEnabled: false,
  indeedSponsoredBudgetDailyQAR: 0,
  country: 'Qatar'
};

export const initialJobPostings: JobPosting[] = [];

export const initialJobApplicants: JobApplicant[] = [];

export { initialProjectRevenues } from './projectRevenueSeedData';

export const initialVisaRequisitions: VisaRenewalRequisition[] = [];
