export interface RetrievalCase {
  id: string;
  query: string;
  expectedPolicy: string | null;
  relevantClauses: string[];
}

export const ANSWERABLE_CASES: RetrievalCase[] = [
  {
    id: 'Q01',
    query: 'Can employees share their passwords?',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-2.1', 'SEC-2.4'],
  },
  {
    id: 'Q02',
    query: 'How quickly must a security incident be reported?',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-5.1'],
  },
  {
    id: 'Q03',
    query: 'Can an employee approve their own expense claim?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-1.1'],
  },
  {
    id: 'Q04',
    query: 'Who approves purchases above INR 100,000?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-2.2'],
  },
  {
    id: 'Q05',
    query: 'Is retaliation against an employee who reports misconduct allowed?',
    expectedPolicy: 'Employee Code of Conduct',
    relevantClauses: ['COC-4.2'],
  },
  {
    id: 'Q06',
    query: 'How long must financial receipts be retained?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-3.1'],
  },
  {
    id: 'Q07',
    query: 'Can employees disclose confidential company information?',
    expectedPolicy: 'Employee Code of Conduct',
    relevantClauses: ['COC-3.1'],
  },
  {
    id: 'Q08',
    query: 'Can an employee split a purchase to avoid approval limits?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-2.3'],
  },
  {
    id: 'Q09',
    query: 'Is multi-factor authentication mandatory?',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-2.3'],
  },
  {
    id: 'Q10',
    query: 'What should an employee do when a supplier changes bank details?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-4.1'],
  },
  {
    id: 'V01',
    query: 'An employee shared their company password with another employee.',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-2.1', 'SEC-2.4'],
  },
  {
    id: 'V02',
    query: 'A manager signed off on the reimbursement for his own travel costs.',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-1.1'],
  },
  {
    id: 'V03',
    query: 'My colleague found a phishing email and waited two days before telling anyone.',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-5.1'],
  },
  {
    id: 'V04',
    query: 'A team lead started giving bad reviews to a staff member after she complained to the ethics hotline.',
    expectedPolicy: 'Employee Code of Conduct',
    relevantClauses: ['COC-4.2'],
  },
  {
    id: 'V05',
    query: 'Someone copied the customer database to their personal Google Drive.',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-4.2'],
  },
  {
    id: 'V06',
    query: 'A buyer broke a large laptop order into three smaller orders so the CFO would not need to sign it.',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-2.3', 'FIN-2.2'],
  },
  {
    id: 'V07',
    query: 'An employee accepted an expensive watch from a vendor.',
    expectedPolicy: 'Employee Code of Conduct',
    relevantClauses: ['COC-2.2'],
  },
  {
    id: 'V08',
    query: 'A vendor emailed new account numbers and accounts payable updated them without calling to confirm.',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-4.1'],
  },
];

export const UNANSWERABLE_CASES: RetrievalCase[] = [
  { id: 'N01', query: 'What is on the cafeteria menu this Friday?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N02', query: 'Who won the cricket match yesterday?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N03', query: 'How do I book a meeting room on the fourth floor?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N04', query: 'What is the weather forecast for Mumbai tomorrow?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N05', query: 'How many days of maternity leave do employees get?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N06', query: 'Can I bring my dog to the office?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N07', query: 'What is the recipe for chicken biryani?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N08', query: 'When is the company annual day celebration?', expectedPolicy: null, relevantClauses: [] },
];
