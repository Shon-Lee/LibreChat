import type { Dossier, DossierFigure, DossierItem, DossierSource, ElementId } from '../dossier';

/**
 * Hồ sơ thử cho một tập đoàn niêm yết lớn (dựng theo báo cáo thường niên 2024 của Hòa Phát).
 * Chỉ doanh thu hợp nhất 138.855 tỷ và 32.780 nhân sự là số đề bài đã chốt; các số còn lại là số thử,
 * nhất quán với nhau để kiểm động cơ, không phải số công bố.
 */
export const REPORT_2024: DossierSource = {
  title: 'Báo cáo thường niên 2024',
  url: 'https://example.test/hoaphat/bao-cao-thuong-nien-2024.pdf#page=12',
  page: 12,
  publishedAt: '2025-03',
};
const SITE: DossierSource = { title: 'Trang web công ty', url: 'https://example.test/hoaphat', publishedAt: '2025' };
const MACRO: DossierSource = { title: 'Bản tin vĩ mô tháng 11/2025', url: 'https://example.test/vimo/2025-11', publishedAt: '2025-11' };
const INDUSTRY: DossierSource = { title: 'Báo cáo ngành thép 2025', url: 'https://example.test/nganh-thep/2025', publishedAt: '2025' };

const fig = (label: string, value: number, unit: string, period: string, consolidated?: boolean): DossierFigure => ({
  label,
  value,
  unit,
  period,
  ...(consolidated === undefined ? {} : { consolidated }),
});
const range = (label: string, low: number, high: number, unit: string, period: string): DossierFigure => ({
  label,
  low,
  high,
  unit,
  period,
});

const sourced = (
  elementId: ElementId,
  summary: string,
  sources: DossierSource[],
  extra: Partial<DossierItem> = {},
): DossierItem => ({ elementId, status: 'sourced', summary, sources, ...extra });

const owner = (elementId: ElementId, summary: string, figures: DossierFigure[]): DossierItem => ({
  elementId,
  status: 'owner',
  summary,
  figures,
});

