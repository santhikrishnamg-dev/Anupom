import { EmployeeLoginLocationRecord, Office365EmailConfig, LoginLocationSettings } from '../types';

export const DEFAULT_OFFICE365_CONFIG: Office365EmailConfig = {
  enabled: false,
  provider: 'SMTP',
  senderEmail: '',
  senderName: 'Anupom Trading & Contracting Company',
  username: '',
  passwordOrApiKey: '',
  host: '',
  port: 587,
  encryption: 'STARTTLS',
  autoSendMonthlyPayslips: false,
  notifyOnLeaveApproval: false,
  notifyOnContractExpiry: false,
  replyToEmail: '',
  lastTestedAt: undefined,
  lastTestStatus: undefined,
  lastTestMessage: undefined
};

export const DEFAULT_LOGIN_LOCATION_SETTINGS: LoginLocationSettings = {
  autoRecordLocationOnLogin: true,
  requireLocationForAttendance: false,
  allowedSitesOnly: false,
  notifyAdminOnRemoteLogin: false
};

export const INITIAL_LOGIN_LOCATION_RECORDS: EmployeeLoginLocationRecord[] = [];
