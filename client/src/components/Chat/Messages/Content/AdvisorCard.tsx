import MarkdownLite from './MarkdownLite';
import { cn } from '~/utils';
import '~/components/Strategy/ceo.css';

export type AdvisorRow = { label: string; text: string };

const LABEL =
  /^\s*(?:[-*]\s*)?\*\*\s*(Chuyện là|Chuyện gì|Ảnh hưởng|Nên làm|Vì sao)\s*:?\s*\*\*\s*:?\s*(.*)$/i;

/**
 * Finds the Quân sư's 3-line answer ("**Chuyện là:** … / **Nên làm:** … / **Vì sao:** …")
 * so it can render as the approved card. Returns null when the block is absent.
 */
export function splitAdvisorCard(
  content: string,
): { before: string; rows: AdvisorRow[]; after: string } | null {
  if (!content.includes('**')) return null;
  const lines = content.split('\n');
  const rows: AdvisorRow[] = [];
  let start = -1;
  let end = -1;
  for (let i = 0; i < lines.length; i++) {
    const match = LABEL.exec(lines[i]);
    if (match) {
      if (start < 0) start = i;
      rows.push({ label: match[1], text: match[2] });
      end = i;
      continue;
    }
    if (start < 0) continue;
    if (lines[i].trim() === '') {
      const next = lines.slice(i + 1).find((line) => line.trim() !== '');
      if (next && LABEL.test(next)) continue;
      break;
    }
    rows[rows.length - 1].text += `\n${lines[i]}`;
    end = i;
  }
  if (rows.length < 2) return null;
  return {
    before: lines.slice(0, start).join('\n'),
    rows,
    after: lines.slice(end + 1).join('\n'),
  };
}

export default function AdvisorCard({ rows }: { rows: AdvisorRow[] }) {
  return (
    <div className="ceo ceo-inline">
      <div className="ceo-scqa">
        {rows.map((row, index) => (
          <div key={index} className={cn('r3', /nên làm/i.test(row.label) && 'a')}>
            <div className="l">{row.label}</div>
            <div className="v">
              <MarkdownLite content={row.text.trim()} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