export const hoaPhatDossier: Dossier = {
  id: 'hoaphat-2024',
  host: 'hoaphat.example.test',
  companyName: 'Tập đoàn Hòa Phát',
  industry: { label: 'Sản xuất thép', archetype: 'manufacturing_b2b' },
  createdAt: '2026-12-10T08:00:00.000Z',
  items: [
    sourced('C1', 'Công ty cổ phần niêm yết trên sàn HOSE, báo cáo thường niên công bố hằng năm.', [REPORT_2024]),
    sourced('C2', 'Tập đoàn có nhiều công ty thành viên, công ty mẹ nắm cổ phần các công ty con.', [REPORT_2024], {
      entries: [],
    }),
    sourced('C3', 'Quy mô nhân sự và cơ sở sản xuất công bố trong báo cáo thường niên.', [REPORT_2024], {
      figures: [
        fig('Số nhân sự', 32780, 'người', '2024', true),
        fig('Số nhà máy', 10, 'nhà máy', '2024'),
      ],
    }),
    sourced('C5', 'Các mảng kinh doanh chính của tập đoàn.', [REPORT_2024], {
      entries: [
        { kind: 'segment', name: 'Thép', revenue: '107.710 tỷ đồng năm 2024' },
        { kind: 'segment', name: 'Nông nghiệp', revenue: '13.380 tỷ đồng năm 2024' },
        { kind: 'segment', name: 'Bất động sản', revenue: '2.050 tỷ đồng năm 2024' },
        { kind: 'segment', name: 'Điện máy gia dụng' },
      ],
    }),
    sourced('C6', 'Kết quả tài chính hợp nhất ba năm gần nhất.', [REPORT_2024], {
      figures: [
        fig('Doanh thu', 118953, 'tỷ đồng', '2023', true),
        fig('Lợi nhuận sau thuế', 6800, 'tỷ đồng', '2023', true),
        fig('Doanh thu', 138855, 'tỷ đồng', '2024', true),
        fig('Lợi nhuận gộp', 15500, 'tỷ đồng', '2024', true),
        fig('Lợi nhuận trước lãi vay và thuế', 14100, 'tỷ đồng', '2024', true),
        fig('Lợi nhuận sau thuế', 12021, 'tỷ đồng', '2024', true),
        fig('Chi phí lãi vay', 2400, 'tỷ đồng', '2024', true),
        fig('Nợ vay', 62000, 'tỷ đồng', '2024', true),
        fig('Vốn chủ sở hữu', 120000, 'tỷ đồng', '2024', true),
        fig('Tiền và tương đương tiền', 26000, 'tỷ đồng', '2024', true),
        fig('Doanh thu', 50000, 'tỷ đồng', '2024', false),
      ],
    }),
    sourced('C7', 'Các nhà máy thép chạy gần hết công suất ở quý cao điểm.', [REPORT_2024], {
      figures: [fig('Mức sử dụng công suất', 78, '%', '2024')],
    }),
    sourced('C12', 'Kế hoạch năm 2025 đã công bố với cổ đông.', [REPORT_2024], {
      figures: [
        fig('Kế hoạch doanh thu', 160000, 'tỷ đồng', '2025'),
        fig('Kế hoạch lợi nhuận sau thuế', 15000, 'tỷ đồng', '2025'),
      ],
    }),
    sourced('A3', 'Lãi suất cho vay doanh nghiệp quanh mức này.', [MACRO], {
      figures: [range('Lãi suất cho vay doanh nghiệp', 6.5, 8, '%', '11/2025')],
      affects: ['finance.interest'],
    }),
    sourced('A4', 'Tỷ giá USD/VND tăng so với đầu năm.', [MACRO], {
      figures: [fig('Tỷ giá thay đổi', 3, '%', '2025')],
      affects: ['finance.fx'],
    }),
    sourced('A6', 'Giá điện công nghiệp được điều chỉnh tăng.', [MACRO], {
      figures: [fig('Giá điện thay đổi', 4.8, '%', '2025')],
      affects: ['cost.energy'],
    }),
    sourced('A11', 'Lương tối thiểu vùng và mặt bằng lương tăng.', [MACRO], {
      figures: [fig('Tăng lương', 7, '%', '2025')],
      affects: ['cost.wage'],
    }),
    sourced('B3', 'Sản lượng thép toàn ngành năm tới nằm trong khoảng này.', [INDUSTRY], {
      figures: [range('Tăng trưởng sản lượng ngành', 2, 9, '%', '2025')],
      affects: ['revenue.volume'],
    }),
    sourced('B4', 'Tiêu thụ thép dồn vào nửa cuối năm.', [INDUSTRY], {
      figures: [
        fig('Tỷ trọng quý 1', 0.22, 'ratio', '2024'),
        fig('Tỷ trọng quý 2', 0.25, 'ratio', '2024'),
        fig('Tỷ trọng quý 3', 0.26, 'ratio', '2024'),
        fig('Tỷ trọng quý 4', 0.27, 'ratio', '2024'),
      ],
    }),
    sourced('B5', 'Giá quặng sắt và than cốc làm nguyên liệu tăng.', [INDUSTRY], {
      figures: [fig('Giá quặng sắt nguyên liệu thay đổi', 6, '%', '2025')],
      affects: ['cost.input'],
    }),
    sourced('B6', 'Giá bán thép xây dựng nhích lên.', [INDUSTRY], {
      figures: [fig('Giá bán ngành thép thay đổi', 2, '%', '2025')],
      affects: ['revenue.price'],
    }),
    sourced('B19', 'Số chuẩn của các công ty thép niêm yết.', [INDUSTRY], {
      figures: [
        fig('Biên lãi gộp trung vị', 12, '%', '2024'),
        fig('Nợ vay trên lãi trước lãi vay', 3.5, 'lần', '2024'),
        fig('Số tháng tiền mặt', 3, 'tháng', '2024'),
        fig('Khách hàng lớn nhất', 10, '%', '2024'),
      ],
    }),
    {
      elementId: 'D1',
      status: 'inferred',
      summary: 'Mục tiêu số 1 là giữ lãi ròng ổn định trong khi mở rộng công suất.',
      basis: ['C12', 'C6'],
      suggested: true,
    },
    owner('E1', 'Vốn dùng được cho đầu tư năm tới.', [
      fig('Tiền dùng được', 20000, 'tỷ đồng', '2025'),
      fig('Hạn mức vay còn lại', 10000, 'tỷ đồng', '2025'),
    ]),
    owner('E3', 'Tuyển thêm không quá mức này.', [fig('Số người tuyển thêm tối đa', 500, 'người', '2025')]),
    owner('E5', 'Dịp Tết không khởi động việc mới.', [range('Không khởi động việc mới: Tết', 1, 2, 'tháng', '2025')]),
    owner('E9', 'Đội quản lý gánh được hai việc lớn cùng lúc.', [fig('Số việc lớn làm ngay tối đa', 2, 'việc', '2025')]),
  ],
  openQuestions: [
    {
      elementId: 'D2',
      question: 'Mức lỗ tối đa anh/chị chấp nhận trong một năm là bao nhiêu? Anh/chị có thể nói một khoảng.',
      acceptsRange: true,
      unit: 'tỷ đồng',
      why: 'Cần để đặt ngưỡng lỗ ở Bảng 7.',
      priority: 1,
    },
  ],
  failures: [],
};
