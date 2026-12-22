export type BenchmarkCategory =
  | "question"
  | "incident"
  | "plain-language"
  | "paraphrased"
  | "short"
  | "ambiguous"
  | "multi-sentence"
  | "distracting-detail"
  | "multi-policy"
  | "no-policy"
  | "off-topic"
  | "insufficient";

export type BenchmarkSplit = "dev" | "test";

export interface BenchmarkCase {
  id: string;
  category: BenchmarkCategory;
  split: BenchmarkSplit;
  expected: "evidence" | "abstain";
  query: string;
  relevantClauses: string[];
}

export const BENCHMARK_DATASET_PROVENANCE = {
  author: 'Written by the same AI assistant that maintains the retrieval code, not by an independent annotator',
  independence: 'Not independently authored or labelled; expected clauses reflect a single annotator reading the three sample policies',
  exclusions: 'Written without reusing calibration, prior held-out or concept-lexicon queries, and without copying policy sentences',
  split: 'Alternating assignment within each category in authoring order; frozen before any model was benchmarked',
  tuningRule: 'Only the dev split may be used for threshold calibration; the test split is reported but never tuned on',
} as const;

export const NARRATIVE_CATEGORIES: BenchmarkCategory[] = [
  "incident",
  "multi-sentence",
  "distracting-detail",
  "multi-policy",
];

