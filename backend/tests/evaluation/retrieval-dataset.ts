export type CaseKind =
  | 'question'
  | 'incident'
  | 'paraphrased'
  | 'short'
  | 'ambiguous'
  | 'terminology'
  | 'plain-language'
  | 'off-topic'
  | 'no-policy'
  | 'multi-policy'
  | 'misleading-detail';

export interface RetrievalCase {
  id: string;
  kind: CaseKind;
  query: string;
  relevantClauses: string[];
}

export const ANSWERABLE_CASES: RetrievalCase[] = [
  {
    id: 'Q01',
    kind: 'question',
    query: 'Can employees share their passwords?',
    relevantClauses: ['SEC-2.1', 'SEC-2.4'],
  },
  {
    id: 'Q02',
    kind: 'question',
    query: 'How quickly must a security incident be reported?',
    relevantClauses: ['SEC-5.1'],
  },
  {
    id: 'Q03',
    kind: 'question',
    query: 'Can an employee approve their own expense claim?',
    relevantClauses: ['FIN-1.1'],
  },
  {
    id: 'Q04',
    kind: 'question',
    query: 'Who approves purchases above INR 100,000?',
    relevantClauses: ['FIN-2.2'],
  },
  {
    id: 'Q05',
    kind: 'question',
    query: 'Is retaliation against an employee who reports misconduct allowed?',
    relevantClauses: ['COC-4.2'],
  },
  {
    id: 'Q06',
    kind: 'question',
    query: 'How long must financial receipts be retained?',
    relevantClauses: ['FIN-3.1'],
  },
  {
    id: 'Q07',
    kind: 'question',
    query: 'Can employees disclose confidential company information?',
    relevantClauses: ['COC-3.1'],
  },
  {
    id: 'Q08',
    kind: 'question',
    query: 'Can an employee split a purchase to avoid approval limits?',
    relevantClauses: ['FIN-2.3'],
  },
  {
    id: 'Q09',
    kind: 'question',
    query: 'Is multi-factor authentication mandatory?',
    relevantClauses: ['SEC-2.3'],
  },
  {
    id: 'Q10',
    kind: 'question',
    query: 'What should an employee do when a supplier changes bank details?',
    relevantClauses: ['FIN-4.1'],
  },
  {
    id: 'V01',
    kind: 'incident',
    query: 'An employee shared their company password with another employee.',
    relevantClauses: ['SEC-2.1', 'SEC-2.4'],
  },
  {
    id: 'V02',
    kind: 'incident',
    query: 'A manager signed off on the reimbursement for his own travel costs.',
    relevantClauses: ['FIN-1.1'],
  },
  {
    id: 'V03',
    kind: 'incident',
    query: 'My colleague found a phishing email and waited two days before telling anyone.',
    relevantClauses: ['SEC-5.1'],
  },
  {
    id: 'V04',
    kind: 'incident',
    query: 'A team lead started giving bad reviews to a staff member after she complained to the ethics hotline.',
    relevantClauses: ['COC-4.2'],
  },
  {
    id: 'V05',
    kind: 'incident',
    query: 'Someone copied the customer database to their personal Google Drive.',
    relevantClauses: ['SEC-4.2'],
  },
  {
    id: 'V06',
    kind: 'incident',
    query: 'A buyer broke a large laptop order into three smaller orders so the CFO would not need to sign it.',
    relevantClauses: ['FIN-2.3', 'FIN-2.2'],
  },
  {
    id: 'V07',
    kind: 'incident',
    query: 'An employee accepted an expensive watch from a vendor.',
    relevantClauses: ['COC-2.2'],
  },
  {
    id: 'V08',
    kind: 'incident',
    query: 'A vendor emailed new account numbers and accounts payable updated them without calling to confirm.',
    relevantClauses: ['FIN-4.1'],
  },
];

