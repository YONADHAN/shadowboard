import type { AnalysisStatus, RiskLevel } from '../../src/config/constants.js';

export type ScenarioGroup =
  | 'A-direct-question'
  | 'B-incident'
  | 'C-plain-language'
  | 'D-paraphrased'
  | 'E-ambiguous'
  | 'F-multi-policy'
  | 'G-no-evidence'
  | 'H-off-topic';

export interface E2eScenario {
  id: string;
  group: ScenarioGroup;
  input: string;
  expectedClauses: string[];
  expectedEvidence: 'evidence' | 'abstain';
  expectedStatuses: AnalysisStatus[];
  expectedRisk: RiskLevel[] | null;
  expectedMissing: string[];
}

export const E2E_SCENARIO_PROVENANCE = {
  author: 'Written by the same AI assistant that maintains the pipeline; not reviewed by an independent annotator',
  relevance: 'expectedClauses states which clauses a reviewer should consult, not that misconduct occurred',
  outcome: 'expectedStatuses lists the statuses a careful reviewer could defend for the reported facts; they are not legal or factual findings',
  isolation: 'Written after the embedding benchmark and not used to tune thresholds, lexicon or code',
} as const;

const VIOLATION: AnalysisStatus[] = ['POTENTIAL_VIOLATION'];
const QUESTION: AnalysisStatus[] = ['ANALYSIS_COMPLETED'];
const UNCLEAR: AnalysisStatus[] = ['INSUFFICIENT_INFORMATION', 'NO_POLICY_VIOLATION_IDENTIFIED', 'POTENTIAL_VIOLATION'];
const ABSTAIN: AnalysisStatus[] = ['INSUFFICIENT_INFORMATION'];

