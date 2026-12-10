import { aop } from 'librechat-data-provider';
import type { NormalizedSection, RejectRule } from './normalize';
import { numbersGrounded } from './normalize';

export const MIN_RULES = 5;
export const MAX_RULES = 10;
export const MAX_DIRECTIONS = 3;
export const WATCH_NOTE = 'Mức lệch chịu được do anh/chị chọn; chưa đặt mức thì chưa có điểm xem lại nào được kích hoạt.';

const MISSING_G7 = 'Chưa soạn được điểm xem lại có căn cứ từ số liệu đã tìm.';

/** Số dòng đánh số "1." hay "2)" ở đầu dòng của một danh sách. */
export function numberedRules(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^\d{1,2}\s*[.)]\s*\S/.test(l));
}

function replaceItem(result: NormalizedSection, id: aop.ElementId, next: aop.DossierItem | null, rule?: RejectRule): void {
  if (rule) result.rejected.push({ elementId: id, rule });
  const at = result.items.findIndex((i) => i.elementId === id);
  if (at < 0) return;
  if (next) {
    result.items[at] = next;
    return;
  }
  // Mục này chưa đọc được: bỏ khỏi kết quả để hồ sơ ghi "chưa đọc được, thử lại" thay vì một dòng thiếu căn cứ.
  result.items.splice(at, 1);
  result.invalid.push(id);
  result.stats.downgraded += 1;
}

/**
 * G5 phải có 5 đến 10 luật kiểm được. Nhiều hơn 10 thì lấy 10 luật đầu; ít hơn 5 thì mục chưa đọc được (thử lại),
 * không đặt luật cho đủ số.
 */
function groundRules(result: NormalizedSection): void {
  const item = result.items.find((i) => i.elementId === 'G5');
  if (!item || item.status === 'missing') return;
  const rules = numberedRules(item.summary);
  if (rules.length < MIN_RULES) {
    replaceItem(result, 'G5', null, 'too_few_rules');
    return;
  }
  if (rules.length <= MAX_RULES) return;
  const head = item.summary.split(/\r?\n/).filter((l) => !/^\s*\d{1,2}\s*[.)]/.test(l) && l.trim());
  const kept = rules.slice(0, MAX_RULES);
  replaceItem(result, 'G5', { ...item, summary: [...head.slice(0, 1), ...kept].join('\n').slice(0, 1200) });
}

/** Một hướng đi chỉ nhận khi thuộc một loại của khung, có đủ 3 phương án 0, A, B và dựa vào ít nhất một mục có thật trong hồ sơ. */
function groundDirections(result: NormalizedSection, known: ReadonlySet<aop.ElementId>): void {
  const item = result.items.find((i) => i.elementId === 'F4');
  if (!item || item.status === 'missing') return;
  const byDirection = new Map<string, aop.OptionEntry[]>();
  const why = new Set<RejectRule>();
  for (const e of item.entries ?? []) {
    if (e.kind !== 'option') continue;
    if (!e.directionKind || !aop.DIRECTION_KINDS.includes(e.directionKind)) {
      why.add('no_direction_kind');
      continue;
    }
    const grounded = (e.basis ?? []).filter((id) => known.has(id));
    if (grounded.length === 0) {
      why.add('unknown_basis');
      continue;
    }
    const list = byDirection.get(e.direction) ?? [];
    list.push({ ...e, basis: grounded });
    byDirection.set(e.direction, list);
  }
  const kept: aop.OptionEntry[] = [];
  const kinds = new Set<string>();
  let directions = 0;
  for (const options of byDirection.values()) {
    const have = new Set(options.map((o) => o.option));
    const kind = options[0].directionKind;
    if (!kind || !(['0', 'A', 'B'] as const).every((o) => have.has(o))) {
      why.add('missing_option');
      continue;
    }
    if (directions >= MAX_DIRECTIONS) continue;
    // Một loại hướng đi chỉ một lần: hai hướng "xuất khẩu" là một hướng viết hai lần.
    if (kinds.has(kind)) {
      why.add('duplicate_kind');
      continue;
    }
    kinds.add(kind);
    directions += 1;
    for (const o of ['0', 'A', 'B'] as const) {
      const one = options.find((x) => x.option === o);
      if (one) kept.push(one);
    }
  }
  if (kept.length === 0) {
    // Mục không có một hướng nào dùng được: ghi quy tắc đầu tiên đã gặp (hoặc `shape` khi mô hình không đưa phương án nào).
    const rule: RejectRule = [...why][0] ?? 'shape';
    why.forEach((r) => r !== rule && result.rejected.push({ elementId: 'F4', rule: r }));
    replaceItem(result, 'F4', null, rule);
    return;
  }
  // Còn một hướng thì giữ, nhưng ghi lại để lần sau xin đủ 2 hướng.
  if (directions < 2) result.rejected.push({ elementId: 'F4', rule: 'too_few_directions' });
  const basis = [...new Set(kept.flatMap((e) => e.basis ?? []))];
  replaceItem(result, 'F4', { ...item, entries: kept, basis: [...new Set([...(item.basis ?? []), ...basis])].slice(0, 20) });
}

const viNumber = (n: number): string => {
  const rounded = Math.round(n * 100) / 100;
  const [int, frac] = String(Math.abs(rounded)).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${rounded < 0 ? '-' : ''}${grouped}${frac ? `,${frac}` : ''}`;
};

/**
 * G7 là danh sách số cần theo dõi: mỗi số mang giá trị hiện tại có mặt trong các dòng đã có và nguồn của nó.
 * Mức lệch chịu được là của chủ nên ở đây không có; chữ của mục do code ghép, mỗi số ghi "chưa đặt mức",
 * không bao giờ "vượt mức hôm nay". Số nào không có trong các dòng đã có thì bỏ.
 */
function groundWatch(result: NormalizedSection, digest: string): void {
  const item = result.items.find((i) => i.elementId === 'G7');
  if (!item || item.status === 'missing') return;
  const figures = (item.figures ?? []).filter((f) => f.value !== undefined && numbersGrounded(String(f.value), digest));
  if (figures.length === 0 || !item.sources?.length) {
    replaceItem(result, 'G7', { elementId: 'G7', status: 'missing', summary: MISSING_G7 }, 'no_watch_figure');
    result.stats.downgraded += 1;
    return;
  }
  const lines = figures.slice(0, 8).map((f) => `• ${f.label}: hiện ${viNumber(f.value as number)} ${f.unit} (${f.period}); chưa đặt mức.`);
  replaceItem(result, 'G7', {
    ...item,
    figures: figures.slice(0, 8),
    summary: `Các số cần theo dõi, mỗi số kèm giá trị hiện tại có nguồn:\n${lines.join('\n')}\n${WATCH_NOTE}`.slice(0, 1200),
  });
}

/** Ids có dòng thật trong hồ sơ (không `missing`). */
export function knownIds(items: readonly aop.DossierItem[]): Set<aop.ElementId> {
  return new Set(items.filter((i) => i.status !== 'missing').map((i) => i.elementId));
}

/** Kiểm lượt tổng hợp: hướng đi, nguyên tắc, điểm xem lại. Chỉ thay đổi kết quả, không gọi gì ra ngoài. */
export function groundSynthesis(result: NormalizedSection, digest: string, items: readonly aop.DossierItem[]): void {
  groundDirections(result, knownIds(items));
  groundRules(result);
  groundWatch(result, digest);
}
