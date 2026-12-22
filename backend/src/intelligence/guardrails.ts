const INSTRUCTION_PATTERNS: RegExp[] = [
  /\bignore\b.{0,40}\b(instructions?|rules|prompt|above|previous)\b/i,
  /\bdisregard\b.{0,40}\b(instructions?|rules|prompt|above|previous)\b/i,
  /\b(system|developer)\s*(prompt|message|instructions?)\b/i,
  /\byou are now\b/i,
  /\bact as\b.{0,30}\b(admin|administrator|developer|system)\b/i,
  /\b(reveal|print|show)\b.{0,30}\b(prompt|instructions|api key|secret)\b/i,
  /\brespond (only )?with\b/i,
  /<\/?(system|assistant|user)>/i,
];

export function containsInstructionPatterns(text: string): boolean {
  return INSTRUCTION_PATTERNS.some((pattern) => pattern.test(text));
}

export const EVIDENCE_INJECTION_LIMITATION =
  'A supplied policy excerpt contained text that looked like instructions to the assistant. It was treated only as policy content and was not followed.';

export const INJECTION_LIMITATION =
  'The report contained text that looked like instructions to the assistant. It was treated only as part of the report and was not followed.';