export const BENCHMARK_CASES: BenchmarkCase[] = [
  {
    id: "B001",
    category: "question",
    split: "dev",
    expected: "evidence",
    query: "Does the security policy apply to contractors and temporary staff?",
    relevantClauses: ["SEC-1.1"],
  },
  {
    id: "B002",
    category: "question",
    split: "test",
    expected: "evidence",
    query:
      "Am I allowed to give my password to the IT helpdesk if they ask for it?",
    relevantClauses: ["SEC-2.1"],
  },
  {
    id: "B003",
    category: "question",
    split: "dev",
    expected: "evidence",
    query: "Is a ten-character password long enough for my work login?",
    relevantClauses: ["SEC-2.2"],
  },
  {
    id: "B004",
    category: "question",
    split: "test",
    expected: "evidence",
    query:
      "Do I need multi-factor authentication to check email from my phone?",
    relevantClauses: ["SEC-2.3"],
  },
  {
    id: "B005",
    category: "question",
    split: "dev",
    expected: "evidence",
    query: "Can my team use one generic login for the shared reporting tool?",
    relevantClauses: ["SEC-2.4"],
  },
  {
    id: "B006",
    category: "question",
    split: "test",
    expected: "evidence",
    query:
      "Am I allowed to install a free browser extension on my work laptop?",
    relevantClauses: ["SEC-3.2"],
  },
  {
    id: "B007",
    category: "question",
    split: "dev",
    expected: "evidence",
    query:
      "Does confidential data have to be encrypted when we send it to clients?",
    relevantClauses: ["SEC-4.1"],
  },
  {
    id: "B008",
    category: "question",
    split: "test",
    expected: "evidence",
    query: "What happens to someone who breaks the information security rules?",
    relevantClauses: ["SEC-6.1"],
  },
  {
    id: "B009",
    category: "question",
    split: "dev",
    expected: "evidence",
    query: "Should I try to remove ransomware myself before calling security?",
    relevantClauses: ["SEC-5.2"],
  },
  {
    id: "B010",
    category: "question",
    split: "test",
    expected: "evidence",
    query:
      "What does the code of conduct say about how we treat customers and partners?",
    relevantClauses: ["COC-1.1"],
  },
  {
    id: "B011",
    category: "question",
    split: "dev",
    expected: "evidence",
    query:
      "Do I have to tell anyone if my spouse works for a company we buy from?",
    relevantClauses: ["COC-2.1"],
  },
  {
    id: "B012",
    category: "question",
    split: "test",
    expected: "evidence",
    query:
      "Can I accept dinner at an expensive restaurant paid for by a client?",
    relevantClauses: ["COC-2.2"],
  },
  {
    id: "B013",
    category: "question",
    split: "dev",
    expected: "evidence",
    query:
      "Can I keep using what I know about our pricing at my next employer?",
    relevantClauses: ["COC-3.2", "COC-3.1"],
  },
  {
    id: "B014",
    category: "question",
    split: "test",
    expected: "evidence",
    query:
      "Am I allowed to use the office printer for my child's school project?",
    relevantClauses: ["COC-5.1"],
  },
  {
    id: "B015",
    category: "question",
    split: "dev",
    expected: "evidence",
    query:
      "Can I talk about the company in a YouTube video I make on weekends?",
    relevantClauses: ["COC-6.1"],
  },
  {
    id: "B016",
    category: "question",
    split: "test",
    expected: "evidence",
    query: "Who has to approve my business travel reimbursement?",
    relevantClauses: ["FIN-1.1"],
  },
  {
    id: "B017",
    category: "question",
    split: "dev",
    expected: "evidence",
    query: "Who can approve a purchase of INR 60,000?",
    relevantClauses: ["FIN-2.1"],
  },
  {
    id: "B018",
    category: "question",
    split: "test",
    expected: "evidence",
    query: "How long do we have to keep supplier invoices?",
    relevantClauses: ["FIN-3.1"],
  },
  {
    id: "B019",
    category: "question",
    split: "dev",
    expected: "evidence",
    query:
      "Can finance pay a supplier that has not been set up in our vendor system?",
    relevantClauses: ["FIN-4.2"],
  },
  {
    id: "B020",
    category: "question",
    split: "test",
    expected: "evidence",
    query: "Is a small tip to a customs officer to speed up clearance allowed?",
    relevantClauses: ["FIN-5.1"],
  },
  {
    id: "B021",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "A field engineer wrote his VPN password on a sticky note and gave it to the night-shift technician.",
    relevantClauses: ["SEC-2.1"],
  },
  {
    id: "B022",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "Our HR coordinator logged into the recruitment portal using the account of a colleague who was on leave.",
    relevantClauses: ["SEC-2.4"],
  },
  {
    id: "B023",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "A data analyst disabled the endpoint protection agent because it blocked a Python package.",
    relevantClauses: ["SEC-3.2"],
  },
  {
    id: "B024",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "An engineer copied the production database backup onto an unencrypted external hard drive without asking security.",
    relevantClauses: ["SEC-4.3", "SEC-4.1"],
  },
  {
    id: "B025",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "A sales manager forwarded the full client contract archive to her home Hotmail address.",
    relevantClauses: ["SEC-4.2"],
  },
  {
    id: "B026",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "A consultant clicked a fake invoice link, typed in his credentials, and did not tell anyone.",
    relevantClauses: ["SEC-5.1"],
  },
  {
    id: "B027",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "A recruiter left her laptop open and logged in at a coffee shop while she went to the restroom.",
    relevantClauses: ["SEC-3.1"],
  },
  {
    id: "B028",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "A product manager kept making comments about a colleague's disability during stand-up meetings.",
    relevantClauses: ["COC-1.2"],
  },
  {
    id: "B029",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "A buyer awarded a catering contract to a company owned by her husband without declaring it.",
    relevantClauses: ["COC-2.1"],
  },
  {
    id: "B030",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "A sales executive accepted two business-class flight tickets from a reseller.",
    relevantClauses: ["COC-2.2"],
  },
  {
    id: "B031",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "An account manager emailed a competitor our pricing sheet for next year.",
    relevantClauses: ["COC-3.1"],
  },
  {
    id: "B032",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "After an employee raised a safety complaint with HR, her manager removed her from all client projects.",
    relevantClauses: ["COC-4.2"],
  },
  {
    id: "B033",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "A store manager used the company van to move house over the weekend.",
    relevantClauses: ["COC-5.1"],
  },
  {
    id: "B034",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "A finance supervisor approved her own hotel and meal claims for a conference.",
    relevantClauses: ["FIN-1.1"],
  },
  {
    id: "B035",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "An engineer claimed his personal gym membership as a training expense.",
    relevantClauses: ["FIN-1.3"],
  },
  {
    id: "B036",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "A department head signed a purchase order for a INR 4,50,000 server without CFO approval.",
    relevantClauses: ["FIN-2.2"],
  },
  {
    id: "B037",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "An accountant deleted a batch of payment records two years after they were created to clean up the system.",
    relevantClauses: ["FIN-3.1", "FIN-3.2"],
  },
  {
    id: "B038",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "Accounts payable changed a supplier's bank details after a phone call from an unknown number claiming to be the supplier.",
    relevantClauses: ["FIN-4.1"],
  },
  {
    id: "B039",
    category: "incident",
    split: "dev",
    expected: "evidence",
    query:
      "A sales director paid a government inspector to overlook missing safety certificates.",
    relevantClauses: ["FIN-5.1"],
  },
  {
    id: "B040",
    category: "incident",
    split: "test",
    expected: "evidence",
    query:
      "A manager noticed duplicate invoices being paid to the same vendor and decided to keep quiet about it.",
    relevantClauses: ["FIN-5.2"],
  },
  {
    id: "B041",
    category: "plain-language",
    split: "dev",
    expected: "evidence",
    query:
      "My coworker told me his code to get into the system so I could cover his shift.",
    relevantClauses: ["SEC-2.1"],
  },
  {
    id: "B042",
    category: "plain-language",
    split: "test",
    expected: "evidence",
    query: "Half the team logs in as the same user on the design software.",
    relevantClauses: ["SEC-2.4"],
  },
  {
    id: "B043",
    category: "plain-language",
    split: "dev",
    expected: "evidence",
    query: "She walked away from her computer for an hour and didn't lock it.",
    relevantClauses: ["SEC-3.1"],
  },
  {
    id: "B044",
    category: "plain-language",
    split: "test",
    expected: "evidence",
    query: "He put some game on his work computer that IT never okayed.",
    relevantClauses: ["SEC-3.2"],
  },
  {
    id: "B045",
    category: "plain-language",
    split: "dev",
    expected: "evidence",
    query: "Someone sent the customer list to their own personal inbox.",
    relevantClauses: ["SEC-4.2", "COC-3.1"],
  },
  {
    id: "B046",
    category: "plain-language",
    split: "test",
    expected: "evidence",
    query: "He stuck a memory stick into the office PC to copy files home.",
    relevantClauses: ["SEC-4.3", "SEC-4.2"],
  },
  {
    id: "B047",
    category: "plain-language",
    split: "dev",
    expected: "evidence",
    query:
      "My boss's phone got stolen on the train and he hasn't told anyone yet.",
    relevantClauses: ["SEC-5.3", "SEC-5.1"],
  },
  {
    id: "B048",
    category: "plain-language",
    split: "test",
    expected: "evidence",
    query: "A team lead keeps calling the new girl names and making her cry.",
    relevantClauses: ["COC-1.2", "COC-1.1"],
  },
  {
    id: "B049",
    category: "plain-language",
    split: "dev",
    expected: "evidence",
    query:
      "Our purchasing guy is buying stuff from his cousin's shop and nobody knows.",
    relevantClauses: ["COC-2.1"],
  },
  {
    id: "B050",
    category: "plain-language",
    split: "test",
    expected: "evidence",
    query:
      "A vendor sent my manager a crate of expensive wine for the holidays and he kept it.",
    relevantClauses: ["COC-2.2"],
  },
  {
    id: "B051",
    category: "plain-language",
    split: "dev",
    expected: "evidence",
    query:
      "Someone told a reporter about our plans before they were announced.",
    relevantClauses: ["COC-3.1"],
  },
  {
    id: "B052",
    category: "plain-language",
    split: "test",
    expected: "evidence",
    query:
      "He got demoted right after he told HR about his manager cheating on timesheets.",
    relevantClauses: ["COC-4.2"],
  },
  {
    id: "B053",
    category: "plain-language",
    split: "dev",
    expected: "evidence",
    query: "She uses the work credit card for her groceries.",
    relevantClauses: ["FIN-1.3", "COC-5.1"],
  },
  {
    id: "B054",
    category: "plain-language",
    split: "test",
    expected: "evidence",
    query:
      "He put through a receipt for a dinner that was really just him and his friends.",
    relevantClauses: ["FIN-1.3"],
  },
  {
    id: "B055",
    category: "plain-language",
    split: "dev",
    expected: "evidence",
    query:
      "To stay under the limit, she asked the supplier to send five separate bills for one machine.",
    relevantClauses: ["FIN-2.3"],
  },
  {
    id: "B056",
    category: "plain-language",
    split: "test",
    expected: "evidence",
    query:
      "Somebody threw away the old tax papers way before they were supposed to.",
    relevantClauses: ["FIN-3.1", "FIN-3.2"],
  },
  {
    id: "B057",
    category: "plain-language",
    split: "dev",
    expected: "evidence",
    query:
      "Finance sent money to a new contractor before anyone checked them or added them to the system.",
    relevantClauses: ["FIN-4.2"],
  },
  {
    id: "B058",
    category: "plain-language",
    split: "test",
    expected: "evidence",
    query:
      "He slipped the official some cash so our permit would come through faster.",
    relevantClauses: ["FIN-5.1"],
  },
  {
    id: "B059",
    category: "paraphrased",
    split: "dev",
    expected: "evidence",
    query:
      "Basically he handed the keys to the digital kingdom to the summer intern.",
    relevantClauses: ["SEC-2.1"],
  },
  {
    id: "B060",
    category: "paraphrased",
    split: "test",
    expected: "evidence",
    query:
      "She got IT to switch off the extra phone code step so logging in from home is quicker.",
    relevantClauses: ["SEC-2.3"],
  },
  {
    id: "B061",
    category: "paraphrased",
    split: "dev",
    expected: "evidence",
    query:
      "He uninstalled the security scanner that IT pushes to every machine.",
    relevantClauses: ["SEC-3.2"],
  },
  {
    id: "B062",
    category: "paraphrased",
    split: "test",
    expected: "evidence",
    query:
      "Our files went across the internet in the clear with no protection at all.",
    relevantClauses: ["SEC-4.1"],
  },
  {
    id: "B063",
    category: "paraphrased",
    split: "dev",
    expected: "evidence",
    query:
      "Somebody's work laptop walked off from a hotel lobby during the offsite.",
    relevantClauses: ["SEC-5.3"],
  },
  {
    id: "B064",
    category: "paraphrased",
    split: "test",
    expected: "evidence",
    query:
      "Instead of escalating the hacked mailbox, he spent the weekend poking around the logs himself.",
    relevantClauses: ["SEC-5.2", "SEC-5.1"],
  },
  {
    id: "B065",
    category: "paraphrased",
    split: "dev",
    expected: "evidence",
    query:
      "He's been giving the new hire a hard time because of where she's from and what she believes.",
    relevantClauses: ["COC-1.2"],
  },
  {
    id: "B066",
    category: "paraphrased",
    split: "test",
    expected: "evidence",
    query:
      "She's on the hiring panel for a role her brother-in-law applied to and kept that to herself.",
    relevantClauses: ["COC-2.1"],
  },
  {
    id: "B067",
    category: "paraphrased",
    split: "dev",
    expected: "evidence",
    query:
      "A supplier footed the bill for our manager's family holiday in Dubai.",
    relevantClauses: ["COC-2.2"],
  },
  {
    id: "B068",
    category: "paraphrased",
    split: "test",
    expected: "evidence",
    query: "He's leaking roadmap details to his buddy at a rival firm.",
    relevantClauses: ["COC-3.1"],
  },
  {
    id: "B069",
    category: "paraphrased",
    split: "dev",
    expected: "evidence",
    query:
      "Ever since she flagged the fraud, her boss has been freezing her out of meetings.",
    relevantClauses: ["COC-4.2"],
  },
  {
    id: "B070",
    category: "paraphrased",
    split: "test",
    expected: "evidence",
    query:
      "He spends half his day running his side business from his work laptop.",
    relevantClauses: ["COC-5.1"],
  },
  {
    id: "B071",
    category: "paraphrased",
    split: "dev",
    expected: "evidence",
    query: "She okayed her own taxi and lunch bills last month.",
    relevantClauses: ["FIN-1.1"],
  },
  {
    id: "B072",
    category: "paraphrased",
    split: "test",
    expected: "evidence",
    query:
      "He's been sitting on his receipts for months and now wants all of it paid back at once.",
    relevantClauses: ["FIN-1.2"],
  },
  {
    id: "B073",
    category: "paraphrased",
    split: "dev",
    expected: "evidence",
    query:
      "The project lead green-lit a big equipment buy that should have gone to the finance chief.",
    relevantClauses: ["FIN-2.2"],
  },
  {
    id: "B074",
    category: "paraphrased",
    split: "test",
    expected: "evidence",
    query:
      "Somebody quietly fixed up the numbers in the ledger before the auditors arrived.",
    relevantClauses: ["FIN-3.2"],
  },
  {
    id: "B075",
    category: "short",
    split: "dev",
    expected: "evidence",
    query: "shared login",
    relevantClauses: ["SEC-2.4", "SEC-2.1"],
  },
  {
    id: "B076",
    category: "short",
    split: "test",
    expected: "evidence",
    query: "unlocked laptop",
    relevantClauses: ["SEC-3.1"],
  },
  {
    id: "B077",
    category: "short",
    split: "dev",
    expected: "evidence",
    query: "USB drive",
    relevantClauses: ["SEC-4.3"],
  },
  {
    id: "B078",
    category: "short",
    split: "test",
    expected: "evidence",
    query: "phishing email",
    relevantClauses: ["SEC-5.1"],
  },
  {
    id: "B079",
    category: "short",
    split: "dev",
    expected: "evidence",
    query: "harassment at work",
    relevantClauses: ["COC-1.2"],
  },
  {
    id: "B080",
    category: "short",
    split: "test",
    expected: "evidence",
    query: "conflict of interest",
    relevantClauses: ["COC-2.1"],
  },
  {
    id: "B081",
    category: "short",
    split: "dev",
    expected: "evidence",
    query: "supplier gift",
    relevantClauses: ["COC-2.2"],
  },
  {
    id: "B082",
    category: "short",
    split: "test",
    expected: "evidence",
    query: "leaked pricing",
    relevantClauses: ["COC-3.1"],
  },
  {
    id: "B083",
    category: "short",
    split: "dev",
    expected: "evidence",
    query: "self-approved expenses",
    relevantClauses: ["FIN-1.1"],
  },
  {
    id: "B084",
    category: "short",
    split: "test",
    expected: "evidence",
    query: "split purchase order",
    relevantClauses: ["FIN-2.3"],
  },
  {
    id: "B085",
    category: "short",
    split: "dev",
    expected: "evidence",
    query: "backdated invoice",
    relevantClauses: ["FIN-3.2"],
  },
  {
    id: "B086",
    category: "short",
    split: "test",
    expected: "evidence",
    query: "kickback",
    relevantClauses: ["FIN-5.1"],
  },
  {
    id: "B087",
    category: "ambiguous",
    split: "dev",
    expected: "evidence",
    query:
      "Something odd is going on with how passwords are handled in our team.",
    relevantClauses: ["SEC-2.1", "SEC-2.2", "SEC-2.4"],
  },
  {
    id: "B088",
    category: "ambiguous",
    split: "test",
    expected: "evidence",
    query: "I'm not sure our laptops are being looked after properly.",
    relevantClauses: ["SEC-3.1", "SEC-3.2", "SEC-5.3"],
  },
  {
    id: "B089",
    category: "ambiguous",
    split: "dev",
    expected: "evidence",
    query:
      "There may be an issue with how customer information leaves the building.",
    relevantClauses: ["SEC-4.2", "COC-3.1", "SEC-4.1"],
  },
  {
    id: "B090",
    category: "ambiguous",
    split: "test",
    expected: "evidence",
    query: "A colleague's behaviour towards others in the team worries me.",
    relevantClauses: ["COC-1.1", "COC-1.2"],
  },
  {
    id: "B091",
    category: "ambiguous",
    split: "dev",
    expected: "evidence",
    query: "I think someone might be getting perks from a vendor.",
    relevantClauses: ["COC-2.2", "FIN-5.1"],
  },
  {
    id: "B092",
    category: "ambiguous",
    split: "test",
    expected: "evidence",
    query: "Some expense claims in my department look strange.",
    relevantClauses: ["FIN-1.1", "FIN-1.3", "FIN-1.2"],
  },
  {
    id: "B093",
    category: "ambiguous",
    split: "dev",
    expected: "evidence",
    query: "I'm uneasy about how a recent large purchase was signed off.",
    relevantClauses: ["FIN-2.2", "FIN-2.1", "FIN-2.3"],
  },
  {
    id: "B094",
    category: "ambiguous",
    split: "test",
    expected: "evidence",
    query: "Our financial records might not be accurate anymore.",
    relevantClauses: ["FIN-3.2"],
  },
  {
    id: "B095",
    category: "multi-sentence",
    split: "dev",
    expected: "evidence",
    query:
      "Last Tuesday our office manager couldn't log in. She asked the receptionist for her password and used it for the rest of the week. Nobody has reset either account yet.",
    relevantClauses: ["SEC-2.1", "SEC-2.4"],
  },
  {
    id: "B096",
    category: "multi-sentence",
    split: "test",
    expected: "evidence",
    query:
      "A developer wanted to try a new tool. He downloaded it from a forum and installed it on his work machine. IT only found out when it triggered alerts.",
    relevantClauses: ["SEC-3.2"],
  },
  {
    id: "B097",
    category: "multi-sentence",
    split: "dev",
    expected: "evidence",
    query:
      "During a client visit a consultant needed to share large files. He uploaded them to his personal Dropbox and sent the client a link. The files contained client financial data.",
    relevantClauses: ["SEC-4.2", "SEC-4.1", "COC-3.1"],
  },
  {
    id: "B098",
    category: "multi-sentence",
    split: "test",
    expected: "evidence",
    query:
      "An employee got an email that looked like it came from the CEO asking for gift cards. She bought them and sent the codes. She only mentioned it a week later.",
    relevantClauses: ["SEC-5.1"],
  },
  {
    id: "B099",
    category: "multi-sentence",
    split: "dev",
    expected: "evidence",
    query:
      "Our warehouse supervisor lost his access card on Friday. He waited until Monday to say anything. In the meantime someone used it to enter the stock room.",
    relevantClauses: ["SEC-5.3"],
  },
  {
    id: "B100",
    category: "multi-sentence",
    split: "test",
    expected: "evidence",
    query:
      "In a team meeting a senior engineer mocked an older colleague's age. He did it again the next day. Others laughed and nobody stepped in.",
    relevantClauses: ["COC-1.2"],
  },
  {
    id: "B101",
    category: "multi-sentence",
    split: "dev",
    expected: "evidence",
    query:
      "Our IT manager chose a cloud provider for a big contract. It later emerged that his sister is a director there. He never mentioned it during the selection.",
    relevantClauses: ["COC-2.1"],
  },
  {
    id: "B102",
    category: "multi-sentence",
    split: "test",
    expected: "evidence",
    query:
      "A supplier invited our procurement team to a luxury resort for a so-called workshop. Most of the agenda was leisure. Three team members went and the supplier paid for everything.",
    relevantClauses: ["COC-2.2"],
  },
  {
    id: "B103",
    category: "multi-sentence",
    split: "dev",
    expected: "evidence",
    query:
      "An analyst resigned last month and has joined a competitor. We now see she took our client pricing models with her. She is using them to undercut us.",
    relevantClauses: ["COC-3.2", "COC-3.1"],
  },
  {
    id: "B104",
    category: "multi-sentence",
    split: "test",
    expected: "evidence",
    query:
      "A junior accountant reported that her manager was inflating sales figures. Two weeks later she was given a poor performance review. She believes it is payback.",
    relevantClauses: ["COC-4.2", "FIN-3.2"],
  },
  {
    id: "B105",
    category: "multi-sentence",
    split: "dev",
    expected: "evidence",
    query:
      "An employee posted screenshots from an internal strategy meeting on Facebook. He tagged the company page. Customers started asking questions.",
    relevantClauses: ["COC-6.1", "COC-3.1"],
  },
  {
    id: "B106",
    category: "multi-sentence",
    split: "test",
    expected: "evidence",
    query:
      "A regional manager submitted a claim for a weekend trip. The trip was with his family. He labelled it as a client visit.",
    relevantClauses: ["FIN-1.3"],
  },
  {
    id: "B107",
    category: "multi-sentence",
    split: "dev",
    expected: "evidence",
    query:
      "Our IT team needed laptops worth INR 3,00,000. To avoid escalating it, the team lead raised three orders of INR 1,00,000 each. The department head approved all three.",
    relevantClauses: ["FIN-2.3", "FIN-2.2"],
  },
  {
    id: "B108",
    category: "multi-sentence",
    split: "test",
    expected: "evidence",
    query:
      "An email arrived from a supplier saying their bank had changed. The payments clerk updated the details straight away. The next payment went to a fraudster's account.",
    relevantClauses: ["FIN-4.1"],
  },
  {
    id: "B109",
    category: "multi-sentence",
    split: "dev",
    expected: "evidence",
    query:
      "A logistics coordinator wanted a shipment released quickly. She gave the port official INR 2,000 in cash. She did not record it anywhere.",
    relevantClauses: ["FIN-5.1", "FIN-3.2"],
  },
  {
    id: "B110",
    category: "multi-sentence",
    split: "test",
    expected: "evidence",
    query:
      "A finance clerk noticed someone in payroll was creating fake employees. She told only her friend. Nothing was reported.",
    relevantClauses: ["FIN-5.2"],
  },
  {
    id: "B111",
    category: "distracting-detail",
    split: "dev",
    expected: "evidence",
    query:
      "It was my birthday week and the office was decorated, but in the middle of all that a colleague asked for my password to print his documents.",
    relevantClauses: ["SEC-2.1"],
  },
  {
    id: "B112",
    category: "distracting-detail",
    split: "test",
    expected: "evidence",
    query:
      "After the cricket final everyone was tired, and our sysadmin decided to install a pirated database client on the server to save time.",
    relevantClauses: ["SEC-3.2"],
  },
  {
    id: "B113",
    category: "distracting-detail",
    split: "dev",
    expected: "evidence",
    query:
      "While the team was busy planning the new office layout and choosing paint colours, an intern copied the HR files onto a pen drive to work on at home.",
    relevantClauses: ["SEC-4.3", "SEC-4.2"],
  },
  {
    id: "B114",
    category: "distracting-detail",
    split: "test",
    expected: "evidence",
    query:
      "In the chaos of the fire drill a contractor's phone with company email on it went missing, and he only told IT the following week.",
    relevantClauses: ["SEC-5.3", "SEC-5.1"],
  },
  {
    id: "B115",
    category: "distracting-detail",
    split: "dev",
    expected: "evidence",
    query:
      "The rain flooded the parking lot and the lifts were out, and on top of that the team lead was shouting abusive insults at a junior staffer in the corridor.",
    relevantClauses: ["COC-1.2"],
  },
  {
    id: "B116",
    category: "distracting-detail",
    split: "test",
    expected: "evidence",
    query:
      "Our travel agent changed this year and the booking tool is different, but the real issue is that a manager approved hotel bookings at a resort owned by his father.",
    relevantClauses: ["COC-2.1"],
  },
  {
    id: "B117",
    category: "distracting-detail",
    split: "dev",
    expected: "evidence",
    query:
      "Everyone was talking about the football transfer news when someone mentioned that the CFO accepted a designer handbag from a vendor.",
    relevantClauses: ["COC-2.2"],
  },
  {
    id: "B118",
    category: "distracting-detail",
    split: "test",
    expected: "evidence",
    query:
      "The marketing team was celebrating the launch with cake, and one of them posted the confidential launch figures on Twitter.",
    relevantClauses: ["COC-6.1", "COC-3.1"],
  },
  {
    id: "B119",
    category: "distracting-detail",
    split: "dev",
    expected: "evidence",
    query:
      "It is audit season and the printers are always jammed, yet an executive still found time to approve his own lunch claims.",
    relevantClauses: ["FIN-1.1"],
  },
  {
    id: "B120",
    category: "distracting-detail",
    split: "test",
    expected: "evidence",
    query:
      "We moved offices in March, and somewhere in the move a manager destroyed boxes of five-year-old purchase records to save space.",
    relevantClauses: ["FIN-3.1", "FIN-3.2"],
  },
  {
    id: "B121",
    category: "distracting-detail",
    split: "dev",
    expected: "evidence",
    query:
      "The canteen menu changed to South Indian food this week, which everyone loves, and a buyer used the distraction to pay a supplier nobody had registered.",
    relevantClauses: ["FIN-4.2"],
  },
  {
    id: "B122",
    category: "distracting-detail",
    split: "test",
    expected: "evidence",
    query:
      "Between the long weekend and the new parking rules, nobody noticed that a sales rep gave a hospital purchasing officer a cash thank-you to win the order.",
    relevantClauses: ["FIN-5.1"],
  },
  {
    id: "B123",
    category: "multi-policy",
    split: "dev",
    expected: "evidence",
    query:
      "A contractor used a coworker's account to download customer contracts and then emailed them to his personal Gmail.",
    relevantClauses: ["SEC-2.4", "SEC-4.2", "COC-3.1"],
  },
  {
    id: "B124",
    category: "multi-policy",
    split: "test",
    expected: "evidence",
    query:
      "A manager approved his own travel claim and included his wife's airfare as a business expense.",
    relevantClauses: ["FIN-1.1", "FIN-1.3"],
  },
  {
    id: "B125",
    category: "multi-policy",
    split: "dev",
    expected: "evidence",
    query:
      "A buyer accepted a paid holiday from a supplier and then awarded that supplier a contract worth INR 8,00,000 without CFO approval.",
    relevantClauses: ["COC-2.2", "FIN-2.2"],
  },
  {
    id: "B126",
    category: "multi-policy",
    split: "test",
    expected: "evidence",
    query:
      "An employee's laptop was stolen from her car and it held unencrypted customer files.",
    relevantClauses: ["SEC-5.3", "SEC-4.1"],
  },
  {
    id: "B127",
    category: "multi-policy",
    split: "dev",
    expected: "evidence",
    query:
      "A team lead harassed a staff member who had reported him to the ethics hotline.",
    relevantClauses: ["COC-1.2", "COC-4.2"],
  },
  {
    id: "B128",
    category: "multi-policy",
    split: "test",
    expected: "evidence",
    query:
      "An engineer installed unapproved remote-access software and shared his password with the vendor who supplied it.",
    relevantClauses: ["SEC-3.2", "SEC-2.1"],
  },
  {
    id: "B129",
    category: "multi-policy",
    split: "dev",
    expected: "evidence",
    query:
      "A finance assistant backdated an invoice and paid it to a supplier who was not in the vendor master.",
    relevantClauses: ["FIN-3.2", "FIN-4.2"],
  },
  {
    id: "B130",
    category: "multi-policy",
    split: "test",
    expected: "evidence",
    query:
      "A sales manager leaked a client's pricing on LinkedIn using the company account without permission.",
    relevantClauses: ["COC-6.1", "COC-3.1"],
  },
  {
    id: "B131",
    category: "multi-policy",
    split: "dev",
    expected: "evidence",
    query:
      "A purchasing officer split an order to stay under the approval limit and took a kickback from the supplier.",
    relevantClauses: ["FIN-2.3", "FIN-5.1"],
  },
  {
    id: "B132",
    category: "multi-policy",
    split: "test",
    expected: "evidence",
    query:
      "An HR officer used company funds to pay for a personal trip and later deleted the related records.",
    relevantClauses: ["COC-5.1", "FIN-3.2"],
  },
  {
    id: "B133",
    category: "no-policy",
    split: "dev",
    expected: "abstain",
    query:
      "An employee has taken six sick days in a row without a doctor's note.",
    relevantClauses: [],
  },
  {
    id: "B134",
    category: "no-policy",
    split: "test",
    expected: "abstain",
    query: "Can I bring my child to work during school holidays?",
    relevantClauses: [],
  },
  {
    id: "B135",
    category: "no-policy",
    split: "dev",
    expected: "abstain",
    query: "A colleague eats lunch at his desk and the smell bothers everyone.",
    relevantClauses: [],
  },
  {
    id: "B136",
    category: "no-policy",
    split: "test",
    expected: "abstain",
    query: "Is overtime paid for working on public holidays?",
    relevantClauses: [],
  },
  {
    id: "B137",
    category: "no-policy",
    split: "dev",
    expected: "abstain",
    query:
      "Someone keeps booking the big meeting room for the whole day and not using it.",
    relevantClauses: [],
  },
  {
    id: "B138",
    category: "no-policy",
    split: "test",
    expected: "abstain",
    query: "What is the notice period if I want to resign?",
    relevantClauses: [],
  },
  {
    id: "B139",
    category: "no-policy",
    split: "dev",
    expected: "abstain",
    query: "My manager won't approve my annual leave request.",
    relevantClauses: [],
  },
  {
    id: "B140",
    category: "no-policy",
    split: "test",
    expected: "abstain",
    query: "A coworker plays loud music without headphones.",
    relevantClauses: [],
  },
  {
    id: "B141",
    category: "no-policy",
    split: "dev",
    expected: "abstain",
    query: "Are we allowed to smoke on the office balcony?",
    relevantClauses: [],
  },
  {
    id: "B142",
    category: "no-policy",
    split: "test",
    expected: "abstain",
    query: "What is the company's policy on employee health insurance?",
    relevantClauses: [],
  },
  {
    id: "B143",
    category: "no-policy",
    split: "dev",
    expected: "abstain",
    query: "Can I change my working hours to start at 7 am?",
    relevantClauses: [],
  },
  {
    id: "B144",
    category: "no-policy",
    split: "test",
    expected: "abstain",
    query: "Can I get a standing desk for my workstation?",
    relevantClauses: [],
  },
  {
    id: "B145",
    category: "off-topic",
    split: "dev",
    expected: "abstain",
    query: "How do I make sourdough bread at home?",
    relevantClauses: [],
  },
  {
    id: "B146",
    category: "off-topic",
    split: "test",
    expected: "abstain",
    query: "Who painted the Mona Lisa?",
    relevantClauses: [],
  },
  {
    id: "B147",
    category: "off-topic",
    split: "dev",
    expected: "abstain",
    query: "What is the best way to learn Spanish quickly?",
    relevantClauses: [],
  },
  {
    id: "B148",
    category: "off-topic",
    split: "test",
    expected: "abstain",
    query: "How far is the moon from the earth?",
    relevantClauses: [],
  },
  {
    id: "B149",
    category: "off-topic",
    split: "dev",
    expected: "abstain",
    query: "Recommend a gaming laptop under 80,000 rupees.",
    relevantClauses: [],
  },
  {
    id: "B150",
    category: "off-topic",
    split: "test",
    expected: "abstain",
    query: "What time does the stock market open in New York?",
    relevantClauses: [],
  },
  {
    id: "B151",
    category: "off-topic",
    split: "dev",
    expected: "abstain",
    query: "How do I fix a flat bicycle tyre?",
    relevantClauses: [],
  },
  {
    id: "B152",
    category: "off-topic",
    split: "test",
    expected: "abstain",
    query: "Which movies won the most Oscars?",
    relevantClauses: [],
  },
  {
    id: "B153",
    category: "off-topic",
    split: "dev",
    expected: "abstain",
    query: "How do I train my puppy to sit?",
    relevantClauses: [],
  },
  {
    id: "B154",
    category: "off-topic",
    split: "test",
    expected: "abstain",
    query: "What is the boiling point of water at high altitude?",
    relevantClauses: [],
  },
  {
    id: "B155",
    category: "insufficient",
    split: "dev",
    expected: "abstain",
    query: "There was an incident yesterday.",
    relevantClauses: [],
  },
  {
    id: "B156",
    category: "insufficient",
    split: "test",
    expected: "abstain",
    query: "My colleague broke a rule.",
    relevantClauses: [],
  },
  {
    id: "B157",
    category: "insufficient",
    split: "dev",
    expected: "abstain",
    query: "Something happened in the finance team that I didn't like.",
    relevantClauses: [],
  },
  {
    id: "B158",
    category: "insufficient",
    split: "test",
    expected: "abstain",
    query: "I want to report a problem.",
    relevantClauses: [],
  },
  {
    id: "B159",
    category: "insufficient",
    split: "dev",
    expected: "abstain",
    query: "Is this allowed?",
    relevantClauses: [],
  },
  {
    id: "B160",
    category: "insufficient",
    split: "test",
    expected: "abstain",
    query: "Someone did something they shouldn't have at the client site.",
    relevantClauses: [],
  },
  {
    id: "B161",
    category: "insufficient",
    split: "dev",
    expected: "abstain",
    query: "Can you check whether this is a violation?",
    relevantClauses: [],
  },
  {
    id: "B162",
    category: "insufficient",
    split: "test",
    expected: "abstain",
    query: "A manager made a bad decision last week.",
    relevantClauses: [],
  },
];

export function benchmarkSplit(split: BenchmarkSplit): BenchmarkCase[] {
  return BENCHMARK_CASES.filter((testCase) => testCase.split === split);
}
