const MAX_HEADING_LENGTH = 100;
const MAX_HEADING_WORDS = 12;

const NAMED_HEADING = /^(?:section|part|chapter|article|appendix|schedule)\s+(?:\d+|[IVXLC]+|[A-Z])(?=[\s.:]|$)/i;
const NAMED_HEADING_IDENTIFIER = /^\S+\s+(?:\d+|[IVXLC]+|[A-Z])(?=[\s.:]|$)/;
const NUMBERED_HEADING = /^\d{1,2}\.?\s+[A-Z].*$/;
const PREFIXED_CLAUSE = /^([A-Z]{2,10}-\d+(?:\.\d+)*)(?=[\s.:)]|$)/;
const DOTTED_CLAUSE = /^(\d+\.\d+(?:\.\d+)*)(?=[\s.:)]|$)/;
const NAMED_CLAUSE = /^((?:clause|§)\s*\d+(?:\.\d+)*)(?=[\s.:)]|$)/i;
const BULLET = /^([-*•▪◦●‣∙–]|\(?[a-z0-9]{1,3}\)|[a-z]\.)\s+/;

function wordCount(line: string): number {
  return line.split(/\s+/).filter(Boolean).length;
}

function isShortTitle(line: string): boolean {
  return line.length <= MAX_HEADING_LENGTH && wordCount(line) <= MAX_HEADING_WORDS && !/[.;,]$/.test(line);
}

function isUpperCaseTitle(line: string): boolean {
  const letters = line.replace(/[^A-Za-z]/g, '');
  return letters.length >= 3 && letters === letters.toUpperCase() && isShortTitle(line);
}

export function matchClauseIdentifier(line: string): string | null {
  const match = PREFIXED_CLAUSE.exec(line) ?? DOTTED_CLAUSE.exec(line) ?? NAMED_CLAUSE.exec(line);
  return match?.[1] ?? null;
}

export function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || matchClauseIdentifier(trimmed)) {
    return false;
  }
  if (NAMED_HEADING.test(trimmed) && NAMED_HEADING_IDENTIFIER.test(trimmed)) {
    return trimmed.length <= MAX_HEADING_LENGTH && wordCount(trimmed) <= MAX_HEADING_WORDS;
  }
  if (NUMBERED_HEADING.test(trimmed)) {
    return isShortTitle(trimmed);
  }
  return isUpperCaseTitle(trimmed);
}

export function isBulletLine(line: string): boolean {
  return BULLET.test(line.trim());
}

export function startsNewBlock(line: string): boolean {
  return isHeadingLine(line) || matchClauseIdentifier(line.trim()) !== null || isBulletLine(line);
}
