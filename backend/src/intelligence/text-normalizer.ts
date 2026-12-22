import { isHeadingLine, startsNewBlock } from './text-structure.js';

export interface PageText {
  pageNumber: number;
  text: string;
}

export interface NormalizedPage {
  pageNumber: number;
  rawText: string;
  normalizedText: string;
}

export interface NormalizedDocument {
  pages: NormalizedPage[];
  removedRepeatedLines: string[];
}

const EDGE_LINE_COUNT = 2;
const MIN_PAGES_FOR_REPEATED_LINES = 3;
const REPEATED_LINE_PAGE_RATIO = 0.5;

const LIGATURES: Record<string, string> = {
  '\uFB00': 'ff',
  '\uFB01': 'fi',
  '\uFB02': 'fl',
  '\uFB03': 'ffi',
  '\uFB04': 'ffl',
  '\uFB05': 'st',
  '\uFB06': 'st',
};

const PAGE_NUMBER_LINE = /^(?:page\s+)?[-–(]?\s*\d{1,4}\s*[-–)]?(?:\s*(?:of|\/)\s*\d{1,4})?$/i;

function cleanCharacters(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\uFB00-\uFB06]/g, (ligature) => LIGATURES[ligature] ?? ligature)
    .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/[\t\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '');
}

function splitCleanLines(text: string): string[] {
  return cleanCharacters(text)
    .split('\n')
    .map((line) => line.replace(/ {2,}/g, ' ').trim());
}

function repeatedLineKey(line: string): string | null {
  if (/^[a-z]/.test(line)) {
    return null;
  }
  if (startsNewBlock(line)) {
    return `exact:${line.toLowerCase()}`;
  }
  return line.toLowerCase().replace(/\d+/g, '#');
}

function edgeLineIndexes(lines: string[]): number[] {
  const nonEmpty = lines.map((line, index) => (line ? index : -1)).filter((index) => index >= 0);
  const edges = new Set([...nonEmpty.slice(0, EDGE_LINE_COUNT), ...nonEmpty.slice(-EDGE_LINE_COUNT)]);
  return [...edges];
}

function findRepeatedEdgeLines(pages: string[][]): Set<string> {
  const repeated = new Set<string>();
  if (pages.length < MIN_PAGES_FOR_REPEATED_LINES) {
    return repeated;
  }
  const pageCounts = new Map<string, number>();
  for (const lines of pages) {
    const edgeIndexes = new Set(edgeLineIndexes(lines));
    const keys = new Set<string>();
    for (const [index, line] of lines.entries()) {
      const key = edgeIndexes.has(index) ? repeatedLineKey(line) : null;
      if (key !== null) {
        keys.add(key);
      }
    }
    for (const key of keys) {
      pageCounts.set(key, (pageCounts.get(key) ?? 0) + 1);
    }
  }
  const threshold = Math.max(MIN_PAGES_FOR_REPEATED_LINES, Math.ceil(pages.length * REPEATED_LINE_PAGE_RATIO));
  for (const [key, count] of pageCounts) {
    if (count >= threshold) {
      repeated.add(key);
    }
  }
  return repeated;
}

function removeEdgeNoise(lines: string[], repeatedKeys: Set<string>, removed: Set<string>): string[] {
  const edgeIndexes = new Set(edgeLineIndexes(lines));
  return lines.filter((line, index) => {
    if (!edgeIndexes.has(index)) {
      return true;
    }
    const key = repeatedLineKey(line);
    if (key !== null && repeatedKeys.has(key)) {
      removed.add(line);
      return false;
    }
    return !PAGE_NUMBER_LINE.test(line);
  });
}

function shouldJoin(previous: string, next: string): boolean {
  if (!previous || !next || isHeadingLine(previous) || startsNewBlock(next)) {
    return false;
  }
  return /^[a-z]/.test(next) || /,$/.test(previous);
}

function joinWrappedLines(lines: string[]): string[] {
  const joined: string[] = [];
  for (const line of lines) {
    const previous = joined.at(-1);
    if (previous !== undefined && shouldJoin(previous, line)) {
      const hyphenated = /[A-Za-z]-$/.test(previous) && /^[a-z]/.test(line);
      joined[joined.length - 1] = hyphenated ? `${previous.slice(0, -1)}${line}` : `${previous} ${line}`;
    } else {
      joined.push(line);
    }
  }
  return joined;
}

function collapseBlankLines(lines: string[]): string {
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizePageText(text: string): string {
  return collapseBlankLines(joinWrappedLines(splitCleanLines(text)));
}

export function normalizeDocument(pages: PageText[]): NormalizedDocument {
  const cleanedPages = pages.map((page) => splitCleanLines(page.text));
  const repeatedKeys = findRepeatedEdgeLines(cleanedPages);
  const removed = new Set<string>();
  const normalizedPages = pages.map((page, index) => ({
    pageNumber: page.pageNumber,
    rawText: page.text,
    normalizedText: collapseBlankLines(joinWrappedLines(removeEdgeNoise(cleanedPages[index] ?? [], repeatedKeys, removed))),
  }));
  return { pages: normalizedPages, removedRepeatedLines: [...removed] };
}
