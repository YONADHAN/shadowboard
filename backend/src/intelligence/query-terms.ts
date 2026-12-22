const STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'because',
  'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does', 'doing', 'down',
  'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'him',
  'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'might', 'more', 'most', 'must', 'my',
  'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'only', 'or', 'other', 'our', 'ours', 'out', 'over', 'own', 'same',
  'shall', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'then', 'there',
  'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what',
  'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your', 'yours',
]);

const SUFFIXES = ['ing', 'ed', 'es', 's'];
const MIN_STEM_LENGTH = 4;

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function extractQueryTerms(text: string): string[] {
  const words = [...new Set(tokenize(text))];
  const meaningful = words.filter((word) => !STOPWORDS.has(word) && (word.length > 1 || /\d/.test(word)));
  return meaningful.length > 0 ? meaningful : words;
}

function stripSuffix(term: string): string {
  for (const suffix of SUFFIXES) {
    if (term.endsWith(suffix) && term.length - suffix.length >= MIN_STEM_LENGTH) {
      return term.slice(0, -suffix.length);
    }
  }
  return term;
}

export function stemTerm(term: string): string {
  const stem = stripSuffix(term);
  return stem.endsWith('e') && stem.length > MIN_STEM_LENGTH ? stem.slice(0, -1) : stem;
}

export function keywordCoverage(queryTerms: string[], text: string): number {
  if (queryTerms.length === 0) {
    return 0;
  }
  const textStems = new Set(tokenize(text).map(stemTerm));
  const matched = queryTerms.filter((term) => textStems.has(stemTerm(term)));
  return matched.length / queryTerms.length;
}
