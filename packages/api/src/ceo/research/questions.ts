import { aop } from 'librechat-data-provider';

type ElementId = aop.ElementId;

interface Template {
  elementId: ElementId;
  question: string;
  acceptsRange: boolean;
  unit?: string;
  why: string;
  priority: 1 | 2 | 3;
}

/**
 * Câu hỏi cho chủ khi một yếu tố còn thiếu, mỗi câu một việc. Số tiền cho phép trả lời bằng khoảng.
 * Số gợi ý cho D2 đến D5 do động cơ tính; ở đây chỉ hỏi chủ khi chưa có số nào.
 */
const TEMPLATES: readonly Template[] = [
  { elementId: 'C3', question: 'Công ty mình hiện có khoảng bao nhiêu người làm việc?', acceptsRange: false, unit: 'người', why: 'Số người quyết định chi phí lương và sức làm của cả kế hoạch.', priority: 1 },
  { elementId: 'C6', question: 'Doanh thu năm vừa rồi của công ty khoảng bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Làm mốc gốc cho mục tiêu doanh thu năm tới.', priority: 1 },
  { elementId: 'C6', question: 'Tiền mặt và tiền gửi ngân hàng hiện có khoảng bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Để biết công ty trụ được mấy tháng khi có biến cố.', priority: 1 },
  { elementId: 'C6', question: 'Lãi gộp trên mỗi 100 đồng doanh thu khoảng bao nhiêu?', acceptsRange: true, unit: '%', why: 'Để tìm chỗ lợi nhuận bị rò.', priority: 2 },
  { elementId: 'D2', question: 'Trong năm nay, nếu kịch bản xấu xảy ra, anh/chị chịu lỗ tối đa bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Để đặt ngưỡng lỗ trong bảng rủi ro.', priority: 2 },
  { elementId: 'D3', question: 'Tài khoản luôn phải còn tiền đủ chi cho bao nhiêu tháng?', acceptsRange: true, unit: 'tháng', why: 'Để đặt mức tiền mặt tối thiểu.', priority: 2 },
  { elementId: 'E1', question: 'Hạn mức vay còn dùng được ở ngân hàng khoảng bao nhiêu?', acceptsRange: true, unit: 'tỷ đồng', why: 'Vốn là trần cứng của mọi phương án.', priority: 2 },
  { elementId: 'D5', question: 'Một khách lớn nhất được chiếm tối đa bao nhiêu phần trăm doanh thu thì anh/chị còn yên tâm?', acceptsRange: true, unit: '%', why: 'Để cảnh báo khi quá phụ thuộc một khách.', priority: 3 },
  { elementId: 'C7', question: 'Máy móc, xưởng hoặc cửa hàng hiện đang dùng khoảng bao nhiêu phần trăm công suất?', acceptsRange: true, unit: '%', why: 'Để biết còn chỗ tăng sản lượng không.', priority: 3 },
  { elementId: 'E3', question: 'Việc nào đang thiếu người nhất mà anh/chị chưa tuyển được?', acceptsRange: false, why: 'Con người là trần cứng của kế hoạch.', priority: 3 },
];

export const MAX_OPEN_QUESTIONS = 8;

/**
 * Hỏi những yếu tố nhóm C, D, E còn `missing` (hoặc vắng), ưu tiên cao trước, tối đa 8 câu.
 * `skip`: yếu tố không được hỏi chủ, vì chưa đọc được (lượt tìm lỗi) hoặc vì đó là số liệu công ty niêm yết đã công bố.
 */
export function buildOpenQuestions(items: readonly aop.DossierItem[], skip: ReadonlySet<ElementId> = new Set()): aop.OpenQuestion[] {
  const byId = new Map(items.map((i) => [i.elementId, i]));
  const open = TEMPLATES.filter((t) => {
    if (skip.has(t.elementId)) return false;
    const status = byId.get(t.elementId)?.status ?? 'missing';
    return status === 'missing';
  });
  return open
    .map((t, order) => ({ t, order }))
    .sort((a, b) => a.t.priority - b.t.priority || a.order - b.order)
    .slice(0, MAX_OPEN_QUESTIONS)
    .map(({ t }) => ({
      elementId: t.elementId,
      question: t.question,
      acceptsRange: t.acceptsRange,
      ...(t.unit ? { unit: t.unit } : {}),
      why: t.why,
      priority: t.priority,
    }));
}
