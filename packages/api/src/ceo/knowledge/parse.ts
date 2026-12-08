import { createHash } from 'node:crypto';

/** Source trust: B1..B5 for curated library tiers, or where a company number came from. */
export type KnowledgeTier = 'B1' | 'B2' | 'B3' | 'B4' | 'B5' | 'file' | 'owner' | 'estimate';

export interface KnowledgeDoc {
  /** Stable id inside one company store (file id, `plan`, `flow:<slug>` ...). */
  id: string;
  title: string;
  text: string;
  tier: KnowledgeTier;
  /** SHA-256 of the normalized text; identical content is stored once. */
  sha256: string;
}

export function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** NFC keeps Vietnamese diacritics as single precomposed letters. */
export const nfc = (value: string): string => value.normalize('NFC');

const cell = (value: unknown): string =>
  nfc(
    String(value ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
  );

export function colName(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** `[Sheet] A1=val | B1=val` per row, so a retrieved line still says which cell it came from. */
export function sheetToText(sheets: { name: string; rows: unknown[][] }[]): string {
  const lines: string[] = [];
  for (const sheet of sheets) {
    sheet.rows.forEach((row, r) => {
      const cells = row
        .map((value, c) => [colName(c), cell(value)] as const)
        .filter(([, value]) => value !== '')
        .map(([col, value]) => `${col}${r + 1}=${value}`);
      if (cells.length) {
        lines.push(`[${cell(sheet.name)}] ${cells.join(' | ')}`);
      }
    });
  }
  return lines.join('\n');
}

/** `[page N]` header before each page's text. */
export function pagesToText(pages: string[]): string {
  return pages
    .map((page, i) => `[page ${i + 1}]\n${nfc(page).trim()}`)
    .filter((block) => block.length > 10)
    .join('\n');
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',' || ch === ';') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function csvToText(csv: string, name = 'csv'): string {
  return sheetToText([
    {
      name,
      rows: csv
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => splitCsvLine(line)),
    },
  ]);
}

export type KnowledgeInput =
  | { kind: 'sheet'; sheets: { name: string; rows: unknown[][] }[] }
  | { kind: 'pdf'; pages: string[] }
  | { kind: 'csv'; text: string }
  | { kind: 'text'; text: string };

/** Turns a parsed upload into one searchable document; empty content yields null. */
export function parseKnowledge(params: {
  id: string;
  title: string;
  tier: KnowledgeTier;
  input: KnowledgeInput;
}): KnowledgeDoc | null {
  const { input } = params;
  let text: string;
  if (input.kind === 'sheet') {
    text = sheetToText(input.sheets);
  } else if (input.kind === 'pdf') {
    text = pagesToText(input.pages);
  } else if (input.kind === 'csv') {
    text = csvToText(input.text, params.title);
  } else {
    text = nfc(input.text).trim();
  }
  if (!text) {
    return null;
  }
  return { id: params.id, title: nfc(params.title), text, tier: params.tier, sha256: sha256(text) };
}
