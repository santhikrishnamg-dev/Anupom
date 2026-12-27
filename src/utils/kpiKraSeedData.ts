import { 
  KpiKraTemplate, 
  PerformanceAppraisal, 
  PerformanceGrade, 
  KPIItem, 
  KRAGroup, 
  StrategicPillar, 
  StretchLevel 
} from '../types';

export const INITIAL_KPI_KRA_TEMPLATES: KpiKraTemplate[] = [
  // 1. FINANCE & PAYROLL
  {
    id: 'TPL-FIN-01',
    title: 'Financial Governance, Cost Control & Balance Sheet Management',
    department: 'Finance & Payroll',
    targetDesignation: 'Finance & Payroll Officer / Finance Manager',
    description: 'Financial reporting, project cost control, budget variance, statutory audit compliance, and cash flow governance.',
    strategicPillar: 'Financial Sustainability & Profitability',
    kras: [
      {
        title: 'Financial Closing & Management Reporting Timeliness',
        description: 'Monthly ledger close, trial balance reconciliation, and project cost variance statements.',
        weightagePercent: 30,
        strategicPillar: 'Financial Sustainability & Profitability',
        kpis: [
          {
            title: 'Monthly Ledger Close within 5 Business Days',
            description: 'Complete trial balance, bank reconciliations, and expense accruals by 5th of next month.',
            targetValue: 5,
            unit: 'Days',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Project Budget Variance Tracking & Cost Control',
            description: 'Maintain cost deviation under 2.5% against approved project BOQs.',
            targetValue: 97.5,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Cash Flow & Working Capital Governance',
        description: 'Client billing certification, receivables collection, and supplier payment cycles.',
        weightagePercent: 30,
        strategicPillar: 'Financial Sustainability & Profitability',
        kpis: [
          {
            title: 'Interim Payment Certificate (IPC) Certification Follow-up',
            description: 'Achieve timely consultant certification and collection within credit terms.',
            targetValue: 92,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Vendor Ledger & Accounts Payable Reconciliation',
            description: 'Reconcile subcontractor statements with approved POs and Store Delivery Notes.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Statutory Audit & Qatar Tax Compliance',
        description: 'Clean external audit opinion, General Tax Authority (GTA) filings, and CR renewal accuracy.',
        weightagePercent: 20,
        strategicPillar: 'Corporate Governance & Risk Compliance',
        kpis: [
          {
            title: 'Clean Unqualified External Audit Opinion',
            description: 'Zero material audit adjustments or deficiencies identified during annual audit.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 60,
            measurementFrequency: 'Annual',
          },
          {
            title: 'General Tax Authority (GTA) Filing Timeliness',
            description: 'Submit corporate income tax and withholding declarations ahead of statutory deadlines.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 40,
            measurementFrequency: 'Annual',
          }
        ]
      },
      {
        title: 'Internal Financial Controls & Process Digitization',
        description: 'Automated invoice approval workflows, petty cash governance, and digital audit logs.',
        weightagePercent: 20,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            title: 'Digital Voucher Adoption & Paperless Documentation',
            description: 'Transition 95% of payment vouchers and petty cash reconciliations to digital ERP workflows.',
            targetValue: 95,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Quarterly',
          },
          {
            title: 'Petty Cash Auditing & Expense Regularization SLA',
            description: 'Audit and replenish all site petty cash funds within 48 hours of submission.',
            targetValue: 98,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      }
    ]
  },
  {
    id: 'TPL-FIN-02',
    title: 'Payroll Operations, WPS SIF & Bank Reconciliation',
    department: 'Finance & Payroll',
    targetDesignation: 'Payroll Officer / Accounts Assistant',
    description: 'Qatar Wage Protection System (WPS) processing, monthly salary calculation, bank file generation, and overtime auditing.',
    strategicPillar: 'Corporate Governance & Risk Compliance',
    kras: [
      {
        title: 'WPS SIF File Generation & On-Time Bank Advice',
        description: 'Accurate monthly payroll generation uploaded to Qatar Central Bank WPS portal before statutory deadline.',
        weightagePercent: 40,
        strategicPillar: 'Corporate Governance & Risk Compliance',
        kpis: [
          {
            title: 'On-time WPS SIF File Submission by 28th of Every Month',
            description: 'Process 100% error-free salary files to bank before statutory Ministry of Labour cutoff.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Salary Calculation Accuracy & Discrepancy Rate (<0.1%)',
            description: 'Ensure allowances, deductions, and overtime calculations match attendance data with zero errors.',
            targetValue: 99.9,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'End of Service & Leave Settlement Processing',
        description: 'Article 54 EOSB gratuity calculation, leave salary settlements, and employee exit final clearances.',
        weightagePercent: 30,
        strategicPillar: 'Corporate Governance & Risk Compliance',
        kpis: [
          {
            title: 'Qatar Labour Law Article 54 EOSB Accuracy',
            description: '100% compliant statutory gratuity calculations based on years of continuous service.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Exit Settlement Clearance Turnaround (<3 Business Days)',
            description: 'Issue final settlement payment and clearance certificates within 3 business days of exit approval.',
            targetValue: 95,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Overtime Auditing & Biometric Data Verification',
        description: 'Verification of biometric site punches against overtime claims and project allocation codes.',
        weightagePercent: 30,
        strategicPillar: 'Financial Sustainability & Profitability',
        kpis: [
          {
            title: 'Biometric Attendance Reconciliation Completion by 24th',
            description: 'Reconcile 100% of site punch logs with foreman sign-offs before payroll calculation.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Overtime Budget Cap Variance (< 5% Variance)',
            description: 'Monitor and enforce project overtime hours within client approved limits.',
            targetValue: 95,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      }
    ]
  },

  // 2. ENTERPRISE & TECHNICAL SITE OPERATIONS (ENGINEERING & SUPERVISION)
  {
    id: 'TPL-OPS-01',
    title: 'Site & Civil Engineering Project Execution',
    department: 'Enterprise Operations',
    targetDesignation: 'SITE ENGINEER / PROJECT ENGINEER',
    description: 'Comprehensive KRA/KPI framework for site operations, civil execution, safety standards, and project milestone adherence in Qatar construction projects.',
    strategicPillar: 'Operational Excellence & Site Safety',
    kras: [
      {
        title: 'HSE & Qatar Construction Safety Standards',
        description: 'Zero lost-time injuries, full PPE adherence, and daily environmental safety protocols on active workfronts.',
        weightagePercent: 25,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            title: 'Lost Time Injury Frequency Rate (LTIFR)',
            description: 'Maintain zero reportable safety incidents and zero lost-time accidents on site.',
            targetValue: 0,
            unit: 'Count',
            weightagePercent: 40,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Daily Toolbox Safety Briefings & Weekly Walkthroughs',
            description: 'Conduct mandatory 100% daily morning safety briefings and weekly formal site walk-through audits.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 30,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Mandatory PPE Compliance on Workfronts',
            description: 'Enforce full compliance for hardhats, safety boots, high-vis vests, and eye protection across all workers.',
            targetValue: 98,
            unit: '%',
            weightagePercent: 30,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Project Schedule & Milestone Delivery',
        description: 'Progress execution, lookahead milestone tracking, and subcontractor coordination against baseline schedule.',
        weightagePercent: 35,
        strategicPillar: 'Customer Satisfaction & Client Trust',
        kpis: [
          {
            title: 'Planned vs Actual Site Erection & Pouring Milestones',
            description: 'Execute scheduled concrete pours and structural installations within approved lookahead schedule.',
            targetValue: 95,
            unit: '%',
            weightagePercent: 40,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Daily Progress Report (DPR) Submission Timeliness (< 18:00)',
            description: 'Ensure daily manpower and progress reports are submitted by 18:00 every evening.',
            targetValue: 98,
            unit: '%',
            weightagePercent: 30,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Lookahead Program Accuracy & Variance Mitigation',
            description: 'Maintain minimum 2-week lookahead schedule variance under 3%.',
            targetValue: 92,
            unit: '%',
            weightagePercent: 30,
            measurementFrequency: 'Quarterly',
          }
        ]
      },
      {
        title: 'QA/QC Compliance & Inspection Approvals',
        description: 'Quality assurance, RFI submissions, test approvals, and snag list clearances with client consultant.',
        weightagePercent: 20,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            title: 'Consultant RFI (Inspection Request) First-time Approval Rate',
            description: 'Achieve first-pass inspection approval rating on structural and MEP installations.',
            targetValue: 90,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Quality Non-Conformance (NCR) Resolution Turnaround (<48h)',
            description: 'Close out any consultant non-conformance notices within maximum 48 hours.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Material & Equipment Waste Minimization',
        description: 'Effective material utilization, rebar scrap reduction, and site machinery uptime.',
        weightagePercent: 20,
        strategicPillar: 'Financial Sustainability & Profitability',
        kpis: [
          {
            title: 'Rebar & Concrete Material Waste Control (<2.5%)',
            description: 'Keep scrap and wastage rate below 2.5% allowance on bill of quantities.',
            targetValue: 97.5,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Heavy Plant & Tool Equipment Operational Uptime',
            description: 'Ensure site cranes, sprayers, and generators maintain at least 95% operational uptime.',
            targetValue: 95,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      }
    ]
  },
  {
    id: 'TPL-OPS-02',
    title: 'Site Supervision, Fireproofing & Trade Foreman',
    department: 'Enterprise Operations',
    targetDesignation: 'FIREPROOFING FOREMAN / SITE FOREMAN',
    description: 'Manpower task allocation, dry film thickness (DFT) application standards, fireproofing quality, and daily gang productivity.',
    strategicPillar: 'Operational Excellence & Site Safety',
    kras: [
      {
        title: 'Daily Gang Productivity & Task Execution',
        description: 'Direct supervision of masons, sprayers, helpers, and welders to hit daily area targets.',
        weightagePercent: 35,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            title: 'Daily Fireproofing Surface Area Target Achievement (m²/day)',
            description: 'Achieve daily crew output targets for structural steel cementitious/intumescent fireproofing.',
            targetValue: 95,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Manpower Attendance & Gang Punctuality',
            description: 'Ensure 100% gang presence on workfront at shift start (06:00 site muster).',
            targetValue: 98,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Application Quality & DFT Specification Compliance',
        description: 'Maintain specified Dry Film Thickness (DFT) and mesh reinforcement per project specifications.',
        weightagePercent: 35,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            title: 'Dry Film Thickness (DFT) Measurement First-Time Pass Rate',
            description: 'Ensure 100% of tested steel beams meet micron thickness without overspray or rework.',
            targetValue: 95,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Pin Welding & Mesh Reinforcement Quality Clearance',
            description: 'Zero weld failures and correct pin pitch spacing prior to fireproofing coat.',
            targetValue: 98,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Safety Enforcement & Clean Workfront (Housekeeping)',
        description: 'Scaffolding tag compliance, harness tie-off, and end-of-shift site housekeeping.',
        weightagePercent: 30,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            title: 'Working at Heights & Scaffolding Tag Adherence',
            description: 'Zero working on yellow/red tagged scaffolds and 100% 100% tie-off compliance.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Daily End-of-Shift Housekeeping & Tool Cleaning',
            description: 'Ensure all spray lines flushed, tools locked, and waste bagged before site egress.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      }
    ]
  },
  {
    id: 'TPL-OPS-03',
    title: 'Trade Execution: Masonry, Steel Fixing & Fireproofing',
    department: 'Technical Field Services',
    targetDesignation: 'MASON / STEEL FIXER / SPRAYER / TECHNICIAN',
    description: 'Individual craft standards, rebar tying accuracy, fireproofing spray consistency, tool maintenance, and workplace safety.',
    strategicPillar: 'Operational Excellence & Site Safety',
    kras: [
      {
        title: 'Craft Workmanship & Daily Output Delivery',
        description: 'Meeting daily craftsmanship productivity targets without rework or defect snags.',
        weightagePercent: 40,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            title: 'Daily Output Norm Achievement Rate',
            description: 'Consistently hit agreed daily individual trade targets (m², tonnage, or linear meters).',
            targetValue: 92,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Work Quality & Zero Snag/Rework Rate',
            description: 'Deliver clean jointing, plumb lines, and correct cover blocks with zero reject snags.',
            targetValue: 95,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Safety, PPE & Site Policy Compliance',
        description: 'Adherence to personal protective equipment, mandatory gloves/goggles, and site safety instructions.',
        weightagePercent: 30,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            title: 'Mandatory PPE Compliance & Safety Briefing Attendance',
            description: '100% attendance in morning toolbox talks and continuous wearing of required PPE.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Heat Stress Management & Water Break Adherence (Summer Months)',
            description: 'Follow Qatar summer midday work regulations (10:00 to 15:30 outdoor rest protocols).',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Tool Care, Material Handling & Waste Control',
        description: 'Proper handling of trowels, bending tools, spray nozzles, and minimizing dropped mortar.',
        weightagePercent: 30,
        strategicPillar: 'Financial Sustainability & Profitability',
        kpis: [
          {
            title: 'Hand Tool & Power Tool Inspection & Safe Keeping',
            description: 'Maintain issued tools clean, tested, and accounted for with zero lost equipment.',
            targetValue: 98,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Raw Material Consumption & Drop Waste Minimization',
            description: 'Keep dropped mortar and scrap ties under 3% of processed material volume.',
            targetValue: 97,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      }
    ]
  },

  // 3. HR & GENERAL ADMINISTRATION
  {
    id: 'TPL-HR-01',
    title: 'HR Governance, Statutory Labour Law & Talent Management',
    department: 'HR & General Admin',
    targetDesignation: 'HR ADMIN MANAGER / HR OFFICER',
    description: 'Qatar Labour Law compliance, employee document renewals, recruitment pipeline, and staff welfare governance.',
    strategicPillar: 'Human Capital Development & Talent',
    kras: [
      {
        title: 'Qatar Labour Law & WPS Statutory Compliance',
        description: 'Zero Ministry of Labour infractions, accurate WPS SIF records, and timely passport/QID renewals.',
        weightagePercent: 35,
        strategicPillar: 'Corporate Governance & Risk Compliance',
        kpis: [
          {
            title: 'On-time WPS SIF File Submission by 28th',
            description: 'Process error-free salary files uploaded to Qatar Central Bank WPS portal before statutory deadline.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 40,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Document Vault Expiry Prevention (>30 Days Notice)',
            description: 'Ensure zero employee QID or passport expirations occur without proactive renewal processing.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 30,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Statutory Article 54 EOSB Gratuity Accuracy',
            description: 'Ensure 100% compliance with Qatar Labour Law formula for all exit settlements.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 30,
            measurementFrequency: 'Quarterly',
          }
        ]
      },
      {
        title: 'Talent Acquisition & Onboarding SLA',
        description: 'Recruitment turnaround, candidate vetting quality, and visa onboarding efficiency.',
        weightagePercent: 25,
        strategicPillar: 'Human Capital Development & Talent',
        kpis: [
          {
            title: 'Time-to-Hire for Technical Roles (< 30 Days)',
            description: 'Average calendar days from job requisition approval to signed offer letter acceptance.',
            targetValue: 28,
            unit: 'Days',
            weightagePercent: 50,
            measurementFrequency: 'Quarterly',
          },
          {
            title: 'Probationary Period Success Retention Rate',
            description: 'Percentage of new hires successfully completing 6-month statutory probation.',
            targetValue: 90,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Annual',
          }
        ]
      },
      {
        title: 'Attendance, Biometrics & Employee Relations',
        description: 'Biometric device synchronization, leave governance, and grievance resolution.',
        weightagePercent: 20,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            title: 'Daily Biometric Synchronization & Reconciliation',
            description: 'Verify all site and office biometric punches are reconciled for monthly payroll.',
            targetValue: 99,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Employee Inquiry & Grievance Resolution SLA (<48h)',
            description: 'Respond and close out internal employee queries within 48 business hours.',
            targetValue: 95,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          }
        ]
      },
      {
        title: 'Training & Skill Development Matrix',
        description: 'Staff upskilling, HSE certifications, and career progression programs.',
        weightagePercent: 20,
        strategicPillar: 'Human Capital Development & Talent',
        kpis: [
          {
            title: 'Average Training Hours per Employee (≥16 Hours/Year)',
            description: 'Deliver structured technical, compliance, and safety training modules.',
            targetValue: 16,
            unit: 'Hours',
            weightagePercent: 50,
            measurementFrequency: 'Annual',
          },
          {
            title: 'Annual Performance Appraisal Completion Rate',
            description: 'Ensure 100% of staff reviews are completed and submitted on schedule.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Annual',
          }
        ]
      }
    ]
  },

  // 4. EXECUTIVE & GENERAL MANAGEMENT
  {
    id: 'TPL-EXEC-01',
    title: 'Executive Leadership, Business Strategy & P&L Governance',
    department: 'Executive Management',
    targetDesignation: 'GENERAL MANAGER / OPERATIONS DIRECTOR',
    description: 'Strategic leadership, project profitability, client relations, Ashghal/Qatargas contract delivery, and organizational governance.',
    strategicPillar: 'Strategic Expansion & Market Leadership',
    kras: [
      {
        title: 'Corporate P&L & Profitability Governance',
        description: 'Achieve annual revenue targets, net margin benchmarks, and cash liquidity reserves.',
        weightagePercent: 35,
        strategicPillar: 'Financial Sustainability & Profitability',
        kpis: [
          {
            title: 'Annual Revenue & Billing Target Achievement (QAR Millions)',
            description: 'Deliver budgeted corporate contract revenue across all active industrial and civil divisions.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Quarterly',
          },
          {
            title: 'Net Project EBITDA Margin Target (≥ 14%)',
            description: 'Maintain healthy gross profit and net operational margin across Enterprise Operations and Technical Field Services.',
            targetValue: 14,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Quarterly',
          }
        ]
      },
      {
        title: 'Client Relationships & Major Contract Delivery',
        description: 'Client satisfaction ratings, dispute-free project handovers, and repeat business development.',
        weightagePercent: 35,
        strategicPillar: 'Customer Satisfaction & Client Trust',
        kpis: [
          {
            title: 'Client Satisfaction Index & Consultant Feedback Rating',
            description: 'Achieve top-tier performance ratings from major clients (Ashghal, Kahramaa, Qatargas).',
            targetValue: 95,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Bi-Annual',
          },
          {
            title: 'Zero Liquidated Damages (LDs) or Contractual Penalties',
            description: 'Zero penalty deductions or contract defaults across entire project portfolio.',
            targetValue: 100,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Annual',
          }
        ]
      },
      {
        title: 'Safety Culture & Enterprise Governance',
        description: 'Zero enterprise regulatory violations, company-wide HSE excellence, and employee retention.',
        weightagePercent: 30,
        strategicPillar: 'Corporate Governance & Risk Compliance',
        kpis: [
          {
            title: 'Company-Wide Lost Time Injury Frequency Rate (LTIFR = 0)',
            description: 'Champion zero harm across all 150+ operational personnel and site facilities.',
            targetValue: 0,
            unit: 'Count',
            weightagePercent: 50,
            measurementFrequency: 'Monthly',
          },
          {
            title: 'Key Technical Staff & Foreman Retention Rate (≥ 92%)',
            description: 'Retain key engineers, foremen, and skilled craft leaders to ensure project continuity.',
            targetValue: 92,
            unit: '%',
            weightagePercent: 50,
            measurementFrequency: 'Annual',
          }
        ]
      }
    ]
  }
];

export const calculateGrade = (score: number): PerformanceGrade => {
  if (score >= 90) return 'A+ (Outstanding)';
  if (score >= 80) return 'A (Exceeds Expectations)';
  if (score >= 70) return 'B (Meets Expectations)';
  if (score >= 50) return 'C (Needs Improvement)';
  return 'D (Unsatisfactory)';
};

// -------------------------------------------------------------------------------------------------
// INITIAL_SEED_APPRAISALS: STRICTLY USING ONLY EMPLOYEES PRESENT IN THE EMPLOYEE DIRECTORY
// -------------------------------------------------------------------------------------------------
export const INITIAL_SEED_APPRAISALS: PerformanceAppraisal[] = [];

