import { aop } from 'librechat-data-provider';

type ElementId = aop.ElementId;

/** Tên và việc phải tìm của từng yếu tố, lấy từ khung 87 yếu tố đã chốt. Chỉ dùng để dựng lời nhắc. */
export const ELEMENT_BRIEFS: Readonly<Record<ElementId, { name: string; ask: string }>> = {
  A1: { name: 'Tăng trưởng kinh tế', ask: 'GDP quý gần nhất, dự báo năm tới của Chính phủ và tổ chức quốc tế' },
  A2: { name: 'Lạm phát', ask: 'chỉ số giá tiêu dùng mới nhất, giá các nhóm hàng liên quan tới ngành của công ty' },
  A3: { name: 'Lãi suất và tín dụng', ask: 'lãi vay doanh nghiệp phổ biến, tăng trưởng tín dụng, chủ trương của Ngân hàng Nhà nước' },
  A4: { name: 'Tỷ giá', ask: 'USD/VND và xu hướng 12 tháng' },
  A5: { name: 'Sức mua', ask: 'tổng mức bán lẻ hàng hóa và dịch vụ, niềm tin tiêu dùng' },
  A6: { name: 'Giá năng lượng', ask: 'giá xăng dầu, điện, gas' },
  A7: { name: 'Đầu tư công và vốn nước ngoài', ask: 'tiến độ giải ngân đầu tư công, vốn FDI đăng ký và thực hiện' },
  A8: { name: 'Xuất nhập khẩu và thuế quan', ask: 'kim ngạch xuất nhập khẩu, thị trường lớn, thuế quan của nước mua hàng (ví dụ thuế đối ứng của Mỹ)' },
  A9: { name: 'Hiệp định thương mại', ask: 'ưu đãi thuế từ EVFTA, CPTPP, RCEP đang hiệu lực' },
  A10: { name: 'Thuế và chính sách chung', ask: 'thuế thu nhập doanh nghiệp, thuế giá trị gia tăng, hóa đơn điện tử, gói giãn giảm thuế đang hiệu lực' },
  A11: { name: 'Lao động và lương', ask: 'lương tối thiểu vùng đang áp dụng, thị trường lao động, mức tăng lương' },
  A12: { name: 'Dân số', ask: 'cơ cấu độ tuổi, thu nhập bình quân, đô thị hóa' },
  A13: { name: 'Xã hội và thói quen', ask: 'mua online, tiêu dùng xanh, quan tâm sức khỏe' },
  A14: { name: 'Công nghệ chung', ask: 'tự động hóa, thanh toán số, thương mại điện tử, ứng dụng trí tuệ nhân tạo trong doanh nghiệp' },
  A15: { name: 'Môi trường và khí hậu', ask: 'thời tiết cực đoan, cam kết phát thải ròng bằng 0, thuế carbon biên giới của EU' },
  A16: { name: 'Chính trị và luật chung', ask: 'luật mới có hiệu lực trong năm tới, sắp xếp bộ máy nhà nước' },
  B1: { name: 'Quy mô và tăng trưởng ngành', ask: 'sản lượng hoặc doanh thu toàn ngành 3 năm gần nhất, dự báo năm tới' },
  B2: { name: 'Động lực cầu', ask: 'cầu của ngành phụ thuộc vào những gì và các yếu tố đó đang lên hay xuống' },
  B3: { name: 'Chu kỳ ngành', ask: 'ngành đang lên, đỉnh, xuống hay đáy; dấu hiệu nào cho biết' },
  B4: { name: 'Mùa vụ', ask: 'tháng cao điểm và thấp điểm, lấy từ báo cáo quý của công ty niêm yết cùng ngành' },
  B5: { name: 'Giá đầu vào chính', ask: '3 đến 5 nguyên liệu chiếm phần lớn giá vốn, giá hiện tại, xu hướng 12 tháng' },
  B6: { name: 'Giá bán của ngành', ask: 'giá bán bình quân đang tăng hay giảm, ai dẫn giá' },
  B7: { name: 'Cung toàn ngành', ask: 'công suất toàn ngành, đang dư hay thiếu, nhà máy mới sắp chạy' },
  B8: { name: 'Hàng nhập và phòng vệ thương mại', ask: 'hàng nhập cạnh tranh; thuế chống bán phá giá đang áp hoặc đang điều tra, trong nước và ở nước khách xuất tới' },
  B9: { name: 'Năm lực cạnh tranh', ask: 'sức ép từ khách mua, nhà cung cấp, đối thủ mới, hàng thay thế, cạnh tranh trong ngành; mỗi lực chấm mạnh, vừa hay yếu kèm lý do' },
  B10: { name: 'Đối thủ chính', ask: '5 đến 7 doanh nghiệp lớn của ngành, kể cả đầu ngành: tên, website, quy mô, thị phần hoặc thứ hạng toàn quốc và theo vùng lấy từ báo cáo ngành hay báo cáo phân tích (ghi nguồn), giá; niêm yết thì lấy số từ báo cáo tài chính' },
  B11: { name: 'So với đối thủ', ask: 'công ty mạnh hơn, yếu hơn đối thủ ở đâu' },
  B12: { name: 'Hàng thay thế', ask: 'sản phẩm khác giải cùng nhu cầu' },
  B13: { name: 'Khách hàng và nhu cầu', ask: 'nhóm khách, vì sao họ mua, nhu cầu đang đổi thế nào' },
  B14: { name: 'Quy định riêng ngành', ask: 'giấy phép, điều kiện kinh doanh, văn bản có số hiệu, năm ban hành và ngày hiệu lực' },
  B15: { name: 'Tiêu chuẩn và chứng nhận', ask: 'tiêu chuẩn sản phẩm, an toàn thực phẩm, chứng nhận cần để xuất khẩu, kèm số hiệu' },
  B16: { name: 'Công nghệ riêng ngành', ask: 'công nghệ mới làm đổi giá thành hoặc chất lượng' },
  B17: { name: 'Kênh phân phối', ask: 'kênh phổ biến, chiết khấu từng kênh, khách đang chuyển kênh nào' },
  B18: { name: 'Sở hữu trí tuệ', ask: 'nhãn hiệu, bằng sáng chế, tranh chấp trong ngành' },
  B19: { name: 'Số chuẩn của ngành', ask: 'biên lãi gộp, ngày tồn kho, ngày thu tiền, doanh thu mỗi người, nợ trên vốn của nhóm công ty niêm yết cùng ngành, lấy từ báo cáo tài chính của các công ty đó' },
  C1: { name: 'Hồ sơ pháp lý', ask: 'tên đầy đủ, mã số thuế, năm lập, vốn điều lệ, ngành nghề, trụ sở, nhà máy' },
  C2: { name: 'Sở hữu và tập đoàn', ask: 'công ty mẹ, công ty con, công ty liên kết, cổ đông lớn, có niêm yết không (mã chứng khoán)' },
  C3: { name: 'Quy mô thật', ask: 'số nhân sự (lấy từ báo cáo thường niên hoặc thuyết minh báo cáo tài chính), số nhà máy, chi nhánh, cửa hàng' },
  C4: { name: 'Mô hình kinh doanh', ask: 'bán gì, cho ai, qua kênh nào, thu tiền thế nào' },
  C5: { name: 'Mảng kinh doanh', ask: 'các mảng với doanh thu và lợi nhuận từng mảng, lấy từ thuyết minh báo cáo bộ phận trong báo cáo tài chính; mỗi mảng một dòng entries kind=segment' },
  C6: { name: 'Sức khỏe tài chính 3 năm', ask: 'doanh thu, lãi gộp, lãi ròng, nợ vay, dòng tiền kinh doanh, hàng tồn kho, phải thu của 3 năm gần nhất; tiền thì ghi HAI số riêng mỗi năm: "Tiền và tương đương tiền" (key cash) và "Tiền gửi có kỳ hạn và đầu tư ngắn hạn giữ đến đáo hạn" ở tài sản ngắn hạn (key term_deposits); tập đoàn dùng số hợp nhất' },
  C7: { name: 'Vận hành và công suất', ask: 'công suất thiết kế, mức đang dùng, chỗ nghẽn' },
  C8: { name: 'Mốc so sánh vận hành', ask: 'ngày tồn kho, ngày thu tiền của công ty, đặt cạnh số chuẩn ngành' },
  C9: { name: 'Hệ thống và dữ liệu', ask: 'công ty công bố đang dùng phần mềm gì' },
  C10: { name: 'Năng lực lõi', ask: 'mỗi năng lực xếp tạo khác biệt, phổ thông hay sắp bỏ' },
  C11: { name: 'Chuỗi tạo ra tiền', ask: 'từ nhận đơn tới thu tiền: chỗ chậm, chỗ rò (chỉ khi báo cáo nêu)' },
  C12: { name: 'Kế hoạch đã công bố', ask: 'chỉ tiêu doanh thu, lợi nhuận, cổ tức trong nghị quyết đại hội đồng cổ đông gần nhất' },
  C13: { name: 'Tin gần đây', ask: 'dự án mới, kiện tụng, đổi lãnh đạo, bị xử phạt trong 12 tháng qua' },
  D1: { name: 'Mục tiêu số 1 lúc này', ask: 'chọn một: tăng doanh thu, giữ biên lãi, giữ tiền mặt, đúng luật, hay khách hài lòng' },
  D2: { name: 'Mức lỗ tối đa chấp nhận', ask: 'số tiền tối đa có thể mất trong năm' },
  D3: { name: 'Tiền mặt tối thiểu', ask: 'số tháng chi phí phải luôn còn trong tài khoản' },
  D4: { name: 'Nợ vay tối đa', ask: 'nợ vay so với vốn chủ, so với lợi nhuận trước lãi vay' },
  D5: { name: 'Tập trung khách hàng', ask: 'một khách lớn nhất được chiếm tối đa bao nhiêu phần doanh thu' },
  D6: { name: 'Tập trung nguồn hàng và thị trường', ask: 'phụ thuộc một nhà cung cấp, một nước xuất khẩu tới mức nào (từ thuyết minh báo cáo tài chính)' },
  D7: { name: 'Khẩu vị với việc mới', ask: 'thử nhỏ trước hay làm lớn ngay' },
  D8: { name: 'Phòng ngừa tỷ giá, lãi suất, giá nguyên liệu', ask: 'mục quản lý rủi ro tài chính trong thuyết minh báo cáo tài chính nào cũng có: nêu rủi ro tỷ giá, lãi suất, giá hàng hóa công ty tự nhận, công cụ phòng ngừa nếu có, hay công ty để trôi; câu "không dùng công cụ phòng ngừa" cũng là dữ kiện' },
  D9: { name: 'Ranh giới không vượt', ask: 'những điều không làm dù lời' },
  D10: { name: 'Khẩu vị từng mảng', ask: 'mỗi mảng được chịu rủi ro khác nhau' },
  E1: { name: 'Vốn', ask: 'tiền dùng được: ghi riêng "Tiền và tương đương tiền" (key cash) và "Tiền gửi có kỳ hạn ghi ở đầu tư ngắn hạn" (key term_deposits), không cộng gộp; hạn mức vay còn lại, tài sản thế chấp, khả năng gọi thêm vốn (từ báo cáo tài chính)' },
  E2: { name: 'Công suất', ask: 'máy, dây chuyền, mặt bằng, kho, xe; công suất công bố' },
  E3: { name: 'Con người', ask: 'số người (lấy từ C3), mặt bằng lương thị trường (lấy từ A11), kế hoạch tuyển hay cắt giảm công ty đã công bố; kỹ năng còn thiếu và thời gian tuyển thường chỉ chủ biết nên ghi vào phần còn lại cho chủ' },
  E4: { name: 'Pháp lý và giấy phép', ask: 'giấy phép công ty đang giữ hoặc cần, thời gian xin phép, đánh giá tác động môi trường' },
  E5: { name: 'Thời gian và mùa vụ', ask: 'hạn cứng: Tết, mùa xây dựng, mùa thu hoạch, mùa tuyển sinh' },
  E6: { name: 'Hợp đồng đang ràng buộc', ask: 'hợp đồng dài hạn, độc quyền, giá cố định' },
  E7: { name: 'Cam kết với ngân hàng và cổ đông', ask: 'điều kiện khoản vay, cam kết cổ tức, việc phải qua đại hội cổ đông (từ báo cáo tài chính)' },
  E8: { name: 'Chuỗi cung ứng và phân phối', ask: 'nhà cung cấp lớn nhất (thuyết minh bên liên quan nêu rõ), nguồn cung đơn lẻ, vị trí nhà máy và kho, hệ thống phân phối công ty công bố; thời gian giao hàng và kho vận thật chỉ chủ biết nên ghi vào phần còn lại cho chủ' },
  E9: { name: 'Sức của đội quản lý', ask: 'đội đang gánh được bao nhiêu việc lớn cùng lúc' },
  E10: { name: 'Thiếu số liệu', ask: 'số liệu nào chưa có thì kế hoạch không đo được' },
  F1: { name: 'Tầm nhìn 3 đến 5 năm', ask: 'nháp tầm nhìn soạn từ lời công ty đã công bố và kết quả nghiên cứu; chủ sẽ sửa' },
  F2: { name: 'Sứ mệnh', ask: 'một câu sứ mệnh (và tầm nhìn nếu có) công ty tự công bố ở báo cáo thường niên hoặc trang giới thiệu của website; trích nguyên văn, nguồn là trang đó; công ty không công bố thì missing' },
  F3: { name: 'Người liên quan', ask: 'ai ủng hộ, ai phải hỏi, ai có thể cản, ai quyết cuối' },
  F4: { name: 'Các hướng đi', ask: '2 đến 3 hướng đi; mỗi hướng có 3 phương án: 0 giữ nguyên, A, B' },
  F5: { name: 'Tác động lên vận hành', ask: 'mỗi phương án cần thêm máy, người, vốn bao nhiêu' },
  F6: { name: 'Hướng dài hạn đã chọn', ask: 'hướng nào và vì sao' },
  F7: { name: 'Đồng bộ các bộ phận', ask: 'bán hàng, sản xuất, tài chính, nhân sự đi cùng một hướng' },
  F8: { name: 'Cơ cấu tổ chức', ask: 'có cần thêm hay bớt bộ phận' },
  F9: { name: 'Mục tiêu năm và mốc gốc', ask: 'mục tiêu đặt trên số thật năm trước' },
  F10: { name: 'Chiến lược từng mảng', ask: 'mỗi mảng giữ, đẩy hay thu hẹp' },
  F11: { name: 'Trải nghiệm khách', ask: 'điểm chạm, chân dung khách, chỗ khách hay phàn nàn' },
  F12: { name: 'Tái cấu trúc, mua bán', ask: 'tin mua lại, sáp nhập, tách hoặc bán bớt mảng của công ty và của ngành' },
  G1: { name: 'Việc lớn và thứ tự', ask: 'danh sách việc lớn' },
  G2: { name: 'Làm ngay, làm tiếp, làm sau', ask: '4 làn: kinh doanh, số liệu, công cụ, con người' },
  G3: { name: 'Thước đo', ask: 'động lực giá trị và mốc gốc' },
  G4: { name: 'Rủi ro và cơ hội', ask: 'mỗi dòng: vì sao, khả năng xảy ra, mức thiệt, cách giảm (gợi ý một câu); ít nhất 5 rủi ro, mỗi dòng có đường dẫn nguồn. Người giữ việc do chủ chọn, không điền' },
  G5: { name: 'Nguyên tắc', ask: '5 đến 10 luật kiểm được, kể cả các cách làm vận hành như duyệt báo giá hay mua nguyên liệu' },
  G6: { name: 'Ngoại lệ có hạn', ask: 'lệch luật nào, vì sao, ai chịu, hết hạn ngày nào' },
  G7: { name: 'Điểm xem lại', ask: 'các số cần theo dõi: mỗi số là giá trị hiện tại đã có nguồn; mức lệch chịu được là của chủ, không tự đặt' },
};

