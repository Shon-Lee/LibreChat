import { aop } from 'librechat-data-provider';

type SourceTag = aop.plan2.SourceTag;
type ArtifactId = aop.ArtifactId;

export interface DocLabel {
  id: ArtifactId;
  /** The sidebar name. */
  name: string;
  /** The document header title. */
  full: string;
  /** "Tài liệu này để làm gì", the first message of the chat column. */
  why: string;
}

/** The 11 documents in sidebar order; the order is `aop.ARTIFACT_IDS`. */
export const DOCS: DocLabel[] = [
  {
    id: 'today',
    name: 'Hôm nay',
    full: 'Hôm nay (Kế hoạch năm 2027 trên 1 trang)',
    why: 'Một trang để anh/chị duyệt: đích năm, khoảng hở, các thẻ thay đổi, tiền thấp nhất và 3 rủi ro lớn. Số nào cũng có nhãn nguồn, bấm vào là thấy nó từ đâu ra.',
  },
  {
    id: 'growth',
    name: 'Thị trường và tăng trưởng',
    full: 'Thị trường và tăng trưởng (Căn cứ của đích năm)',
    why: 'So đích của anh/chị với tốc độ thị trường. Phần nào cao hơn thị trường thì phải có thẻ thay đổi đứng sau, không thì chỉ là mong muốn.',
  },
  {
    id: 'leaks',
    name: 'Rò rỉ lợi nhuận',
    full: 'Rò rỉ lợi nhuận (Chỗ mất tiền và số giữ nhịp)',
    why: 'Chỗ công ty đang mất tiền mà không cần bán thêm cũng lấy lại được, và các số trưởng phòng giữ hằng tuần để tiền không rò.',
  },
  {
    id: 'data-chat',
    name: 'Trò chuyện và dữ liệu',
    full: 'Trò chuyện và dữ liệu (Thông tin gốc và nguồn)',
    why: 'Mọi con số app đang dùng và nguồn của nó: website, ước theo ngành, anh/chị nhập, hay app tự tính. Sửa ở đây là cả 11 tài liệu đổi theo.',
  },
  {
    id: 'sheet-1',
    name: '1. Danh mục hàng bán',
    full: '1. Danh mục hàng bán (Đích theo kênh và quý)',
    why: 'Đích năm chia theo từng kênh bán và từng quý, để mỗi trưởng phòng biết quý này phải đạt bao nhiêu.',
  },
  {
    id: 'sheet-2',
    name: '2. Vì sao doanh thu đổi',
    full: '2. Vì sao doanh thu đổi (Từ năm nay tới đích)',
    why: 'Từ doanh thu năm nay đi tới đích: mất gì, tự tăng bao nhiêu, phần còn thiếu do thẻ nào lấp.',
  },
  {
    id: 'sheet-3',
    name: '3. Công suất 3 kịch bản',
    full: '3. Công suất 3 kịch bản (Sức làm và kịch bản)',
    why: 'Đích này có làm nổi không: sức xưởng hoặc giờ người theo từng kỳ, và kết quả ở 3 kịch bản thận trọng, chuẩn, bứt phá.',
  },
  {
    id: 'sheet-4',
    name: '4. Lịch phối hợp 12 tháng',
    full: '4. Lịch phối hợp 12 tháng (Thẻ thay đổi, mốc và họp tháng)',
    why: 'Các thẻ thay đổi đủ 12 ô, mốc từng tháng, trang gửi từng phòng và cách họp tháng. Không theo dõi việc hằng ngày.',
  },
  {
    id: 'sheet-5',
    name: '5. Chi phí và nhân sự',
    full: '5. Chi phí và nhân sự (Ngân sách và người)',
    why: 'Chi phí nền, tiền cho từng thẻ, tài sản phải mua và số người từng bộ phận.',
  },
  {
    id: 'sheet-6',
    name: '6. Tiền mặt và lãi lỗ',
    full: '6. Tiền mặt và lãi lỗ (Lãi lỗ và tiền 12 tháng)',
    why: 'Lãi trước thuế và tiền cuối từng tháng: tháng nào thấp nhất, vì sao, còn cách ngưỡng bao xa.',
  },
  {
    id: 'sheet-7',
    name: '7. Rủi ro và 5 ngưỡng',
    full: '7. Rủi ro và 5 ngưỡng (Canh gì, chặn thế nào)',
    why: '5 ngưỡng app canh hằng tháng và 3 rủi ro lớn; rủi ro nào cũng có cách chặn và người canh.',
  },
];

export const DATA_DOC = 3;
export const CAL_DOC = 7;
export const CASH_DOC = 9;
export const CAP_DOC = 6;

export const SRC_LONG: Record<SourceTag, string> = {
  Web: 'Từ website công khai',
  Uoc: 'Ước theo ngành',
  Chu: 'Anh/chị nhập',
  Tinh: 'App tự tính',
  Chon: 'Anh/chị chọn',
};

export const SRC_SHORT: Record<SourceTag, string> = {
  Web: 'Web',
  Uoc: 'Ước',
  Chu: 'Chủ',
  Tinh: 'Tính',
  Chon: 'Chọn',
};

export const SOURCE_ORDER: SourceTag[] = ['Web', 'Uoc', 'Chu', 'Tinh', 'Chon'];

/** The seven research groups and how many items each has; `extra.bars` says how many are read. */
export const BAR_L: Array<[string, number]> = [
  ['A. Vĩ mô chung', 16],
  ['B. Yếu tố ảnh hưởng', 19],
  ['C. Bên trong công ty', 13],
  ['D. Tư thế rủi ro', 10],
  ['E. Ràng buộc', 10],
  ['F. Chiến lược', 12],
  ['G. Thực thi và theo dõi', 7],
];

export const SCEN = ['Thận trọng', 'Chuẩn', 'Bứt phá'] as const;

export const CAL_SUBS = ['Thẻ thay đổi', 'Lịch 12 tháng', 'Trang phòng', 'Họp tháng'] as const;

export const MONTHS = [
  'Đầu',
  'T1',
  'T2',
  'T3',
  'T4',
  'T5',
  'T6',
  'T7',
  'T8',
  'T9',
  'T10',
  'T11',
  'T12',
];

/** A figure in Vietnamese form: comma decimals and a true minus sign. */
export const fmt = (x: number, digits = 1): string =>
  `${x < -0.00001 ? '−' : ''}${Math.abs(x).toFixed(digits).replace('.', ',')}`;

/** Reads a figure written the Vietnamese way ("−3,1 tỷ") back into a number. */
export const parseFigure = (s: string): number => parseFloat(s.replace('−', '-').replace(',', '.'));

export const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** Joins class names, dropping the false ones; template literals lose their spaces to the formatter. */
export const cx = (...names: Array<string | false | null | undefined>): string =>
  names.filter(Boolean).join(' ');
