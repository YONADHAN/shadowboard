export interface ConceptEntry {
  concept: string;
  patterns: RegExp[];
  searchTerms: string;
}

export const CONCEPT_LEXICON: ConceptEntry[] = [
  {
    concept: 'credentials',
    patterns: [/\blog-?\s?ins?\b/, /\bcredentials?\b/, /\bpasswords?\b/, /\bpasscodes?\b/, /\bpins?\b/],
    searchTerms: 'password login credentials',
  },
  {
    concept: 'account',
    patterns: [/\baccounts?\b/, /\busernames?\b/],
    searchTerms: 'individual account',
  },
  {
    concept: 'multi-factor',
    patterns: [/\bmulti-?\s?factor\b/],
    searchTerms: 'multi-factor authentication',
  },
  {
    concept: 'device',
    patterns: [/\blaptops?\b/, /\bphones?\b/, /\btablets?\b/],
    searchTerms: 'company laptop device',
  },
  {
    concept: 'security-software',
    patterns: [/\banti-?\s?virus\b/, /\bendpoint protection\b/],
    searchTerms: 'antivirus endpoint protection',
  },
  {
    concept: 'software',
    patterns: [/\binstall(ed|s|ing)?\b/, /\bsoftware\b/],
    searchTerms: 'install unapproved software',
  },
  {
    concept: 'personal-storage',
    patterns: [/\bgmail\b/, /\bgoogle drive\b/, /\bpersonal (e-?mail|cloud|drive)\b/, /\bdropbox\b/, /\bicloud\b/, /\bonedrive\b/],
    searchTerms: 'personal email personal cloud storage',
  },
  {
    concept: 'removable-media',
    patterns: [/\busb\b/, /\b(pen|thumb|flash|external) drives?\b/],
    searchTerms: 'removable storage usb drives',
  },
  {
    concept: 'encryption',
    patterns: [/\bencrypt(ed|ion)?\b/],
    searchTerms: 'encrypted confidential data',
  },
  {
    concept: 'security-incident',
    patterns: [/\bphishing\b/, /\bmalware\b/, /\bsuspicious (e-?mail|link)s?\b/],
    searchTerms: 'security incident phishing malware',
  },
  {
    concept: 'loss',
    patterns: [/\blost\b/, /\bstolen\b/, /\bmisplaced\b/, /\btheft\b/],
    searchTerms: 'lost stolen',
  },
  {
    concept: 'access-card',
    patterns: [/\baccess cards?\b/],
    searchTerms: 'access cards',
  },
  {
    concept: 'mistreatment',
    patterns: [/\bharass\w*/, /\bbull(y|ied|ying)\b/, /\binsult\w*/, /\bjokes?\b/, /\bmock\w*/, /\bhumiliat\w*/, /\bslurs?\b/, /\bthreaten\w*/],
    searchTerms: 'harassment bullying dignity respect',
  },
  {
    concept: 'protected-attribute',
    patterns: [/\breligio\w*/, /\bcaste\b/, /\bgender\b/, /\bdisabilit\w*/, /\bage\b/],
    searchTerms: 'discrimination',
  },
  {
    concept: 'related-party',
    patterns: [/\b(brother|sister|wife|husband|spouse|cousin|relative)\b/, /\bowned by\b/, /\bfamily business\b/],
    searchTerms: 'family interest conflict disclose',
  },
  {
    concept: 'gift',
    patterns: [/\bgifts?\b/, /\bwatch\b/, /\bhampers?\b/, /\bhospitality\b/],
    searchTerms: 'gifts hospitality',
  },
  {
    concept: 'improper-payment',
    patterns: [/\bbrib\w*/, /\bkickbacks?\b/, /\bfacilitation\b/, /\bunder the table\b/],
    searchTerms: 'bribes kickbacks payments',
  },
  {
    concept: 'confidential',
    patterns: [/\bconfidential\w*/, /\bpricing\b/, /\bcustomer (data|database|list)\b/, /\bunreleased\b/, /\bsource code\b/, /\bstrategy\b/],
    searchTerms: 'confidential company information',
  },
  {
    concept: 'social-media',
    patterns: [/\blinkedin\b/, /\bfacebook\b/, /\bsocial media\b/],
    searchTerms: 'social media',
  },
  {
    concept: 'reporting',
    patterns: [/\bcomplain\w*/, /\bwhistle-?\s?blow\w*/, /\bhotline\b/, /\bethics\b/],
    searchTerms: 'report misconduct',
  },
  {
    concept: 'retaliation',
    patterns: [/\bretaliat\w*/, /\bbad reviews?\b/, /\bpunish\w*/],
    searchTerms: 'retaliation',
  },
  {
    concept: 'expense',
    patterns: [/\bexpenses?\b/, /\breimburse\w*/, /\bclaim(s|ed)?\b/, /\btravel costs?\b/],
    searchTerms: 'expense claims',
  },
  {
    concept: 'records',
    patterns: [/\breceipts?\b/, /\binvoices?\b/, /\brecords?\b/],
    searchTerms: 'receipts invoices financial records',
  },
  {
    concept: 'tampering',
    patterns: [/\bbackdat\w*/, /\balter\w*/, /\bchanged the dates?\b/, /\bfalsif\w*/, /\bdestroy\w*/, /\btamper\w*/],
    searchTerms: 'altered backdated destroyed',
  },
  {
    concept: 'approval',
    patterns: [/\bapprov\w*/, /\bsigned off\b/, /\bsign off\b/],
    searchTerms: 'approved approval',
  },
  {
    concept: 'purchase',
    patterns: [/\bpurchas\w*/, /\borders?\b/],
    searchTerms: 'purchases approval limits',
  },
  {
    concept: 'senior-finance',
    patterns: [/\bcfo\b/, /\bchief financial\b/],
    searchTerms: 'chief financial officer',
  },
  {
    concept: 'bank-details',
    patterns: [/\bbank (details|accounts?)\b/, /\baccount numbers?\b/],
    searchTerms: 'supplier bank account details',
  },
  {
    concept: 'supplier',
    patterns: [/\bvendors?\b/, /\bsuppliers?\b/],
    searchTerms: 'suppliers vendor',
  },
  {
    concept: 'company-funds',
    patterns: [/\b(company|corporate) (money|funds)\b/, /\bpetty cash\b/],
    searchTerms: 'company funds business purposes',
  },
  {
    concept: 'fraud',
    patterns: [/\bfraud\w*/, /\bembezzl\w*/],
    searchTerms: 'financial fraud',
  },
];
