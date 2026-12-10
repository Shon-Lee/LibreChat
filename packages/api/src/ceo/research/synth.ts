import { aop, foldVietnamese } from 'librechat-data-provider';
import type { NormalizedSection, RejectRule } from './normalize';
import { numberTokens, numbersGrounded } from './normalize';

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

/**
 * Một việc làm trong xưởng hay bán hàng (giảm hao hụt, báo giá, giao hàng, tồn kho, lịch sản xuất...) là chiến thuật, không phải hướng đi:
 * nó vào luật của G5. Kiểm trên tên hướng đi, bỏ dấu.
 */
const TACTIC = /hao hut|giam hao|bao gia|chiet khau|khuyen mai|giao hang|ton kho|lich san xuat|lich giao|tang ca|cong no|han muc|dat hang|thuong nhan vien|chi phi van chuyen|tiet kiem dien|bao tri/;
export const isTactic = (name: string): boolean => TACTIC.test(foldVietnamese(name).toLowerCase());

/** Năm (1990 đến 2040) đứng một mình không phải số liệu; "2057 tỷ" hay "2030 tấn" có đơn vị theo sau thì vẫn là số. */
const UNIT_AFTER = /^\s*(tỷ|ty|triệu|trieu|nghìn|nghin|tấn|tan|người|nguoi|%|đồng|dong|USD|VND|m3|m2|km|ha|kg)/i;
const isYear = (n: string): boolean => /^(199\d|20[0-3]\d|2040)$/.test(n);

/** Các con số trong dòng, trừ năm. */
function figureTokens(line: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(/\d[\d.,]*/g)) {
    const raw = m[0].replace(/[.,]+$/, '');
    const n = raw.replace(/[.,]/g, '');
    const after = line.slice((m.index ?? 0) + raw.length);
    if (n.length < 2 || (isYear(n) && raw === n && !UNIT_AFTER.test(after))) continue;
    out.push(n);
  }
  return out;
}

/** Dòng nói bằng số: có ít nhất một con số và mọi con số đều có trong các dòng đã tìm (năm thì bỏ qua). */
function stakeGrounded(line: string, digest: string): boolean {
  const tokens = figureTokens(line);
  return tokens.length > 0 && numbersGrounded(tokens.join(' '), digest);
}

/** Lý do bỏ một loại có thể không có số; nếu có số thì phải có trong các dòng đã tìm. */
const reasonGrounded = (line: string, digest: string): boolean => numbersGrounded(figureTokens(line).join(' '), digest);

const SUMMARY_MAX = 1200;

/** Phương án cam kết một khoản lớn (thiết bị, nhà máy mới, kho mới, mua lại): kiểm vốn phải đo cả khoản đó. */
const COMMIT = /thiet bi|day chuyen|may moc|nha may moi|xay (them )?(nha may|kho)|mo (them )?(nha may|kho)|kho moi|mua lai|mua (cong ty|nha may|co phan|doanh nghiep)|sap nhap|chi nhanh moi|cua hang moi|dau tu (them )?(nha|day|thiet|kho|von)/;
function committed(o: aop.OptionEntry): boolean {
  if (o.directionKind === 'acquire') return true;
  const text = [o.direction, o.summary, ...o.gains, ...o.giveUps, ...o.constraintChecks.map((c) => c.note)].join(' ');
  return COMMIT.test(foldVietnamese(text).toLowerCase());
}

/** Các con số trong `note` có trong các dòng đã tìm, mỗi số một lần. */
const groundedFigures = (note: string, digest: string): string[] => [...new Set(figureTokens(note).filter((n) => numbersGrounded(n, digest)))];

/** Giá của phương án có nguồn khi ghi chú nêu ít nhất hai số có thật: giá phải trả và trần của E1. */
const costSourced = (note: string, digest: string): boolean => groundedFigures(note, digest).length >= 2;

/** Trần tiền dùng được theo E1, viết sẵn cho ghi chú; không có số thì không có trần. */
function e1Ceiling(items: readonly aop.DossierItem[]): string | undefined {
  const figures = (items.find((i) => i.elementId === 'E1')?.figures ?? []).filter((f) => f.value !== undefined);
  const pick = figures.find((f) => /dùng được/i.test(f.label)) ?? figures.find((f) => /tỷ/.test(f.unit)) ?? figures[0];
  if (!pick) return undefined;
  const [int, frac] = String(pick.value).split('.');
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${frac ? `,${frac}` : ''} ${pick.unit}`;
}

/** Các ràng buộc E1, E2 có số trong hồ sơ: ở đó kiểm tra không được để "chưa rõ". */
function constrainedByFigures(items: readonly aop.DossierItem[]): aop.ElementId[] {
  return (['E1', 'E2'] as const).filter((id) => (items.find((i) => i.elementId === id)?.figures ?? []).some((f) => f.value !== undefined || f.low !== undefined));
}

/** Cắt ở ranh giới từ, thêm dấu ba chấm; dòng đầy đủ vẫn nằm ở `kindsConsidered`. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2))}…`;
}

/**
 * Một hướng đi chỉ nhận khi: thuộc một loại của khung, không phải chiến thuật, có đủ 3 phương án 0, A, B, dựa vào ít nhất một mục có thật,
 * và có dòng "vì sao chọn" nói quy mô lợi ích bằng số có trong hồ sơ. Giữ tối đa ba, theo thứ tự quy mô mà mô hình xếp.
 * Cả tám loại được ghi lại ở `kindsConsidered`: loại giữ kèm dòng chọn, loại bỏ kèm lý do.
 */
