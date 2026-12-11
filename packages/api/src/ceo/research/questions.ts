import { aop } from 'librechat-data-provider';
import { e1Ceiling } from './cash';

type ElementId = aop.ElementId;

interface Template {
  elementId: ElementId;
  question: string;
  acceptsRange: boolean;
  unit?: string;
  why: string;
  priority: 1 | 2 | 3;
  /**
   * Khi nào hỏi: `missing` (mặc định) khi yếu tố còn thiếu; `left` cả khi phần công khai đã điền nhưng còn một phần chỉ chủ biết
   * (dòng ghi "Còn lại cho chủ"); `watch` khi điểm xem lại (G7) đã có số theo dõi mà chủ chưa đặt mức lệch.
   */
  ask?: 'missing' | 'left' | 'watch' | 'figure';
  /** Số liệu công ty niêm yết đã công bố trong báo cáo tài chính: không hỏi chủ của công ty niêm yết. */
  public?: boolean;
}

/** Câu chữ đánh dấu phần chỉ chủ biết trong dòng D8, E3, E8. */
export const LEFT_FOR_OWNER = 'Còn lại cho chủ';

/**
 * Câu hỏi cho chủ khi một yếu tố còn thiếu, mỗi câu một việc. Số tiền cho phép trả lời bằng khoảng.
 * Số gợi ý cho D2 đến D5 do động cơ tính; ở đây chỉ hỏi chủ khi chưa có số nào.
 */
const TEMPLATES: readonly Template[] = [
  { elementId: 'C3', question: 'Công ty mình hiện có khoảng bao nhiêu người làm việc?', acceptsRange: false, unit: 'người', why: 'Số người quyết định chi phí lương và sức làm của cả kế hoạch.', priority: 1 },
  { elementId: 'C6', question: 'Doanh thu năm vừa rồi của công ty khoảng bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Làm mốc gốc cho mục tiêu doanh thu năm tới.', priority: 1 },
  { elementId: 'C6', question: 'Tiền mặt và tiền gửi ngân hàng hiện có khoảng bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Để biết công ty trụ được mấy tháng khi có biến cố.', priority: 1 },
  { elementId: 'E1', question: 'Trong số tiền mặt và tiền gửi đó, bao nhiêu dùng được ngay, không tính tiền đã hứa chi hay bị giữ lại (cổ tức đã duyệt, tiền ký quỹ, tiền đặt cọc)?', acceptsRange: true, unit: 'tỷ đồng', why: 'Đây là trần tiền của mọi phương án; chỉ anh/chị biết khoản nào đã hứa chi.', priority: 1, public: true, ask: 'figure' },
  { elementId: 'D4', question: 'Tổng nợ vay ngân hàng và trái phiếu hiện có khoảng bao nhiêu, trong đó bao nhiêu đến hạn trong 12 tháng tới?', acceptsRange: true, unit: 'tỷ đồng', why: 'Nợ đến hạn là khoản phải trả trước khi nghĩ tới hướng đi mới.', priority: 1, public: true },
  { elementId: 'E7', question: 'Các khoản vay đang có điều kiện gì: lãi suất, ngày đến hạn, tài sản bảo đảm, và mức nợ trên vốn mà ngân hàng cho phép?', acceptsRange: false, why: 'Điều kiện vay là trần cứng: vượt nó thì bị đòi nợ sớm.', priority: 2, public: true },
  { elementId: 'E6', question: 'Có khoản nào đã cam kết phải trả mà chưa trả hết không: thuê mặt bằng hay máy, hợp đồng mua tối thiểu, bảo lãnh cho bên khác, mỗi năm khoảng bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Cam kết cứng lấy đi một phần tiền trước khi có hướng đi mới.', priority: 2, public: true },
  { elementId: 'C6', question: 'Lãi gộp trên mỗi 100 đồng doanh thu khoảng bao nhiêu?', acceptsRange: true, unit: '%', why: 'Để tìm chỗ lợi nhuận bị rò.', priority: 3 },
  { elementId: 'D2', question: 'Trong năm nay, nếu kịch bản xấu xảy ra, anh/chị chịu lỗ tối đa bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Để đặt ngưỡng lỗ trong bảng rủi ro.', priority: 2 },
  { elementId: 'D3', question: 'Tài khoản luôn phải còn tiền đủ chi cho bao nhiêu tháng?', acceptsRange: true, unit: 'tháng', why: 'Để đặt mức tiền mặt tối thiểu.', priority: 2 },
  { elementId: 'E1', question: 'Hạn mức vay còn dùng được ở ngân hàng khoảng bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Vốn là trần cứng của mọi phương án.', priority: 2 },
  { elementId: 'D5', question: 'Một khách lớn nhất được chiếm tối đa bao nhiêu phần trăm doanh thu thì anh/chị còn yên tâm?', acceptsRange: true, unit: '%', why: 'Để cảnh báo khi quá phụ thuộc một khách.', priority: 3 },
  { elementId: 'C7', question: 'Máy móc, xưởng hoặc cửa hàng hiện đang dùng khoảng bao nhiêu phần trăm công suất?', acceptsRange: true, unit: '%', why: 'Để biết còn chỗ tăng sản lượng không.', priority: 3 },
  { elementId: 'E3', question: 'Việc nào đang thiếu người nhất mà anh/chị chưa tuyển được?', acceptsRange: false, why: 'Con người là trần cứng của kế hoạch.', priority: 3, ask: 'left' },
  { elementId: 'D8', question: 'Công ty có khóa trước tỷ giá, lãi suất hoặc giá nguyên liệu không, và khóa tới khi nào?', acceptsRange: false, why: 'Để biết biến động giá có đập thẳng vào lãi hay đã được che.', priority: 3, ask: 'left' },
  { elementId: 'E8', question: 'Nguồn hàng hay kho vận nào mà nếu đứt thì anh/chị phải dừng sản xuất hoặc giao hàng?', acceptsRange: false, why: 'Để đặt ràng buộc nguồn cung cho các phương án.', priority: 3, ask: 'left' },
  { elementId: 'G7', question: 'Các số đang theo dõi (tỷ giá, giá nguyên liệu, số ngày thu tiền...) lệch bao nhiêu phần trăm so với mức hiện tại thì anh/chị muốn xem lại kế hoạch?', acceptsRange: false, unit: '%', why: 'Mức lệch chịu được là của anh/chị; chưa có thì điểm xem lại chưa kích hoạt.', priority: 3, ask: 'watch' },
];

