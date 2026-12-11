import { aop, foldVietnamese } from 'librechat-data-provider';
import { parseCompanyNumbers, parseVnNumber } from '../advisor/numbers';
import { toBillions } from '../research/units';
import { e1Ceiling } from '../research/cash';
import { viNumber } from '../research/tidy';
import { latestFigures } from './dossier';
import { ownerRatios } from './owner';

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

const CASH_INTENT = /\b(nen lam gi|lam gi truoc|uu tien|du tien|du von|tien co du|von co du|co du .{0,20}(tien|von)|ngan sach|thanh khoan|mo them|mo moi|dau tu|tra no|con bao nhieu tien|tien mat)\b/;
const KIND = '(cua hang|chi nhanh|diem ban|nha may|xuong|kho|showroom)';
const KIND_NAME: Record<string, string> = {
  'cua hang': 'cửa hàng',
  'chi nhanh': 'chi nhánh',
  'diem ban': 'điểm bán',
  'nha may': 'nhà máy',
  xuong: 'xưởng',
  kho: 'kho',
  showroom: 'showroom',
};
const EXPAND = new RegExp(`\\bmo (?:them |moi )?(\\d+) ${KIND}\\b`);
const PER_UNIT = new RegExp(`\\b(?:moi|mot) ${KIND}[^.?!\\d]{0,60}?(\\d+(?:[.,]\\d+)?)\\s*(ty|trieu)\\b`);
const BILLION = { ty: 1, trieu: 1e-3 } as const;

export interface Calc {
  /** Phép tính code đã làm, để hiện cho chủ. */
  computed: aop.AiChatComputed[];
  /** Số còn thiếu mà chỉ chủ biết: mỗi số một câu hỏi. */
  asks: aop.AiChatAsk[];
  /** Chữ làm căn cứ cho `sourced_or_asked`: số trong đó là số code tính hay chủ nói. */
  texts: string[];
  /** Câu hỏi nói về tiền (đủ vốn, mở thêm, trả nợ). */
  cash: boolean;
  /** Vay ngắn hạn đặt cạnh tiền (chữ của `e1Ceiling`) và câu nói khoản đến hạn, khi hồ sơ có: câu trả lời về tiền phải nêu cả hai. */
  debt?: string;
  maturity?: string;
}

/** Câu trong tóm tắt của E7/E1 nói khoản vay đến hạn kèm số tiền hay ngày: nguyên văn từ hồ sơ. */
function maturityOf(items: readonly aop.DossierItem[]): string | undefined {
  for (const id of ['E7', 'E1', 'C6'] as const) {
    const item = items.find((i) => i.elementId === id && i.status !== 'missing');
    for (const s of item?.summary.split(/(?<=[.;])\s+/) ?? []) {
      const f = fold(s);
      if (/(den han|dao han)/.test(f) && /\d/.test(f) && /(vay|no)/.test(f) && s.length <= 260) return s.trim().replace(/[.;]$/, '');
    }
  }
  return undefined;
}

const openQuestionFor = (open: readonly aop.OpenQuestion[], id: aop.ElementId): aop.AiChatAsk | undefined => {
  const q = open.find((o) => o.elementId === id);
  return q ? { question: q.question, ...(q.unit ? { unit: q.unit } : {}) } : undefined;
};

/** Số tiền chủ đã nói (tỷ đồng), từ câu hỏi và các câu "anh/chị nói" đã giữ lại. */
export function ownerCashBillions(texts: readonly string[]): number | undefined {
  for (const t of [...texts].reverse()) {
    const cash = parseCompanyNumbers(t).cashOnHand;
    if (cash && cash > 0) return cash / 1e9;
  }
  return undefined;
}

