import type { ReactNode } from 'react';

export type AnswerBlock =
  | { kind: 'text'; text: string }
  | { kind: 'heading'; level: 2 | 3; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'olist'; items: string[] }
  | { kind: 'table'; headers: string[]; rows: string[][] };

const BULLET = /^[-•*]\s+/u;
const ORDERED = /^\d+[.)]\s+/u;
const HEADING = /^(#{2,3})\s+(.+)$/u;
const QUOTE = /^>\s?(.*)$/u;
const TABLE_ROW = /^\|(.+)\|$/u;
const TABLE_SEP = /^\|?[\s:|-]+\|?$/u;

const splitTableCells = (line: string): string[] =>
  line
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

const isTableSeparator = (line: string): boolean => {
  if (!line.includes('-') || !TABLE_SEP.test(line)) {
    return false;
  }
  return splitTableCells(line).every((c) => /^:?-{2,}:?$/.test(c));
};

/**
 * Splits an advisor answer into editorial blocks (paragraphs, headings, quotes, unordered/ordered
 * lists, and Markdown pipe tables). Safe pure-text parsing: raw HTML tags stay plain text.
 * A bullet run that the model wrote inline after a sentence ("... không. - Doanh thu ...") is split
 * onto its own lines first.
 */
export function answerBlocks(text: string): AnswerBlock[] {
  let body = text.replace(/\r\n?/g, '\n').trim();
  if (!body.includes('\n')) {
    body = body.replace(/(?<=[.:!?])\s+[-•]\s+(?=[\p{Lu}\d])/gu, '\n- ');
  }
  const rawLines = body.split('\n');
  const blocks: AnswerBlock[] = [];

  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i].trim();
    if (!line) {
      continue;
    }

    // Markdown pipe table: header row followed by | --- | --- | separator
    if (
      TABLE_ROW.test(line) &&
      i + 1 < rawLines.length &&
      isTableSeparator(rawLines[i + 1].trim())
    ) {
      const headers = splitTableCells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < rawLines.length && TABLE_ROW.test(rawLines[i].trim())) {
        rows.push(splitTableCells(rawLines[i].trim()));
        i += 1;
      }
      i -= 1;
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }

    const headingMatch = HEADING.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length === 2 ? 2 : 3;
      blocks.push({ kind: 'heading', level, text: headingMatch[2].trim() });
      continue;
    }

    const quoteMatch = QUOTE.exec(line);
    if (quoteMatch) {
      const last = blocks[blocks.length - 1];
      const qText = quoteMatch[1].trim();
      if (last?.kind === 'quote') {
        last.text = `${last.text}\n${qText}`;
      } else if (qText) {
        blocks.push({ kind: 'quote', text: qText });
      }
      continue;
    }

    const last = blocks[blocks.length - 1];
    if (BULLET.test(line)) {
      const item = line.replace(BULLET, '');
      if (last?.kind === 'list') {
        last.items.push(item);
      } else {
        blocks.push({ kind: 'list', items: [item] });
      }
      continue;
    }

    if (ORDERED.test(line)) {
      const item = line.replace(ORDERED, '');
      if (last?.kind === 'olist') {
        last.items.push(item);
      } else {
        blocks.push({ kind: 'olist', items: [item] });
      }
      continue;
    }

    blocks.push({ kind: 'text', text: line });
  }
  return blocks;
}

/**
 * Renders safe inline Markdown (`**bold**` and `` `code` ``) without ever interpreting raw HTML.
 * Leaves plain text untouched when no inline markers exist.
 */
function renderInline(text: string): ReactNode {
  if (!text.includes('**') && !text.includes('`')) {
    return text;
  }
  const tokens: ReactNode[] = [];
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(<strong key={`b-${key++}`}>{raw.slice(2, -2)}</strong>);
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code key={`c-${key++}`} className="ci-md-code ci-num">
          {raw.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + raw.length;
  }
  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens.length > 0 ? tokens : text;
}

interface ParsedMetric {
  value: number;
  unitKey: 'dong' | 'pct' | 'months';
}

const MONEY_RE = /(-?\d+(?:[.,]\d+)?)\s*(tỷ|triệu|tr\b)/iu;
const PCT_RE = /(-?\d+(?:[.,]\d+)?)\s*%/u;
const MONTH_RE = /(-?\d+(?:[.,]\d+)?)\s*tháng\b/iu;

function parseVnNum(raw: string): number {
  return Number.parseFloat(raw.replace(/\./g, '').replace(',', '.'));
}

