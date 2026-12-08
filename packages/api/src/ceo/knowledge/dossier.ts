import type { CeoStrategyDossier } from 'librechat-data-provider';
import type { KnowledgeDoc } from './parse';
import { nfc, sha256 } from './parse';

/** Every string in a dossier branch, one per line, so retrieval sees the board-grade wording as written. */
function lines(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) {
      lines(item, out);
    }
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) {
      lines(item, out);
    }
  }
  return out;
}

const make = (id: string, title: string, text: string): KnowledgeDoc => {
  const clean = nfc(text).trim();
  return { id, title: nfc(title), text: clean, tier: 'owner', sha256: sha256(clean) };
};

function funnelText(ch: CeoStrategyDossier['ch3Funnel']): string {
  const criteria = ch.screeningCriteria.map(
    (c) => `${c.code} ${c.label}: ${c.threshold}. ${c.why}`,
  );
  const options = ch.options.map(
    (o) =>
      `${o.code} ${o.decision === 'selected' ? '(được giữ lại)' : '(bị loại)'} ${o.title}. Vốn bỏ ra ${o.upfrontLabel}; biên ${o.expectedMarginLabel}; hoàn vốn ${o.paybackLabel}; bão kép: ${o.doubleStormRunwayLabel}; dòng tiền năm ${o.annualCashImpactLabel}; năng lực đội: ${o.orgReadiness}. ${o.verdictReason}`,
  );
  const traps = ch.eliminatedTraps.map(
    (t) =>
      `Bẫy ${t.code} ${t.title}. Vì sao hấp dẫn: ${t.whySeductive} Lỗi chí mạng: ${t.fatalFlaw} Điều kiện xem lại: ${t.revisitCondition}`,
  );
  return [ch.actionTitle, ...criteria, ...options, ...traps, ch.takeaway, ch.citation].join('\n');
}

/** The dossier as 7 vault documents: dossier:ch1 .. dossier:ch6 and dossier:appendices. */
export function dossierDocs(dossier: CeoStrategyDossier): KnowledgeDoc[] {
  const chapters: [string, string, unknown][] = [
    ['ch1', 'Chương 01 · Tóm tắt điều hành', dossier.ch1Exec],
    ['ch2', 'Chương 02 · Chẩn đoán thực trạng', dossier.ch2Diagnosis],
    ['ch3', 'Chương 03 · Phễu sàng lọc & Phương án bị loại', dossier.ch3Funnel],
    ['ch4', 'Chương 04 · Ba mũi nhọn chiến lược', dossier.ch4Pillars],
    ['ch5', 'Chương 05 · Lộ trình thực thi & Nguồn lực', dossier.ch5Execution],
    ['ch6', 'Chương 06 · Tài chính & Rủi ro', dossier.ch6Financials],
  ];
  const docs = chapters.map(([key, title, body]) =>
    make(
      `dossier:${key}`,
      `Hồ sơ Chiến lược · ${title}`,
      key === 'ch3' ? funnelText(dossier.ch3Funnel) : lines(body).join('\n'),
    ),
  );
  docs.push(
    make(
      'dossier:appendices',
      'Hồ sơ Chiến lược · Phụ lục A-B-C',
      lines(dossier.appendices).join('\n'),
    ),
  );
  return docs;
}
