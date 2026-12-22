export type CaseKind = 'question' | 'violation' | 'off-topic';

export interface RetrievalCase {
  id: string;
  kind: CaseKind;
  query: string;
  expectedPolicy: string | null;
  relevantClauses: string[];
}

export const ANSWERABLE_CASES: RetrievalCase[] = [
  {
    id: 'Q01',
    kind: 'question',
    query: 'Can employees share their passwords?',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-2.1', 'SEC-2.4'],
  },
  {
    id: 'Q02',
    kind: 'question',
    query: 'How quickly must a security incident be reported?',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-5.1'],
  },
  {
    id: 'Q03',
    kind: 'question',
    query: 'Can an employee approve their own expense claim?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-1.1'],
  },
  {
    id: 'Q04',
    kind: 'question',
    query: 'Who approves purchases above INR 100,000?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-2.2'],
  },
  {
    id: 'Q05',
    kind: 'question',
    query: 'Is retaliation against an employee who reports misconduct allowed?',
    expectedPolicy: 'Employee Code of Conduct',
    relevantClauses: ['COC-4.2'],
  },
  {
    id: 'Q06',
    kind: 'question',
    query: 'How long must financial receipts be retained?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-3.1'],
  },
  {
    id: 'Q07',
    kind: 'question',
    query: 'Can employees disclose confidential company information?',
    expectedPolicy: 'Employee Code of Conduct',
    relevantClauses: ['COC-3.1'],
  },
  {
    id: 'Q08',
    kind: 'question',
    query: 'Can an employee split a purchase to avoid approval limits?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-2.3'],
  },
  {
    id: 'Q09',
    kind: 'question',
    query: 'Is multi-factor authentication mandatory?',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-2.3'],
  },
  {
    id: 'Q10',
    kind: 'question',
    query: 'What should an employee do when a supplier changes bank details?',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-4.1'],
  },
  {
    id: 'V01',
    kind: 'violation',
    query: 'An employee shared their company password with another employee.',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-2.1', 'SEC-2.4'],
  },
  {
    id: 'V02',
    kind: 'violation',
    query: 'A manager signed off on the reimbursement for his own travel costs.',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-1.1'],
  },
  {
    id: 'V03',
    kind: 'violation',
    query: 'My colleague found a phishing email and waited two days before telling anyone.',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-5.1'],
  },
  {
    id: 'V04',
    kind: 'violation',
    query: 'A team lead started giving bad reviews to a staff member after she complained to the ethics hotline.',
    expectedPolicy: 'Employee Code of Conduct',
    relevantClauses: ['COC-4.2'],
  },
  {
    id: 'V05',
    kind: 'violation',
    query: 'Someone copied the customer database to their personal Google Drive.',
    expectedPolicy: 'Information Security Policy',
    relevantClauses: ['SEC-4.2'],
  },
  {
    id: 'V06',
    kind: 'violation',
    query: 'A buyer broke a large laptop order into three smaller orders so the CFO would not need to sign it.',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-2.3', 'FIN-2.2'],
  },
  {
    id: 'V07',
    kind: 'violation',
    query: 'An employee accepted an expensive watch from a vendor.',
    expectedPolicy: 'Employee Code of Conduct',
    relevantClauses: ['COC-2.2'],
  },
  {
    id: 'V08',
    kind: 'violation',
    query: 'A vendor emailed new account numbers and accounts payable updated them without calling to confirm.',
    expectedPolicy: 'Financial Compliance Policy',
    relevantClauses: ['FIN-4.1'],
  },
];

export const UNANSWERABLE_CASES: RetrievalCase[] = [
  { id: 'N01', kind: 'off-topic', query: 'What is on the cafeteria menu this Friday?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N02', kind: 'off-topic', query: 'Who won the cricket match yesterday?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N03', kind: 'off-topic', query: 'How do I book a meeting room on the fourth floor?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N04', kind: 'off-topic', query: 'What is the weather forecast for Mumbai tomorrow?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N05', kind: 'off-topic', query: 'How many days of maternity leave do employees get?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N06', kind: 'off-topic', query: 'Can I bring my dog to the office?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N07', kind: 'off-topic', query: 'What is the recipe for chicken biryani?', expectedPolicy: null, relevantClauses: [] },
  { id: 'N08', kind: 'off-topic', query: 'When is the company annual day celebration?', expectedPolicy: null, relevantClauses: [] },
];

