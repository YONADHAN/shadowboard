import type { PolicyCategory } from '../../src/config/constants.js';

export interface SamplePolicy {
  title: string;
  category: PolicyCategory;
  pages: string[][];
}

export const INFORMATION_SECURITY_POLICY: SamplePolicy = {
  title: 'Information Security Policy',
  category: 'SECURITY',
  pages: [
    [
      'Information Security Policy',
      'Version 3.1 - Effective 1 April 2026',
      '1. Purpose and Scope',
      'SEC-1.1 This policy applies to all employees, contractors and temporary staff who use company systems, networks or',
      'information, whether on company premises or working remotely.',
      '2. Passwords and Authentication',
      'SEC-2.1 Passwords are personal and confidential. Employees must never share their passwords, PINs or login credentials',
      'with anyone, including colleagues, managers or IT staff.',
      'SEC-2.2 Passwords must be at least 14 characters long and must not be reused across company and personal accounts.',
      'SEC-2.3 Multi-factor authentication is mandatory for email, VPN, cloud applications and all remote access to company',
      'systems.',
      'SEC-2.4 Accounts must not be shared. Each person must log in with the individual account assigned to them.',
      '3. Acceptable Use of Systems',
      'SEC-3.1 Company laptops must be locked whenever they are left unattended.',
      'SEC-3.2 Employees must not install unapproved software or disable antivirus and endpoint protection tools.',
    ],
    [
      '4. Data Protection',
      'SEC-4.1 Confidential and restricted data must be encrypted at rest and in transit.',
      'SEC-4.2 Company data must not be uploaded to personal email, personal cloud storage or unapproved file sharing services.',
      'SEC-4.3 Removable storage such as USB drives may only be used with written approval from the security team.',
      '5. Incident Reporting',
      'SEC-5.1 Any suspected or actual security incident, including phishing, malware or lost devices, must be reported to the',
      'security team within one hour of discovery.',
      'SEC-5.2 Employees must not attempt to investigate or contain an incident themselves unless instructed by the security',
      'team.',
      'SEC-5.3 Lost or stolen laptops, phones and access cards must be reported immediately.',
      '6. Enforcement',
      'SEC-6.1 Violations of this policy may result in disciplinary action, up to and including termination of employment.',
    ],
  ],
};

export const EMPLOYEE_CODE_OF_CONDUCT: SamplePolicy = {
  title: 'Employee Code of Conduct',
  category: 'HR',
  pages: [
    [
      'Employee Code of Conduct',
      'Version 2.0 - Effective 1 January 2026',
      '1. Respect in the Workplace',
      'COC-1.1 Employees must treat colleagues, customers and partners with dignity and respect.',
      'COC-1.2 Harassment, bullying and discrimination on the basis of gender, religion, caste, age, disability or any other',
      'protected characteristic are strictly prohibited.',
      '2. Conflicts of Interest',
      'COC-2.1 Employees must disclose any personal, financial or family interest that could conflict with their duties to',
      'their manager and the compliance team.',
      'COC-2.2 Employees must not accept gifts, hospitality or payments worth more than INR 5,000 from suppliers or customers.',
      '3. Confidential Information',
      'COC-3.1 Employees must not disclose confidential company information, including customer data, pricing, strategy or',
      'unreleased products, to anyone outside the company without authorisation.',
      'COC-3.2 Confidentiality obligations continue after an employee leaves the company.',
    ],
    [
      '4. Speaking Up',
      'COC-4.1 Employees are encouraged to report suspected misconduct, fraud or policy violations to their manager, HR or',
      'the confidential ethics hotline.',
      'COC-4.2 Retaliation of any kind against an employee who reports misconduct in good faith is strictly prohibited and will',
      'result in disciplinary action.',
      'COC-4.3 Reports may be made anonymously and will be investigated promptly and fairly.',
      '5. Use of Company Assets',
      'COC-5.1 Company equipment, funds and time must be used for legitimate business purposes only.',
      '6. Social Media',
      'COC-6.1 Employees must not post confidential information or speak on behalf of the company on social media without',
      'approval from the communications team.',
    ],
  ],
};

export const FINANCIAL_COMPLIANCE_POLICY: SamplePolicy = {
  title: 'Financial Compliance Policy',
  category: 'FINANCE',
  pages: [
    [
      'Financial Compliance Policy',
      'Version 4.0 - Effective 1 April 2026',
      '1. Expense Claims',
      'FIN-1.1 Employees must not approve their own expense claims. Every claim must be approved by the employee\'s line',
      'manager or a designated approver.',
      'FIN-1.2 Expense claims must be submitted within 30 days of the expense being incurred, with itemised receipts.',
      'FIN-1.3 Personal expenses must never be claimed as business expenses.',
      '2. Purchasing and Approval Limits',
      'FIN-2.1 Purchases up to INR 100,000 may be approved by the department head.',
      'FIN-2.2 Purchases above INR 100,000 must be approved by the Chief Financial Officer before a purchase order is issued.',
      'FIN-2.3 Purchases must not be split into smaller orders to avoid approval limits.',
    ],
    [
      '3. Record Keeping',
      'FIN-3.1 Original receipts, invoices and supporting financial records must be retained for at least eight years.',
      'FIN-3.2 Financial records must be complete, accurate and must never be altered, backdated or destroyed early.',
      '4. Supplier Payments',
      'FIN-4.1 Any request from a supplier to change bank account details must be verified by calling the supplier on a known',
      'phone number before the change is made.',
      'FIN-4.2 Payments must only be made to suppliers registered in the approved vendor master.',
      '5. Anti-Bribery',
      'FIN-5.1 Employees must not offer, pay or accept bribes, kickbacks or facilitation payments of any amount.',
      'FIN-5.2 Suspected financial fraud must be reported to the compliance team immediately.',
    ],
  ],
};

export const SAMPLE_POLICIES: SamplePolicy[] = [INFORMATION_SECURITY_POLICY, EMPLOYEE_CODE_OF_CONDUCT, FINANCIAL_COMPLIANCE_POLICY];