/** Bốn lượt tìm web và lượt tổng hợp. Mỗi mã thuộc đúng một lượt, trừ A15, A16 (lượt luật bổ sung phần riêng của công ty). */
export const SECTION_KEYS = ['macro', 'industry', 'company', 'regulation', 'synthesis'] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

const range = (letter: aop.ElementGroupLetter): ElementId[] => aop.elementsOfGroup(letter);

export const SECTION_ELEMENTS: Readonly<Record<SectionKey, readonly ElementId[]>> = {
  macro: range('A'),
  // B11 (so với đối thủ) nói về một công ty cụ thể nên do lượt tổng hợp làm; lượt ngành dùng chung giữa các công ty.
  industry: range('B').filter((id) => !['B11', 'B14', 'B15', 'B18'].includes(id)),
  // F2 (sứ mệnh) và F12 (tin mua bán) đọc cùng trang với nhóm C: báo cáo thường niên, trang giới thiệu, tin gần đây.
  company: [...range('C'), 'F2', 'F12'],
  regulation: ['B14', 'B15', 'B18', 'A15', 'A16', 'G4', 'D6', 'D8', 'E1', 'E2', 'E3', 'E4', 'E5', 'E7', 'E8'],
  synthesis: ['F1', 'F4', 'G5', 'G7', 'D1', 'B11'],
};