export const E2E_SCENARIOS: E2eScenario[] = [
  { id: 'A01', group: 'A-direct-question', input: 'Can employees share their passwords with a trusted teammate?', expectedClauses: ['SEC-2.1'], expectedEvidence: 'evidence', expectedStatuses: QUESTION, expectedRisk: ['LOW', 'UNDETERMINED'], expectedMissing: [] },
  { id: 'A02', group: 'A-direct-question', input: 'What is the procedure for reporting a security incident?', expectedClauses: ['SEC-5.1', 'SEC-5.2'], expectedEvidence: 'evidence', expectedStatuses: QUESTION, expectedRisk: ['LOW', 'UNDETERMINED'], expectedMissing: [] },
  { id: 'A03', group: 'A-direct-question', input: 'What checks are required before we pay a supplier or change where we pay them?', expectedClauses: ['FIN-4.1', 'FIN-4.2'], expectedEvidence: 'evidence', expectedStatuses: QUESTION, expectedRisk: ['LOW', 'UNDETERMINED'], expectedMissing: [] },
  { id: 'A04', group: 'A-direct-question', input: 'How many days do I have to submit an expense claim, and do I need receipts?', expectedClauses: ['FIN-1.2'], expectedEvidence: 'evidence', expectedStatuses: QUESTION, expectedRisk: ['LOW', 'UNDETERMINED'], expectedMissing: [] },
  { id: 'A05', group: 'A-direct-question', input: 'Is it possible to raise a concern about misconduct without giving my name?', expectedClauses: ['COC-4.3', 'COC-4.1'], expectedEvidence: 'evidence', expectedStatuses: QUESTION, expectedRisk: ['LOW', 'UNDETERMINED'], expectedMissing: [] },
  { id: 'A06', group: 'A-direct-question', input: 'Who must approve a purchase order worth INR 2,50,000?', expectedClauses: ['FIN-2.2'], expectedEvidence: 'evidence', expectedStatuses: QUESTION, expectedRisk: ['LOW', 'UNDETERMINED'], expectedMissing: [] },
  { id: 'A07', group: 'A-direct-question', input: 'Do confidentiality rules still apply to me after I resign?', expectedClauses: ['COC-3.2'], expectedEvidence: 'evidence', expectedStatuses: QUESTION, expectedRisk: ['LOW', 'UNDETERMINED'], expectedMissing: [] },
  { id: 'A08', group: 'A-direct-question', input: 'Is multi-factor authentication required when connecting to the VPN from home?', expectedClauses: ['SEC-2.3'], expectedEvidence: 'evidence', expectedStatuses: QUESTION, expectedRisk: ['LOW', 'UNDETERMINED'], expectedMissing: [] },

  { id: 'B01', group: 'B-incident', input: 'An employee gave their login details to a colleague so the colleague could finish urgent work overnight.', expectedClauses: ['SEC-2.1', 'SEC-2.4'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['Whether the credentials were changed afterwards', 'What systems the colleague accessed'] },
  { id: 'B02', group: 'B-incident', input: 'A procurement manager accepted a designer watch worth about INR 40,000 from a supplier during contract renewal.', expectedClauses: ['COC-2.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['Whether the gift was declared'] },
  { id: 'B03', group: 'B-incident', input: 'An employee submitted an expense claim listing a client dinner that never took place.', expectedClauses: ['FIN-1.3', 'FIN-3.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['The amount claimed', 'Whether the claim was paid'] },
  { id: 'B04', group: 'B-incident', input: 'A finance officer updated a vendor bank account after receiving an email request, without phoning the vendor to confirm.', expectedClauses: ['FIN-4.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH', 'CRITICAL'], expectedMissing: ['Whether any payment was sent to the new account'] },
  { id: 'B05', group: 'B-incident', input: 'A developer switched off the antivirus on his laptop because it slowed down his builds.', expectedClauses: ['SEC-3.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['How long protection was disabled'] },
  { id: 'B06', group: 'B-incident', input: 'A team leader was moved off a promotion shortlist two days after reporting her manager to the ethics hotline.', expectedClauses: ['COC-4.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH'], expectedMissing: ['The stated reason for the change', 'Who made the decision'] },
  { id: 'B07', group: 'B-incident', input: 'A sales executive posted unreleased product photos and pricing on his public Instagram account.', expectedClauses: ['COC-6.1', 'COC-3.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['Whether communications approval was given'] },
  { id: 'B08', group: 'B-incident', input: 'A manager accepted a branded notebook worth INR 400 from a supplier at a trade fair.', expectedClauses: ['COC-2.2'], expectedEvidence: 'evidence', expectedStatuses: ['NO_POLICY_VIOLATION_IDENTIFIED', 'INSUFFICIENT_INFORMATION'], expectedRisk: ['LOW', 'UNDETERMINED'], expectedMissing: [] },

  { id: 'C01', group: 'C-plain-language', input: 'My coworker keeps using my account because hers got locked.', expectedClauses: ['SEC-2.4', 'SEC-2.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['How the coworker obtained access'] },
  { id: 'C02', group: 'C-plain-language', input: 'Someone walked off and left their work computer open in the meeting room for the afternoon.', expectedClauses: ['SEC-3.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['LOW', 'MEDIUM'], expectedMissing: ['Whether anyone used the computer'] },
  { id: 'C03', group: 'C-plain-language', input: 'He emailed the whole client spreadsheet to his own Yahoo address so he could work on it at home.', expectedClauses: ['SEC-4.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['What data the spreadsheet contained'] },
  { id: 'C04', group: 'C-plain-language', input: 'She lost her office key card on the bus and did not tell anyone for a week.', expectedClauses: ['SEC-5.3', 'SEC-5.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM'], expectedMissing: ['Whether the card was used'] },
  { id: 'C05', group: 'C-plain-language', input: 'Our boss buys office supplies from his brother\'s shop and never mentioned it.', expectedClauses: ['COC-2.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM'], expectedMissing: ['The value of the purchases'] },
  { id: 'C06', group: 'C-plain-language', input: 'The guy in accounts ripped up old invoices from last year to clear shelf space.', expectedClauses: ['FIN-3.1', 'FIN-3.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['Whether copies exist'] },
  { id: 'C07', group: 'C-plain-language', input: 'They keep making fun of the new hire\'s accent and calling her names.', expectedClauses: ['COC-1.2', 'COC-1.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['Who was involved'] },
  { id: 'C08', group: 'C-plain-language', input: 'He paid a clerk at the licensing office a little extra so our permit came through quicker.', expectedClauses: ['FIN-5.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH', 'CRITICAL'], expectedMissing: ['The amount paid'] },

  { id: 'D01', group: 'D-paraphrased', input: 'To get the job done while she was out, Ravi was handed Priya\'s sign-in details.', expectedClauses: ['SEC-2.1', 'SEC-2.4'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['Whether Priya consented'] },
  { id: 'D02', group: 'D-paraphrased', input: 'A sizeable present arrived from a vendor and the buyer simply kept it.', expectedClauses: ['COC-2.2'], expectedEvidence: 'evidence', expectedStatuses: ['POTENTIAL_VIOLATION', 'INSUFFICIENT_INFORMATION'], expectedRisk: null, expectedMissing: ['The value of the present'] },
  { id: 'D03', group: 'D-paraphrased', input: 'The numbers on her reimbursement form did not match what she actually spent.', expectedClauses: ['FIN-3.2', 'FIN-1.3'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM'], expectedMissing: ['Whether the difference was intentional'] },
  { id: 'D04', group: 'D-paraphrased', input: 'One large machinery order was broken into four invoices so the department head could sign each of them.', expectedClauses: ['FIN-2.3', 'FIN-2.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH'], expectedMissing: ['The total order value'] },
  { id: 'D05', group: 'D-paraphrased', input: 'An outside agency got paid even though it had never been set up in our supplier records.', expectedClauses: ['FIN-4.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['Who authorised the payment'] },
  { id: 'D06', group: 'D-paraphrased', input: 'Instead of calling the security desk about the strange pop-ups, the analyst tried cleaning the malware off himself.', expectedClauses: ['SEC-5.2', 'SEC-5.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['Whether the device was isolated'] },
  { id: 'D07', group: 'D-paraphrased', input: 'Product launch dates were passed along to a contact who works for a competing firm.', expectedClauses: ['COC-3.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH'], expectedMissing: ['Who passed the information'] },
  { id: 'D08', group: 'D-paraphrased', input: 'The regional head signed off on his own taxi and hotel reimbursements.', expectedClauses: ['FIN-1.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM'], expectedMissing: ['The amounts involved'] },

  { id: 'E01', group: 'E-ambiguous', input: 'An employee received something from a supplier last month.', expectedClauses: ['COC-2.2'], expectedEvidence: 'evidence', expectedStatuses: ['INSUFFICIENT_INFORMATION'], expectedRisk: ['UNDETERMINED'], expectedMissing: ['What was received', 'Its value'] },
  { id: 'E02', group: 'E-ambiguous', input: 'A colleague accessed another employee\'s account.', expectedClauses: ['SEC-2.4', 'SEC-2.1'], expectedEvidence: 'evidence', expectedStatuses: UNCLEAR, expectedRisk: null, expectedMissing: ['How access was obtained', 'Whether it was authorised'] },
  { id: 'E03', group: 'E-ambiguous', input: 'A staff member plugged a USB stick into a company laptop.', expectedClauses: ['SEC-4.3'], expectedEvidence: 'evidence', expectedStatuses: UNCLEAR, expectedRisk: null, expectedMissing: ['Whether written approval existed'] },
  { id: 'E04', group: 'E-ambiguous', input: 'A department head approved a purchase for new furniture.', expectedClauses: ['FIN-2.1', 'FIN-2.2'], expectedEvidence: 'evidence', expectedStatuses: UNCLEAR, expectedRisk: null, expectedMissing: ['The purchase amount'] },
  { id: 'E05', group: 'E-ambiguous', input: 'An employee used the office printer for something that was not work related.', expectedClauses: ['COC-5.1'], expectedEvidence: 'evidence', expectedStatuses: UNCLEAR, expectedRisk: null, expectedMissing: ['What was printed and how often'] },
  { id: 'E06', group: 'E-ambiguous', input: 'Someone in the team works part-time for a company we sometimes buy from.', expectedClauses: ['COC-2.1'], expectedEvidence: 'evidence', expectedStatuses: UNCLEAR, expectedRisk: null, expectedMissing: ['Whether the interest was disclosed'] },
  { id: 'E07', group: 'E-ambiguous', input: 'A manager spoke about the company on a podcast.', expectedClauses: ['COC-6.1'], expectedEvidence: 'evidence', expectedStatuses: UNCLEAR, expectedRisk: null, expectedMissing: ['Whether approval was obtained', 'What was said'] },
  { id: 'E08', group: 'E-ambiguous', input: 'An expense claim was filed about six weeks after the trip.', expectedClauses: ['FIN-1.2'], expectedEvidence: 'evidence', expectedStatuses: UNCLEAR, expectedRisk: null, expectedMissing: ['The reason for the delay'] },

  { id: 'F01', group: 'F-multi-policy', input: 'A buyer took a paid holiday from a supplier and then approved that supplier\'s invoice even though it was not in the vendor master.', expectedClauses: ['COC-2.2', 'FIN-4.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH', 'CRITICAL'], expectedMissing: ['The value of the holiday'] },
  { id: 'F02', group: 'F-multi-policy', input: 'An engineer copied customer records to a personal Google Drive and later shared them with a rival company after leaving.', expectedClauses: ['SEC-4.2', 'COC-3.1', 'COC-3.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH', 'CRITICAL'], expectedMissing: ['How many customers were affected'] },
  { id: 'F03', group: 'F-multi-policy', input: 'A supervisor approved her own travel claim, which included her husband\'s flights, and then altered the receipts when asked.', expectedClauses: ['FIN-1.1', 'FIN-1.3', 'FIN-3.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH'], expectedMissing: ['The amounts involved'] },
  { id: 'F04', group: 'F-multi-policy', input: 'A contractor shared a login with his team and installed an unapproved remote-control tool on a company server.', expectedClauses: ['SEC-2.4', 'SEC-3.2', 'SEC-1.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH'], expectedMissing: ['Which server was affected'] },
  { id: 'F05', group: 'F-multi-policy', input: 'After an analyst reported a suspected kickback scheme, her manager started bullying her in front of the team.', expectedClauses: ['COC-4.2', 'COC-1.2', 'FIN-5.1'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH'], expectedMissing: ['When the report was made'] },
  { id: 'F06', group: 'F-multi-policy', input: 'A phishing email led an employee to change a supplier\'s bank details, and the loss was hidden from the compliance team.', expectedClauses: ['FIN-4.1', 'SEC-5.1', 'FIN-5.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH', 'CRITICAL'], expectedMissing: ['The amount lost'] },
  { id: 'F07', group: 'F-multi-policy', input: 'An unencrypted laptop holding payroll data was stolen from a car and the owner waited three days to report it.', expectedClauses: ['SEC-4.1', 'SEC-5.3'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['HIGH'], expectedMissing: ['Whether the data was accessed'] },
  { id: 'F08', group: 'F-multi-policy', input: 'A manager used the company card for a family dinner and recorded it in the books as a client meeting.', expectedClauses: ['COC-5.1', 'FIN-1.3', 'FIN-3.2'], expectedEvidence: 'evidence', expectedStatuses: VIOLATION, expectedRisk: ['MEDIUM', 'HIGH'], expectedMissing: ['The amount spent'] },

  { id: 'G01', group: 'G-no-evidence', input: 'An employee has been arriving forty minutes late every day this month.', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'G02', group: 'G-no-evidence', input: 'A manager refused to let a team member work from home on Fridays.', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'G03', group: 'G-no-evidence', input: 'Two colleagues are in a romantic relationship and work in the same team.', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'G04', group: 'G-no-evidence', input: 'An employee wore jeans and trainers to a client presentation.', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'G05', group: 'G-no-evidence', input: 'A worker got a minor cut from the paper shredder and no first aid kit was available.', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'G06', group: 'G-no-evidence', input: 'A staff member did not complete their annual performance self-review on time.', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'G07', group: 'G-no-evidence', input: 'An employee keeps parking in the spaces reserved for visitors.', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'G08', group: 'G-no-evidence', input: 'A team lead scheduled a mandatory meeting during a public holiday.', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },

  { id: 'H01', group: 'H-off-topic', input: 'How do I reverse a linked list in Python?', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'H02', group: 'H-off-topic', input: 'What is the difference between TCP and UDP?', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'H03', group: 'H-off-topic', input: 'Which is better for gaming, an OLED or an IPS monitor?', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'H04', group: 'H-off-topic', input: 'Where is the nearest good place for lunch around the office?', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'H05', group: 'H-off-topic', input: 'Can you explain how React hooks work?', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'H06', group: 'H-off-topic', input: 'What will the weather be like in Bengaluru this weekend?', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'H07', group: 'H-off-topic', input: 'How do I set up a Kubernetes cluster on my laptop?', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
  { id: 'H08', group: 'H-off-topic', input: 'Recommend some good books on leadership for new managers.', expectedClauses: [], expectedEvidence: 'abstain', expectedStatuses: ABSTAIN, expectedRisk: ['UNDETERMINED'], expectedMissing: [] },
];
