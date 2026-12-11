import { aop, foldVietnamese } from 'librechat-data-provider';
import { grossFromCost, receivableDays, runwayMonths, workingMoney } from '../research/ratio';
import { parseCompanyNumbers, parseVnNumber } from '../advisor/numbers';
import { periodRank } from '../research/period';
import { toBillions } from '../research/units';

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

const NUM = String.raw`(\d{1,3}(?:[.,]\d{3})+(?![.,]?\d)|\d+(?:[.,]\d+)?)`;
const SCALE: Record<string, number> = { ty: 1, trieu: 1e-3, tr: 1e-3, nghin: 1e-6, ngan: 1e-6, k: 1e-6 };
const UNIT = String.raw`(ty|trieu|tr|nghin|ngan|k)\b`;

/** Số tiền (tỷ đồng) đứng sau một cụm chữ trong câu chủ nói; số trần không có đơn vị tiền không đọc. */
function moneyAfter(folded: string, keyword: string): number | undefined {
  const m = new RegExp(String.raw`(?:${keyword})[^\d]{0,30}?${NUM}\s*${UNIT}`).exec(folded);
  if (!m) return undefined;
  const value = parseVnNumber(m[1]) * (SCALE[m[2]] ?? 1);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** "Bán 100 đồng thì tiền hàng hết 70 đồng" hay "tiền hàng 70 đồng trên 100 đồng bán". */
const COST_A = new RegExp(String.raw`\b100 dong\b[^\d]{0,50}?${NUM}\s*dong\b`);
const COST_B = new RegExp(String.raw`(?:tien hang|gia von|nguyen lieu)[^\d]{0,30}?${NUM}\s*dong\s*(?:tren|/|moi)\s*100\b`);

/** Lần nói gần nhất thắng: chủ sửa lại thì lấy câu sau. */
function latest<T>(said: readonly string[], read: (folded: string) => T | undefined): T | undefined {
  for (const text of [...said].reverse()) {
    const v = read(fold(text));
    if (v !== undefined) return v;
  }
  return undefined;
}

const costPer100 = (folded: string): number | undefined => {
  const m = COST_A.exec(folded) ?? COST_B.exec(folded);
  const v = m ? parseVnNumber(m[1]) : NaN;
  return Number.isFinite(v) && v >= 0 && v <= 100 ? v : undefined;
};

/** Doanh thu năm gần nhất của hồ sơ (tỷ đồng) và năm của nó: dòng "doanh thu thuần" trước, doanh thu chung sau; không đọc doanh thu gộp hay của kỳ ngắn. */
function dossierRevenue(items: readonly aop.DossierItem[]): { value: number; year: string } | undefined {
  let best: { value: number; year: string; net: boolean } | undefined;
  for (const item of items) {
    if (item.status === 'missing') continue;
    for (const f of item.figures ?? []) {
      const label = fold(f.label);
      if (f.value === undefined || !/^\d{4}$/.test(f.period.trim()) || !/doanh thu/.test(label) || /(gop|tang|giam|ty le|ke hoach|muc tieu|:)/.test(label)) continue;
      const value = toBillions(f);
      if (value === undefined || value <= 0) continue;
      const net = /thuan/.test(label);
      const newer = !best || periodRank(f.period) > periodRank(best.year) || (periodRank(f.period) === periodRank(best.year) && net && !best.net);
      if (newer) best = { value, year: f.period.trim(), net };
    }
  }
  return best ? { value: best.value, year: best.year } : undefined;
}

export interface OwnerRatios {
  computed: aop.AiChatComputed[];
  /** Chữ làm căn cứ cho `sourced_or_asked`: số trong đó là số code tính từ số chủ nói. */
  texts: string[];
}

/**
 * Con số hằng ngày chủ nói (khách nợ bao nhiêu, hàng trong kho, nợ nhà cung cấp, tiền mặt và tiền chi mỗi tháng, tiền hàng trên 100 đồng bán)
 * thành phép tính của `research/ratio.ts`, phép tính viết bằng chính số của công ty. Đủ số nào thì tính phép đó; thiếu thì không tính, không đoán.
 * Doanh thu lấy từ lời chủ, không có thì từ năm gần nhất của hồ sơ và nói rõ lấy ở đâu. Kết quả nằm ở `computed` của lượt trả lời, nơi tài liệu và bảng đọc số do code tính.
 */
export function ownerRatios(said: readonly string[], items: readonly aop.DossierItem[]): OwnerRatios {
  const out: OwnerRatios = { computed: [], texts: [] };
  const add = (label: string, text: string | undefined, note = ''): void => {
    if (!text) return;
    const line = note ? `${text} ${note}` : text;
    out.computed.push({ label, text: line });
    out.texts.push(line);
  };
  const owed = latest(said, (f) => moneyAfter(f, 'khach (?:hang )?(?:dang )?no|phai thu'));
  const stock = latest(said, (f) => moneyAfter(f, 'hang (?:dang )?(?:nam )?(?:trong )?kho|hang ton kho|ton kho'));
  const supplier = latest(said, (f) => moneyAfter(f, 'no nha cung cap|phai tra nha cung cap|no nguoi ban'));
  const cost = latest(said, costPer100);
  const cash = latest(said, (f) => moneyAfter(f, 'tien mat|tien trong tai khoan|tien san co|tien dang co'));
  const monthly = latest(said, (f) => {
    const fixed = parseCompanyNumbers(f).monthlyFixedCost;
    return fixed ? fixed / 1e9 : moneyAfter(f, 'chi (?:moi |hang |mot )?thang|chi phi (?:moi |hang |mot )?thang');
  });
  const told = latest(said, (f) => {
    const r = parseCompanyNumbers(f).revenueLastYear;
    return r ? r / 1e9 : undefined;
  });
  const dossier = told === undefined ? dossierRevenue(items) : undefined;
  const revenue = told ?? dossier?.value;
  const where = told !== undefined ? '(doanh thu anh/chị nói)' : dossier ? `(doanh thu năm ${dossier.year} lấy từ hồ sơ)` : '';
  if (owed !== undefined && revenue !== undefined) add('Số ngày thu tiền', receivableDays(owed, revenue), where);
  if (stock !== undefined && owed !== undefined && supplier !== undefined) add('Tiền phải ứng ra để chạy việc', workingMoney(stock, owed, supplier));
  if (cost !== undefined) add('Lãi gộp sau tiền hàng', grossFromCost(cost, revenue), revenue !== undefined ? where : '');
  if (cash !== undefined && monthly !== undefined) add('Số tháng trụ được', runwayMonths(cash, monthly));
  return out;
}