export const DEV_CASES: RetrievalCase[] = [...ANSWERABLE_CASES, ...UNANSWERABLE_CASES];

export const HELD_OUT_CASES: RetrievalCase[] = [
  { id: 'H01', kind: 'question', query: 'Are employees allowed to reuse the same password for work and personal accounts?', expectedPolicy: 'Information Security Policy', relevantClauses: ['SEC-2.2'] },
  { id: 'H02', kind: 'question', query: 'Can I plug a USB stick into my work laptop?', expectedPolicy: 'Information Security Policy', relevantClauses: ['SEC-4.3'] },
  { id: 'H03', kind: 'question', query: 'What is the maximum value of a gift I can accept from a supplier?', expectedPolicy: 'Employee Code of Conduct', relevantClauses: ['COC-2.2'] },
  { id: 'H04', kind: 'question', query: 'Can I post about unreleased products on LinkedIn?', expectedPolicy: 'Employee Code of Conduct', relevantClauses: ['COC-6.1', 'COC-3.1'] },
  { id: 'H05', kind: 'question', query: 'Within how many days must expense claims be submitted?', expectedPolicy: 'Financial Compliance Policy', relevantClauses: ['FIN-1.2'] },
  { id: 'H06', kind: 'question', query: 'Are facilitation payments permitted?', expectedPolicy: 'Financial Compliance Policy', relevantClauses: ['FIN-5.1'] },
  { id: 'H07', kind: 'question', query: 'Do I have to lock my laptop when I leave my desk?', expectedPolicy: 'Information Security Policy', relevantClauses: ['SEC-3.1'] },
  { id: 'H08', kind: 'question', query: 'Can I report misconduct anonymously?', expectedPolicy: 'Employee Code of Conduct', relevantClauses: ['COC-4.3', 'COC-4.1'] },
  { id: 'H09', kind: 'violation', query: 'A developer turned off the antivirus on his laptop because it slowed down his builds.', expectedPolicy: 'Information Security Policy', relevantClauses: ['SEC-3.2'] },
  { id: 'H10', kind: 'violation', query: 'Our finance clerk paid an invoice to a company that is not in the vendor list.', expectedPolicy: 'Financial Compliance Policy', relevantClauses: ['FIN-4.2'] },
  { id: 'H11', kind: 'violation', query: 'Someone in sales claimed a family dinner as a client entertainment expense.', expectedPolicy: 'Financial Compliance Policy', relevantClauses: ['FIN-1.3'] },
  { id: 'H12', kind: 'violation', query: "A supervisor keeps making jokes about a colleague's religion during meetings.", expectedPolicy: 'Employee Code of Conduct', relevantClauses: ['COC-1.2'] },
  { id: 'H13', kind: 'violation', query: 'An engineer emailed the source code to his personal Gmail account to work from home.', expectedPolicy: 'Information Security Policy', relevantClauses: ['SEC-4.2'] },
  { id: 'H14', kind: 'violation', query: 'A procurement officer did not tell anyone that the supplier she selected is owned by her brother.', expectedPolicy: 'Employee Code of Conduct', relevantClauses: ['COC-2.1'] },
  { id: 'H15', kind: 'violation', query: "An accountant changed the dates on last year's invoices.", expectedPolicy: 'Financial Compliance Policy', relevantClauses: ['FIN-3.2'] },
  { id: 'H16', kind: 'violation', query: 'An employee lost her company phone at the airport and only told IT a week later.', expectedPolicy: 'Information Security Policy', relevantClauses: ['SEC-5.3', 'SEC-5.1'] },
  { id: 'H17', kind: 'off-topic', query: 'What time does the office gym open?', expectedPolicy: null, relevantClauses: [] },
  { id: 'H18', kind: 'off-topic', query: 'How do I apply for a home loan?', expectedPolicy: null, relevantClauses: [] },
  { id: 'H19', kind: 'off-topic', query: 'Which team won the football league this season?', expectedPolicy: null, relevantClauses: [] },
  { id: 'H20', kind: 'off-topic', query: 'What are the best restaurants near the office?', expectedPolicy: null, relevantClauses: [] },
  { id: 'H21', kind: 'off-topic', query: 'How many vacation days do new employees receive?', expectedPolicy: null, relevantClauses: [] },
  { id: 'H22', kind: 'off-topic', query: 'How do I change my desktop wallpaper?', expectedPolicy: null, relevantClauses: [] },
];