/** Chi phí một đơn vị mới (tỷ đồng) do chủ nói, hay có sẵn trong hồ sơ ở một số có nhãn nói đúng việc đó. */
function costPerUnit(texts: readonly string[], items: readonly aop.DossierItem[], kind: string): { value: number; text: string } | undefined {
  for (const t of [...texts].reverse()) {
    const m = PER_UNIT.exec(fold(t));
    if (m) {
      const value = parseVnNumber(m[2]) * BILLION[m[3] as 'ty' | 'trieu'];
      if (Number.isFinite(value) && value > 0) return { value, text: `${viNumber(value)} tỷ đồng mỗi ${KIND_NAME[kind] ?? kind} (anh/chị nói)` };
    }
  }
  for (const item of items) {
    if (item.status === 'missing') continue;
    for (const f of latestFigures(item, 30)) {
      const label = fold(f.label);
      const billions = toBillions(f);
      if (billions !== undefined && /(chi phi|von|dau tu)/.test(label) && label.includes(kind) && /(moi|mot)/.test(label)) {
        return { value: billions, text: `${viNumber(f.value as number)} ${f.unit} (${item.elementId}: ${f.label}, ${f.period})` };
      }
    }
  }
  return undefined;
}

/**
 * Mọi con số trong câu trả lời về tiền do code tính: tiền dùng được (trần E1 hay số chủ nói), phép nhân số đơn vị với chi phí một đơn vị,
 * và chênh lệch. Số nào chưa có thì không tính và hỏi chủ đúng số đó.
 */
export function calcFor(question: string, items: readonly aop.DossierItem[], facts: readonly string[], open: readonly aop.OpenQuestion[]): Calc {
  const q = fold(question);
  const out: Calc = { computed: [], asks: [], texts: [], cash: CASH_INTENT.test(q) };
  const said = [...facts, question];
  // Con số hằng ngày chủ nói (khách nợ, hàng kho, tiền hàng trên 100 đồng bán...) thành phép tính của ratio.ts, dù câu hỏi có nói về tiền hay không.
  const ratios = ownerRatios(said, items);
  out.computed.push(...ratios.computed);
  out.texts.push(...ratios.texts);
  if (!out.cash) return out;
  const expand = EXPAND.exec(q);
  const ceiling = e1Ceiling(items);
  const owner = ownerCashBillions(said);
  const funds = owner !== undefined ? { value: owner, text: `${viNumber(owner)} tỷ đồng tiền mặt (anh/chị nói)` } : ceiling ? { value: ceiling.total, text: `Trần tiền dùng được ${ceiling.text}` } : undefined;
  if (funds) {
    out.computed.push({ label: 'Tiền dùng được', text: funds.text });
    out.texts.push(funds.text);
    // Vay ngắn hạn luôn đứng cạnh tiền, kể cả khi chủ nói số tiền mặt: tiền mặt một mình dễ làm tưởng là dư.
    if (ceiling) {
      if (owner === undefined && ceiling.restricted) out.texts.push(ceiling.restricted);
      if (ceiling.debt) {
        out.computed.push({ label: 'Vay ngắn hạn đặt cạnh', text: ceiling.debt });
        out.texts.push(ceiling.debt);
        out.debt = ceiling.debt;
        const due = maturityOf(items);
        if (due) {
          out.computed.push({ label: 'Khoản vay đến hạn', text: due });
          out.texts.push(due);
          out.maturity = due;
        }
      }
    }
  } else {
    out.asks.push(openQuestionFor(open, 'E1') ?? { question: 'Tiền mặt công ty hiện có khoảng bao nhiêu (tỷ đồng)?', unit: 'tỷ đồng' });
  }
  if (!expand) return out;
  const count = Number(expand[1]);
  const kind = expand[2];
  const unit = costPerUnit(said, items, kind);
  if (!unit) {
    out.asks.push({ question: `Mỗi ${KIND_NAME[kind]} mới anh/chị dự tính tốn khoảng bao nhiêu, gồm cải tạo, hàng và đặt cọc (tỷ đồng)?`, unit: 'tỷ đồng' });
    return out;
  }
  const need = count * unit.value;
  const line = `${count} ${KIND_NAME[kind]} × ${unit.text} = ${viNumber(need)} tỷ đồng`;
  out.computed.push({ label: 'Cam kết tối thiểu', text: line });
  out.texts.push(line);
  if (funds) {
    const gap = funds.value - need;
    const verdict = gap >= 0 ? `Tiền dùng được lớn hơn cam kết ${viNumber(gap)} tỷ đồng, chưa trừ vốn vận hành` : `Thiếu ${viNumber(-gap)} tỷ đồng so với tiền dùng được`;
    out.computed.push({ label: 'So với tiền dùng được', text: verdict });
    out.texts.push(verdict);
  }
  return out;
}
