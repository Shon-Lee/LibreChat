import { foldVietnamese } from 'librechat-data-provider';
import type { CompanyMeta, SiteSeed } from './store';

const NOT_LISTED = /\b(chua|khong|phi|ngoai) (duoc )?niem yet\b/;
const LISTED = /\b(hose|hnx|upcom)\b|\bniem yet\b|\bma (chung khoan|co phieu)\b|\bquan he co dong\b|\binvestor relations\b|\bdai hoi (dong )?co dong\b/;
/** Hình thức pháp lý mà công ty niêm yết không dùng: TNHH, một thành viên, tư nhân, hộ kinh doanh. */
const PRIVATE_FORM = /\b(tnhh|mtv|co\W{0,3}ltd|llc|limited|tu nhan|ho kinh doanh)\b/;

const fold = (text: string): string => foldVietnamese(text).toLowerCase().replace(/[-_/]+/g, ' ');

/**
 * Công ty niêm yết hay chưa, đoán trước khi chạy lượt tìm để lời nhắc đi đúng nhánh nguồn: từ điều đã biết về công ty (lần chạy trước),
 * rồi từ chữ trên website (tên, tóm tắt, trang đã đọc) và chữ chủ viết. Không có dấu hiệu nào thì `undefined`: lời nhắc mang cả hai nhánh.
 * Chỉ là gợi ý cho lời nhắc; công ty có niêm yết hay không vẫn do lượt tìm công ty kết luận.
 */
export function listingHint(meta: CompanyMeta | undefined, seed: SiteSeed | undefined, ownerText?: string): boolean | undefined {
  if (typeof meta?.listed === 'boolean') return meta.listed;
  if (meta?.ticker) return true;
  const text = fold([seed?.companyName, seed?.summary, ...(seed?.pagesRead ?? []), ...(seed?.products ?? []), ownerText].filter(Boolean).join(' '));
  if (NOT_LISTED.test(text)) return false;
  if (LISTED.test(text)) return true;
  return PRIVATE_FORM.test(fold(seed?.companyName ?? '')) ? false : undefined;
}