function groundDirections(result: NormalizedSection, known: ReadonlySet<aop.ElementId>, digest: string, items: readonly aop.DossierItem[]): void {
  const item = result.items.find((i) => i.elementId === 'F4');
  if (!item || item.status === 'missing') return;
  const reviews = item.kindsConsidered ?? [];
  const byDirection = new Map<string, aop.OptionEntry[]>();
  const why = new Set<RejectRule>();
  for (const e of item.entries ?? []) {
    if (e.kind !== 'option') continue;
    if (!e.directionKind || !aop.DIRECTION_KINDS.includes(e.directionKind)) {
      why.add('no_direction_kind');
      continue;
    }
    if (isTactic(e.direction.split(':').slice(1).join(':') || e.direction)) {
      why.add('tactic');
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
  const rank = (kind: string): number => {
    const at = reviews.findIndex((r) => r.directionKind === kind);
    return at < 0 ? reviews.length : at;
  };
  const candidates: { kind: aop.DirectionKind; options: aop.OptionEntry[] }[] = [];
  for (const options of byDirection.values()) {
    const have = new Set(options.map((o) => o.option));
    const kind = options[0].directionKind as aop.DirectionKind;
    if (!(['0', 'A', 'B'] as const).every((o) => have.has(o))) {
      why.add('missing_option');
      continue;
    }
    const line = reviews.find((r) => r.directionKind === kind && r.kept);
    if (!line || !stakeGrounded(line.line, digest)) {
      why.add('no_stake');
      continue;
    }
    candidates.push({ kind, options });
  }
  candidates.sort((a, b) => rank(a.kind) - rank(b.kind));
  const kept: aop.OptionEntry[] = [];
  const keptKinds: aop.DirectionKind[] = [];
  for (const { kind, options } of candidates) {
    if (keptKinds.length >= MAX_DIRECTIONS) break;
    // Một loại hướng đi chỉ một lần: hai hướng "xuất khẩu" là một hướng viết hai lần.
    if (keptKinds.includes(kind)) {
      why.add('duplicate_kind');
      continue;
    }
    keptKinds.push(kind);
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
  // Còn một hướng thì giữ, nhưng ghi lại vì sao các hướng khác rơi để lần hỏi lại xin đủ 2 hướng. Từ hai hướng trở lên thì hướng rơi không đáng một lượt gọi.
  if (keptKinds.length < 2) {
    why.forEach((r) => result.rejected.push({ elementId: 'F4', rule: r }));
    result.rejected.push({ elementId: 'F4', rule: 'too_few_directions' });
  }
  const checked = constrainedByFigures(items);
  const ceiling = e1Ceiling(items);
  let flat = false;
  let firstStep = false;
  const judged = kept.map((o) => {
    const heavy = o.option !== '0' && committed(o);
    const constraintChecks = o.constraintChecks.map((c) => {
      if (!checked.includes(c.elementId)) return c;
      if (heavy && c.elementId === 'E1') {
        // Phương án phải được đo ở mức cam kết đầy đủ (thiết bị, nhà máy, giá mua), không phải bước đầu rẻ.
        // Code sửa chứ không hỏi lại: cùng kết luận đúng, đỡ một lượt gọi.
        const repaired = { ...c, verdict: 'unknown' as const, note: ceiling ? `Chưa có giá nguồn cho phương án này; trần tiền dùng được khoảng ${ceiling} (E1), chưa trừ vốn vận hành.` : c.note };
        if (c.verdict === 'ok' && !costSourced(c.note, digest)) {
          firstStep = true;
          return repaired;
        }
        if (c.verdict === 'unknown') return groundedFigures(c.note, digest).length > 0 ? c : repaired;
      }
      if (c.verdict === 'unknown') flat = true;
      return c;
    });
    if (checked.some((id) => !constraintChecks.some((c) => c.elementId === id))) flat = true;
    return { ...o, constraintChecks };
  });
  if (flat) result.rejected.push({ elementId: 'F4', rule: 'unknown_with_figure' });
  if (firstStep) result.rejected.push({ elementId: 'F4', rule: 'ok_on_first_step' });
  const keptLines = keptKinds.map((k) => reviews.find((r) => r.directionKind === k && r.kept) as aop.KindReview);
  const dropped = reviews.filter((r) => !r.kept && !keptKinds.includes(r.directionKind) && reasonGrounded(r.line, digest));
  if (keptKinds.length + dropped.length < aop.DIRECTION_KINDS.length) result.rejected.push({ elementId: 'F4', rule: 'kinds_skipped' });
  const label = (k: aop.DirectionKind): string => aop.DIRECTION_KIND_LABELS[k];
  const head = `Giữ ${keptKinds.length} hướng đi: ${keptKinds.map(label).join(', ')}.`;
  // Tên các loại bỏ không bao giờ bị cắt; nếu chật thì rút dòng "vì sao chọn", lý do đầy đủ nằm ở kindsConsidered.
  const tail = dropped.length ? ` Đã xét và bỏ: ${dropped.map((r) => label(r.directionKind)).join(', ')} (lý do ở từng dòng).` : '';
  const room = Math.floor((SUMMARY_MAX - head.length - tail.length) / keptKinds.length) - 1;
  const summary =
    head +
    keptKinds
      .map((k, at) => {
        const lead = `${label(k)}, vì sao chọn: `;
        return ` ${lead}${clip(keptLines[at].line, Math.max(room - lead.length, 40))}`;
      })
      .join('') +
    tail;
  const basis = [...new Set(kept.flatMap((e) => e.basis ?? []))];
  replaceItem(result, 'F4', {
    ...item,
    summary,
    entries: judged,
    kindsConsidered: [...keptLines, ...dropped].slice(0, aop.DIRECTION_KINDS.length),
    basis: [...new Set([...(item.basis ?? []), ...basis])].slice(0, 20),
  });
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
  groundDirections(result, knownIds(items), digest, items);
  groundRules(result);
  groundWatch(result, digest);
}