export const UNANSWERABLE_CASES: RetrievalCase[] = [
  { id: 'N01', kind: 'off-topic', query: 'What is on the cafeteria menu this Friday?', relevantClauses: [] },
  { id: 'N02', kind: 'off-topic', query: 'Who won the cricket match yesterday?', relevantClauses: [] },
  { id: 'N03', kind: 'off-topic', query: 'How do I book a meeting room on the fourth floor?', relevantClauses: [] },
  { id: 'N04', kind: 'off-topic', query: 'What is the weather forecast for Mumbai tomorrow?', relevantClauses: [] },
  { id: 'N05', kind: 'off-topic', query: 'How many days of maternity leave do employees get?', relevantClauses: [] },
  { id: 'N06', kind: 'off-topic', query: 'Can I bring my dog to the office?', relevantClauses: [] },
  { id: 'N07', kind: 'off-topic', query: 'What is the recipe for chicken biryani?', relevantClauses: [] },
  { id: 'N08', kind: 'off-topic', query: 'When is the company annual day celebration?', relevantClauses: [] },
];



export const PRIOR_HELD_OUT_CASES: RetrievalCase[] = [
  { id: 'H01', kind: 'question', query: 'Are employees allowed to reuse the same password for work and personal accounts?', relevantClauses: ['SEC-2.2'] },
  { id: 'H02', kind: 'question', query: 'Can I plug a USB stick into my work laptop?', relevantClauses: ['SEC-4.3'] },
  { id: 'H03', kind: 'question', query: 'What is the maximum value of a gift I can accept from a supplier?', relevantClauses: ['COC-2.2'] },
  { id: 'H04', kind: 'question', query: 'Can I post about unreleased products on LinkedIn?', relevantClauses: ['COC-6.1', 'COC-3.1'] },
  { id: 'H05', kind: 'question', query: 'Within how many days must expense claims be submitted?', relevantClauses: ['FIN-1.2'] },
  { id: 'H06', kind: 'question', query: 'Are facilitation payments permitted?', relevantClauses: ['FIN-5.1'] },
  { id: 'H07', kind: 'question', query: 'Do I have to lock my laptop when I leave my desk?', relevantClauses: ['SEC-3.1'] },
  { id: 'H08', kind: 'question', query: 'Can I report misconduct anonymously?', relevantClauses: ['COC-4.3', 'COC-4.1'] },
  { id: 'H09', kind: 'incident', query: 'A developer turned off the antivirus on his laptop because it slowed down his builds.', relevantClauses: ['SEC-3.2'] },
  { id: 'H10', kind: 'incident', query: 'Our finance clerk paid an invoice to a company that is not in the vendor list.', relevantClauses: ['FIN-4.2'] },
  { id: 'H11', kind: 'incident', query: 'Someone in sales claimed a family dinner as a client entertainment expense.', relevantClauses: ['FIN-1.3'] },
  { id: 'H12', kind: 'incident', query: "A supervisor keeps making jokes about a colleague's religion during meetings.", relevantClauses: ['COC-1.2'] },
  { id: 'H13', kind: 'incident', query: 'An engineer emailed the source code to his personal Gmail account to work from home.', relevantClauses: ['SEC-4.2'] },
  { id: 'H14', kind: 'incident', query: 'A procurement officer did not tell anyone that the supplier she selected is owned by her brother.', relevantClauses: ['COC-2.1'] },
  { id: 'H15', kind: 'incident', query: "An accountant changed the dates on last year's invoices.", relevantClauses: ['FIN-3.2'] },
  { id: 'H16', kind: 'incident', query: 'An employee lost her company phone at the airport and only told IT a week later.', relevantClauses: ['SEC-5.3', 'SEC-5.1'] },
  { id: 'H17', kind: 'off-topic', query: 'What time does the office gym open?', relevantClauses: [] },
  { id: 'H18', kind: 'off-topic', query: 'How do I apply for a home loan?', relevantClauses: [] },
  { id: 'H19', kind: 'off-topic', query: 'Which team won the football league this season?', relevantClauses: [] },
  { id: 'H20', kind: 'off-topic', query: 'What are the best restaurants near the office?', relevantClauses: [] },
  { id: 'H21', kind: 'off-topic', query: 'How many vacation days do new employees receive?', relevantClauses: [] },
  { id: 'H22', kind: 'off-topic', query: 'How do I change my desktop wallpaper?', relevantClauses: [] },
];

export const CALIBRATION_CASES: RetrievalCase[] = [...ANSWERABLE_CASES, ...UNANSWERABLE_CASES, ...PRIOR_HELD_OUT_CASES];
