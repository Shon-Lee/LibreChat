import type { aop } from 'librechat-data-provider';

type ElementId = aop.ElementId;
type Item = aop.DossierItem;

/** Các yếu tố mà lượt đọc công ty và lượt đọc luật điền từ nguồn công khai của chính công ty: số vắng ở đây là chỗ lượt báo chí phải tìm lại. */
export const PRESS_SCOPE: readonly ElementId[] = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13', 'D4', 'D5', 'D6', 'D8', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'F2', 'F12'];

/** Lượt hai chỉ chạy khi hơn một phần ba số yếu tố trên còn vắng sau lượt đầu. */
export const PRESS_SHARE = 1 / 3;
/** Một lượt hai không hỏi quá chừng này yếu tố, để lời nhắc và câu trả lời gọn. */
export const PRESS_MAX = 14;

const absent = (items: readonly Item[], id: ElementId): boolean => {
  const item = items.find((i) => i.elementId === id);
  return !item || item.status === 'missing';
};

/** Mã các yếu tố còn vắng, hoặc rỗng khi chưa quá một phần ba. Thứ tự theo `PRESS_SCOPE`. */
export function pressTargets(items: readonly Item[]): ElementId[] {
  const missing = PRESS_SCOPE.filter((id) => absent(items, id));
  return missing.length > PRESS_SCOPE.length * PRESS_SHARE ? missing.slice(0, PRESS_MAX) : [];
}

/** Dòng lượt hai tìm được thay cho dòng vắng; dòng đã có thì không đụng tới. */
export function foundByPress(base: Item | undefined, extra: Item): Item | undefined {
  if (extra.status === 'missing') return undefined;
  if (base && base.status !== 'missing') return undefined;
  return extra;
}
