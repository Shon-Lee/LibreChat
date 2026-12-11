import { aop, foldVietnamese } from 'librechat-data-provider';

type Fig = aop.DossierFigure;
type Src = aop.DossierSource;

const fold = (text: string): string => foldVietnamese(text).toLowerCase();

/** Kỳ ghi cho số lấy từ trang không ghi ngày. */
export const UNDATED = 'không rõ ngày';
export const UNDATED_NOTE = 'Trang nguồn không ghi ngày (trang của công ty, tin tuyển dụng hay trang liệt kê), nên số này không rõ ngày; chưa có trang nào có ngày cho cùng số đo, và khi có thì số có ngày được ưu tiên.';

/** Trang tuyển dụng, rao vặt, danh bạ: thường không ghi ngày, và con số trên đó không nói về kỳ nào. */
const UNDATED_PAGE = /tuyen-dung|tuyendung|\/careers?(\/|$)|\/jobs?(\/|$)|viec-lam|vieclam|ung-tuyen|rao-vat|tin-dang|danh-ba|yellowpages|directory|topcv|vietnamworks|careerbuilder|itviec|chotot|batdongsan|linkedin\.com\/jobs/i;

/** Nguồn không có ngày công bố mà địa chỉ là trang tuyển dụng, rao vặt hay danh bạ. */
export function undatedSource(source: Src): boolean {
  return !source.publishedAt && UNDATED_PAGE.test(source.url);
}

export interface DatedFigures {
  figures: Fig[];
  /** Số có kỳ "không rõ ngày" sau khi xét (do model ghi hay do code đặt). */
  undated: Fig[];
  /** Số không rõ ngày bị bỏ vì một số có ngày đã cho cùng số đo. */
  beaten: Fig[];
}

const measure = (f: Fig): string => `${fold(f.label)}|${f.unit.toLowerCase()}`;

/**
 * Trang không ghi ngày (tin tuyển dụng, trang liệt kê) không bao giờ đặt kỳ cho một con số: khi mọi nguồn của dòng đều là loại đó,
 * mọi số của dòng mang kỳ "không rõ ngày", dù mô hình ghi kỳ nào. Giữa hai số cùng số đo trong dòng, số có kỳ rõ thắng số "không rõ ngày".
 * Dòng có ít nhất một nguồn có ngày giữ kỳ mô hình ghi.
 */
export function datedFigures(figures: readonly Fig[], sources: readonly Src[]): DatedFigures {
  const allUndated = sources.length > 0 && sources.every(undatedSource);
  const marked = allUndated ? figures.map((f) => (f.period === UNDATED ? f : { ...f, period: UNDATED })) : [...figures];
  const datedMeasures = new Set(marked.filter((f) => f.period !== UNDATED).map(measure));
  const beaten = marked.filter((f) => f.period === UNDATED && datedMeasures.has(measure(f)));
  const kept = marked.filter((f) => !beaten.includes(f));
  return { figures: kept, undated: kept.filter((f) => f.period === UNDATED), beaten };
}