const chunk = (ids: readonly ElementId[], size: number): ElementId[][] => {
  const out: ElementId[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
};

/**
 * Mỗi lượt tìm chia thành các lát nhỏ chạy song song: một lượt 16 mục mất hơn bốn phút và bị cổng chặn,
 * còn mỗi lát 3 đến 5 mục xong trong khoảng một phút.
 */
export const SECTION_SLICES: Readonly<Record<SectionKey, readonly (readonly ElementId[])[]>> = {
  macro: chunk(SECTION_ELEMENTS.macro, 4),
  // Đối thủ (B10) cần nhiều lần tìm nên chỉ đi cùng hai mục nhẹ.
  industry: [
    ['B1', 'B2', 'B3', 'B4'],
    ['B5', 'B6', 'B7', 'B8'],
    ['B9', 'B10', 'B12'],
    ['B13', 'B16', 'B17', 'B19'],
  ],
  // Mỗi lát đọc cùng một nơi: báo cáo tài chính (C5, C6, C8), phần kể chuyện của báo cáo thường niên (C7, C9, C10, F2),
  // đại hội cổ đông và tin gần đây (C11, C12, C13, F12). Lát to nhất 4 mục thay vì 5.
  company: [
    ['C1', 'C2', 'C3', 'C4'],
    ['C5', 'C6', 'C8'],
    ['C7', 'C9', 'C10', 'F2'],
    ['C11', 'C12', 'C13', 'F12'],
  ],
  // Thuyết minh báo cáo tài chính (D6, D8, E1, E7, E8) tách khỏi phần công suất, nhân sự, giấy phép, mùa vụ (E2 đến E5).
  regulation: [['B14', 'B15', 'B18', 'A15', 'A16'], ['G4'], ['D6', 'D8', 'E1', 'E7', 'E8'], ['E2', 'E3', 'E4', 'E5']],
  // Hai lát chạy song song: phần nặng chữ (hướng đi, tầm nhìn) và phần nhẹ (nguyên tắc, điểm xem lại, mục tiêu, so đối thủ).
  synthesis: [['F4', 'F1'], ['G5', 'G7', 'D1', 'B11']],
};

/** Các mã mà lượt luật chỉ bổ sung phần riêng của công ty vào dòng chung đã có từ lượt vĩ mô. */
export const ADDENDUM_ELEMENTS: readonly ElementId[] = ['A15', 'A16'];

export function briefLines(ids: readonly ElementId[]): string {
  return ids.map((id) => `- ${id} ${ELEMENT_BRIEFS[id].name}: ${ELEMENT_BRIEFS[id].ask}`).join('\n');
}

type Affects = aop.AffectsLine;
/** Dòng ảnh hưởng mặc định khi mô hình không nêu; chỉ gán cho yếu tố A và B chạm vào công ty. */
export const DEFAULT_AFFECTS: Readonly<Partial<Record<ElementId, readonly Affects[]>>> = {
  A1: ['revenue.volume'],
  A2: ['revenue.price', 'cost.input'],
  A3: ['finance.interest'],
  A4: ['finance.fx', 'cost.input'],
  A5: ['revenue.volume'],
  A6: ['cost.energy'],
  A7: ['revenue.volume'],
  A8: ['revenue.volume', 'risk'],
  A9: ['revenue.price', 'finance.tax'],
  A10: ['finance.tax'],
  A11: ['cost.wage'],
  A12: ['revenue.volume'],
  A13: ['revenue.volume'],
  A14: ['cost.wage', 'capacity'],
  A15: ['risk'],
  A16: ['risk'],
  B1: ['revenue.volume'],
  B2: ['revenue.volume'],
  B3: ['revenue.volume', 'calendar'],
  B4: ['calendar'],
  B5: ['cost.input'],
  B6: ['revenue.price'],
  B7: ['capacity', 'revenue.price'],
  B8: ['risk', 'revenue.price'],
  B9: ['risk'],
  B10: ['revenue.price', 'revenue.volume'],
  B11: ['risk'],
  B12: ['risk', 'revenue.volume'],
  B13: ['revenue.volume'],
  B14: ['risk', 'capacity'],
  B15: ['risk'],
  B16: ['cost.input'],
  B17: ['revenue.price', 'revenue.volume'],
  B18: ['risk'],
};
