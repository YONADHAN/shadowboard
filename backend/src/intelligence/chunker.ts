import { CHUNKING } from '../config/constants.js';
import { isHeadingLine, matchClauseIdentifier } from './text-structure.js';

export interface ChunkSourcePage {
  pageNumber: number;
  normalizedText: string;
}

export interface ChunkDraft {
  chunkIndex: number;
  content: string;
  sectionTitle: string | null;
  clauseIdentifier: string | null;
  pageStart: number;
  pageEnd: number;
  tokenCount: number;
}

export interface ChunkingOptions {
  maxTokens: number;
  minTokens: number;
  overlapTokens: number;
}

interface SourceLine {
  text: string;
  pageNumber: number;
}

interface Block {
  sectionTitle: string | null;
  clauseIdentifiers: string[];
  lines: SourceLine[];
}

interface ChunkPiece {
  content: string;
  pageNumbers: number[];
}

interface Word {
  text: string;
  pageNumber: number;
  separator: string;
}

const DEFAULT_OPTIONS: ChunkingOptions = {
  maxTokens: CHUNKING.MAX_TOKENS,
  minTokens: CHUNKING.MIN_TOKENS,
  overlapTokens: CHUNKING.OVERLAP_TOKENS,
};

export function estimateTokenCount(text: string): number {
  return Math.ceil(text.length / CHUNKING.CHARACTERS_PER_TOKEN);
}

function blockText(block: Block): string {
  return block.lines.map((line) => line.text).join('\n');
}

function blockTokens(block: Block): number {
  return estimateTokenCount(blockText(block));
}

function buildBlocks(pages: ChunkSourcePage[]): Block[] {
  const blocks: Block[] = [];
  let sectionTitle: string | null = null;
  let current: Block | null = null;

  const closeBlock = () => {
    if (current && current.lines.length > 0) {
      blocks.push(current);
    }
    current = null;
  };

  for (const page of pages) {
    for (const rawLine of page.normalizedText.split('\n')) {
      const text = rawLine.trim();
      if (!text) {
        if (current && current.clauseIdentifiers.length === 0) {
          closeBlock();
        }
        continue;
      }
      if (isHeadingLine(text)) {
        closeBlock();
        sectionTitle = text;
        continue;
      }
      const clauseIdentifier = matchClauseIdentifier(text);
      if (clauseIdentifier) {
        closeBlock();
        current = { sectionTitle, clauseIdentifiers: [clauseIdentifier], lines: [] };
      }
      current ??= { sectionTitle, clauseIdentifiers: [], lines: [] };
      current.lines.push({ text, pageNumber: page.pageNumber });
    }
  }
  closeBlock();
  return blocks;
}

function mergeSmallBlocks(blocks: Block[], options: ChunkingOptions): Block[] {
  const merged: Block[] = [];
  for (const block of blocks) {
    const previous = merged.at(-1);
    const canMerge =
      previous !== undefined &&
      previous.sectionTitle === block.sectionTitle &&
      (blockTokens(previous) < options.minTokens || blockTokens(block) < options.minTokens) &&
      estimateTokenCount(`${blockText(previous)}\n${blockText(block)}`) <= options.maxTokens;
    if (previous && canMerge) {
      merged[merged.length - 1] = {
        sectionTitle: previous.sectionTitle,
        clauseIdentifiers: [...previous.clauseIdentifiers, ...block.clauseIdentifiers],
        lines: [...previous.lines, ...block.lines],
      };
    } else {
      merged.push(block);
    }
  }
  return merged;
}

function toWords(lines: SourceLine[]): Word[] {
  const words: Word[] = [];
  lines.forEach((line, lineIndex) => {
    line.text
      .split(/\s+/)
      .filter(Boolean)
      .forEach((text, wordIndex) => {
        const separator = wordIndex > 0 ? ' ' : lineIndex > 0 ? '\n' : '';
        words.push({ text, pageNumber: line.pageNumber, separator });
      });
  });
  return words;
}

function joinWords(words: Word[]): string {
  return words.map((word, index) => (index === 0 ? word.text : `${word.separator}${word.text}`)).join('');
}

function findWindowEnd(words: Word[], start: number, maxCharacters: number): number {
  let end = start;
  let length = 0;
  while (end < words.length) {
    const word = words[end];
    if (!word) {
      break;
    }
    const addition = end === start ? word.text.length : word.text.length + 1;
    if (end > start && length + addition > maxCharacters) {
      break;
    }
    length += addition;
    end += 1;
  }
  if (end >= words.length) {
    return end;
  }
  const earliestSentenceEnd = start + Math.ceil((end - start) / 2);
  for (let index = end - 1; index >= earliestSentenceEnd; index -= 1) {
    if (/[.!?;:]$/.test(words[index]?.text ?? '')) {
      return index + 1;
    }
  }
  return end;
}

function findOverlapStart(words: Word[], start: number, end: number, overlapCharacters: number): number {
  let next = end;
  let length = 0;
  while (next - 1 > start) {
    const addition = (words[next - 1]?.text.length ?? 0) + 1;
    if (length + addition > overlapCharacters) {
      break;
    }
    length += addition;
    next -= 1;
  }
  return next;
}

function splitBlock(lines: SourceLine[], options: ChunkingOptions): ChunkPiece[] {
  const words = toWords(lines);
  const maxCharacters = options.maxTokens * CHUNKING.CHARACTERS_PER_TOKEN;
  const overlapCharacters = options.overlapTokens * CHUNKING.CHARACTERS_PER_TOKEN;
  const windows: ChunkPiece[] = [];
  let start = 0;
  while (start < words.length) {
    const end = findWindowEnd(words, start, maxCharacters);
    const windowWords = words.slice(start, end);
    windows.push({ content: joinWords(windowWords), pageNumbers: windowWords.map((word) => word.pageNumber) });
    if (end >= words.length) {
      break;
    }
    start = findOverlapStart(words, start, end, overlapCharacters);
  }
  return windows;
}

function wholeBlock(block: Block): ChunkPiece {
  return { content: blockText(block), pageNumbers: block.lines.map((line) => line.pageNumber) };
}

function toDraft({ content, pageNumbers }: ChunkPiece, block: Block, chunkIndex: number): ChunkDraft {
  return {
    chunkIndex,
    content,
    sectionTitle: block.sectionTitle,
    clauseIdentifier: block.clauseIdentifiers.length > 0 ? block.clauseIdentifiers.join(', ') : null,
    pageStart: Math.min(...pageNumbers),
    pageEnd: Math.max(...pageNumbers),
    tokenCount: estimateTokenCount(content),
  };
}

export function chunkDocument(pages: ChunkSourcePage[], options: ChunkingOptions = DEFAULT_OPTIONS): ChunkDraft[] {
  const orderedPages = [...pages].sort((left, right) => left.pageNumber - right.pageNumber);
  const blocks = mergeSmallBlocks(buildBlocks(orderedPages), options);
  const drafts: ChunkDraft[] = [];
  for (const block of blocks) {
    const pieces = blockTokens(block) > options.maxTokens ? splitBlock(block.lines, options) : [wholeBlock(block)];
    for (const piece of pieces) {
      const draft = toDraft(piece, block, drafts.length);
      if (draft.content) {
        drafts.push(draft);
      }
    }
  }
  return drafts;
}
