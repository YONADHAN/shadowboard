import { CONCEPT_LEXICON } from './concept-lexicon.js';
import { tokenize } from './query-terms.js';

export const EXPANSION_MODES = ['off', 'expanded', 'multi'] as const;
export type ExpansionMode = (typeof EXPANSION_MODES)[number];

export type QueryVariantSource = 'original' | 'expanded' | 'concepts';

export interface QueryVariant {
  text: string;
  source: QueryVariantSource;
}

export interface QueryPlan {
  original: string;
  mode: ExpansionMode;
  concepts: string[];
  variants: QueryVariant[];
}

export interface UnderstandingOptions {
  mode: ExpansionMode;
}

export const QUERY_UNDERSTANDING_LIMITS = {
  MIN_CONCEPTS: 2,
  MAX_CONCEPTS: 6,
  MAX_VARIANT_TERMS: 24,
  MAX_ANALYSED_LENGTH: 4000,
} as const;

export function matchConcepts(text: string): string[] {
  const normalized = text.slice(0, QUERY_UNDERSTANDING_LIMITS.MAX_ANALYSED_LENGTH).toLowerCase().replace(/\s+/g, ' ');
  return CONCEPT_LEXICON.filter((entry) => entry.patterns.some((pattern) => pattern.test(normalized)))
    .slice(0, QUERY_UNDERSTANDING_LIMITS.MAX_CONCEPTS)
    .map((entry) => entry.concept);
}

function conceptSearchText(concepts: string[]): string {
  const words: string[] = [];
  for (const entry of CONCEPT_LEXICON) {
    if (!concepts.includes(entry.concept)) {
      continue;
    }
    for (const word of tokenize(entry.searchTerms)) {
      if (!words.includes(word)) {
        words.push(word);
      }
    }
  }
  return words.slice(0, QUERY_UNDERSTANDING_LIMITS.MAX_VARIANT_TERMS).join(' ');
}

export function understandQuery(query: string, options: UnderstandingOptions): QueryPlan {
  const original = typeof query === 'string' ? query.replace(/\s+/g, ' ').trim() : '';
  if (!original) {
    return { original, mode: options.mode, concepts: [], variants: [] };
  }
  const originalVariant: QueryVariant = { text: original, source: 'original' };
  if (options.mode === 'off') {
    return { original, mode: options.mode, concepts: [], variants: [originalVariant] };
  }
  const matched = matchConcepts(original);
  const concepts = matched.length >= QUERY_UNDERSTANDING_LIMITS.MIN_CONCEPTS ? matched : [];
  const conceptText = concepts.length > 0 ? conceptSearchText(concepts) : '';

  if (options.mode === 'expanded') {
    const variants: QueryVariant[] = conceptText ? [{ text: `${original} ${conceptText}`, source: 'expanded' }] : [originalVariant];
    return { original, mode: options.mode, concepts, variants };
  }

  const variants: QueryVariant[] = [originalVariant];
  if (conceptText) {
    variants.push({ text: conceptText, source: 'concepts' });
  }
  return { original, mode: options.mode, concepts, variants };
}