export const MAX_OPEN_QUESTIONS = 8;

/** Hồ sơ có số tiền dùng được (E1 hay tiền có khóa ở C6) để làm trần cho phương án. */
const hasMoney = (items: readonly aop.DossierItem[]): boolean => e1Ceiling(items) !== undefined;

/**
 * Hỏi những yếu tố nhóm C, D, E còn `missing` (và G7 khi chưa đặt mức lệch) (hoặc vắng), ưu tiên cao trước, tối đa 8 câu.
 * `skip`: yếu tố không được hỏi chủ, vì chưa đọc được (lượt tìm lỗi) hoặc vì đó là số liệu công ty niêm yết đã công bố.
 * `listed`: công ty niêm yết thì bỏ các câu về tiền dùng được, nợ vay, cam kết và điều kiện vay: báo cáo tài chính đã công bố các số đó.
 * `reserve`: yếu tố mà câu hỏi luôn nằm trong giới hạn tám câu khi yếu tố còn vắng (công ty chưa niêm yết: E1, D4, E6, E7); các câu khác nhường chỗ.
 */
export function buildOpenQuestions(items: readonly aop.DossierItem[], skip: ReadonlySet<ElementId> = new Set(), listed = false, reserve: readonly ElementId[] = []): aop.OpenQuestion[] {
  const byId = new Map(items.map((i) => [i.elementId, i]));
  const open = TEMPLATES.filter((t) => {
    if (skip.has(t.elementId) || (listed && t.public)) return false;
    const item = byId.get(t.elementId);
    const status = item?.status ?? 'missing';
    // Dòng E1 đã có chữ nhưng chưa có số tiền nào (cả E1 lẫn C6): phương án vẫn đang chờ số này, nên vẫn hỏi.
    if (t.ask === 'figure') return status === 'missing' || (status !== 'owner' && !hasMoney(items));
    if (t.ask === 'watch') return Boolean(item) && status !== 'owner' && status !== 'missing' && (item?.figures?.length ?? 0) > 0;
    if (t.ask === 'left' && item && status !== 'missing' && status !== 'owner') return item.summary.includes(LEFT_FOR_OWNER);
    return status === 'missing';
  });
  const waiting = awaitingQuestions(items);
  const all: aop.OpenQuestion[] = [
    ...waiting,
    ...open
      .map((t, order) => ({ t, order }))
      .sort((a, b) => a.t.priority - b.t.priority || a.order - b.order)
      .map(({ t }) => ({
        elementId: t.elementId,
        question: t.question,
        acceptsRange: t.acceptsRange,
        ...(t.unit ? { unit: t.unit } : {}),
        why: t.why,
        priority: t.priority,
      })),
  ];
  if (all.length <= MAX_OPEN_QUESTIONS || reserve.length === 0) return all.slice(0, MAX_OPEN_QUESTIONS);
  // Câu của yếu tố giữ chỗ vào trước; chỗ còn lại theo thứ tự cũ; danh sách giữ nguyên thứ tự ban đầu.
  const seen = new Set<ElementId>();
  const held = all.map((q, at) => ({ q, at })).filter(({ q }) => {
    if (!reserve.includes(q.elementId) || q.directionKind !== undefined || seen.has(q.elementId)) return false;
    seen.add(q.elementId);
    return true;
  });
  const chosen = new Set(held.slice(0, MAX_OPEN_QUESTIONS).map(({ at }) => at));
  for (let at = 0; at < all.length && chosen.size < MAX_OPEN_QUESTIONS; at++) chosen.add(at);
  return all.filter((_, at) => chosen.has(at));
}

/** Câu hỏi của các loại hướng đi chờ số từ chủ (F4, `kindsConsidered[].awaiting`): mỗi loại một câu, ưu tiên 2. */
function awaitingQuestions(items: readonly aop.DossierItem[]): aop.OpenQuestion[] {
  const f4 = items.find((i) => i.elementId === 'F4');
  if (!f4 || f4.status === 'missing') return [];
  return (f4.kindsConsidered ?? []).flatMap((r) =>
    r.awaiting && !r.kept
      ? [
          {
            elementId: 'F4' as const,
            question: r.awaiting.question,
            acceptsRange: true,
            ...(r.awaiting.unit ? { unit: r.awaiting.unit } : {}),
            why: `Để xếp hạng hướng đi ${aop.DIRECTION_KIND_LABELS[r.directionKind].toLowerCase()}: con số này chỉ anh/chị biết.`,
            priority: 2 as const,
            directionKind: r.directionKind,
          },
        ]
      : [],
  );
}