/** Extracts a single comparable metric from a concise "Label: value" bullet line for subtle bar scaling. */
function extractLineMetric(line: string): ParsedMetric | null {
  const colonIdx = line.indexOf(':');
  if (colonIdx <= 0 || colonIdx > 48) {
    return null;
  }
  const rhs = line.slice(colonIdx + 1);
  const mMoney = MONEY_RE.exec(rhs);
  if (mMoney) {
    const n = parseVnNum(mMoney[1]);
    if (!Number.isFinite(n)) {
      return null;
    }
    const factor = mMoney[2].toLowerCase().startsWith('tỷ') ? 1000 : 1;
    return { value: Math.abs(n * factor), unitKey: 'dong' };
  }
  const mPct = PCT_RE.exec(rhs);
  if (mPct) {
    const n = parseVnNum(mPct[1]);
    return Number.isFinite(n) ? { value: Math.abs(n), unitKey: 'pct' } : null;
  }
  const mMonth = MONTH_RE.exec(rhs);
  if (mMonth) {
    const n = parseVnNum(mMonth[1]);
    return Number.isFinite(n) ? { value: Math.abs(n), unitKey: 'months' } : null;
  }
  return null;
}

/** Computes normalized bar widths (0..100) only when 2+ bullet lines share the same unit. */
function computeListBars(items: string[]): Array<number | null> {
  const parsed = items.map(extractLineMetric);
  const counts: Record<string, number> = {};
  for (const p of parsed) {
    if (p && p.value > 0) {
      counts[p.unitKey] = (counts[p.unitKey] ?? 0) + 1;
    }
  }
  const dominant = Object.entries(counts).find(([, n]) => n >= 2)?.[0];
  if (!dominant) {
    return items.map(() => null);
  }
  const maxVal = Math.max(...parsed.map((p) => (p && p.unitKey === dominant ? p.value : 0)), 1);
  return parsed.map((p) =>
    p && p.unitKey === dominant && p.value > 0
      ? Math.max(6, Math.min(100, (p.value / maxVal) * 100))
      : null,
  );
}

const isNumericCell = (cell: string): boolean =>
  /^[+\-−]?\d[\d.,\s]*(?:%|tỷ|triệu|ngày|tháng|đồng|người)?$/iu.test(cell.trim());

/**
 * An advisor turn's text: one plain unformatted paragraph stays plain text; structured prose
 * renders Claude/ChatGPT/Antigravity headings, lists, callouts, pipe tables, and subtle inline
 * proportional micro-bars on comparable numeric bullet lists.
 */
export function AnswerText({ text }: { text: string }) {
  const blocks = answerBlocks(text);
  const hasInline = text.includes('**') || text.includes('`');
  if (blocks.length <= 1 && blocks[0]?.kind === 'text' && !hasInline) {
    return <>{text}</>;
  }
  return (
    <div className="ci-answer">
      {blocks.map((block, i) => {
        if (block.kind === 'heading') {
          return block.level === 2 ? (
            <h3 key={i} className="ci-md-h2">
              {renderInline(block.text)}
            </h3>
          ) : (
            <h4 key={i} className="ci-md-h3">
              {renderInline(block.text)}
            </h4>
          );
        }
        if (block.kind === 'quote') {
          return (
            <blockquote key={i} className="ci-md-quote">
              {renderInline(block.text)}
            </blockquote>
          );
        }
        if (block.kind === 'table') {
          return (
            <div key={i} className="ci-md-table-wrap">
              <table className="ci-md-table">
                <thead>
                  <tr>
                    {block.headers.map((h, ci) => (
                      <th key={ci} scope="col">
                        {renderInline(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={isNumericCell(cell) ? 'ci-md-num ci-num' : undefined}
                        >
                          {renderInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.kind === 'olist') {
          return (
            <ol key={i} className="ci-md-olist">
              {block.items.map((item, j) => (
                <li key={j}>{renderInline(item)}</li>
              ))}
            </ol>
          );
        }
        if (block.kind === 'list') {
          const bars = computeListBars(block.items);
          return (
            <ul key={i} className="ci-advice-notes">
              {block.items.map((item, j) => {
                const barW = bars[j];
                return (
                  <li key={j} className={barW != null ? 'ci-md-metric-li' : undefined}>
                    <span>{renderInline(item)}</span>
                    {barW != null && (
                      <span className="ci-inline-meter" aria-hidden="true">
                        <span style={{ width: `${barW.toFixed(1)}%` }} />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          );
        }
        return <p key={i}>{renderInline(block.text)}</p>;
      })}
    </div>
  );
}
