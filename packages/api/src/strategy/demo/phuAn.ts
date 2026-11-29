import type { StrategyData } from 'librechat-data-provider';

export const PHU_AN_NAME = 'Bao Bì Phú An';
export const PHU_AN_DESCRIPTION =
  'Công ty tôi Bao Bì Phú An, ở Tân Uyên, làm thùng carton 5 lớp. Năm nay chắc khoảng 150 tỷ. Tôi muốn năm 2027 lên 250 tỷ, đang tính mua thêm dây chuyền 3 khoảng 35 tỷ. Quân sư xem giúp có khả thi không, nói thẳng, đừng lý thuyết dài dòng.';

/** Publication dates are included only when the transcripts give a complete calendar date. */
export const sources: (Omit<StrategyData<'source'>, 'accessedAt'> & { session: number })[] = [
  {
    session: 1,
    url: 'https://www.imarcgroup.com/vietnam-paper-packaging-market',
    title: 'Vietnam paper packaging market',
    publisher: 'IMARC Group',
    snippet:
      'P1: báo cáo thị trường bao bì giấy; dự báo khác phạm vi với thị trường thùng carton. Không dùng riêng nguồn này để khẳng định tốc độ tăng.',
  },
  {
    session: 1,
    url: 'https://www.kenresearch.com/industry-reports/vietnam-corrugated-packaging-market.md',
    title: 'Vietnam corrugated packaging market',
    publisher: 'Ken Research',
    snippet:
      'P2 / sổ cuối: thùng carton Việt Nam 1.261 triệu USD năm 2025, tăng khoảng 11,6%/năm. Số trích từ báo cáo trong hồ sơ, chưa cập nhật lại.',
  },
  {
    session: 1,
    url: 'https://mekongasean.vn/10-thi-truong-xuat-khau-go-lon-nhat-cua-viet-nam-3-quy-dau-nam-60908.html',
    title: '10 thị trường xuất khẩu gỗ lớn nhất của Việt Nam 3 quý đầu năm',
    publisher: 'Mekong ASEAN',
    snippet:
      'P1: xuất khẩu gỗ 9T/2026 khoảng 13,3 tỷ USD, tăng 6,3%; riêng sang Mỹ giảm 4%. Tháng xuất bản được ghi là 10/2026, không rõ ngày.',
  },
  {
    session: 1,
    url: 'https://kynguyenvuonminh.vov.vn/en/economy/us-postpones-higher-wood-tariffs-giving-relief-to-vietnamese-exporters-post1258475.vov',
    title: 'US postpones higher wood tariffs, giving relief to Vietnamese exporters',
    publisher: 'VOV',
    snippet:
      'P1: lịch thuế đồ gỗ Mỹ được dẫn như rủi ro cần kiểm tra; sổ cuối ghi chưa xác nhận. Không suy ra khách Phú An thuộc đúng nhóm hàng chịu thuế.',
  },
  {
    session: 2,
    url: 'https://vnbusiness.vn/nganh-bao-bi-viet-nam-tang-truong-15-20.html',
    title: 'Ngành bao bì Việt Nam tăng trưởng 15–20%',
    publisher: 'VnBusiness',
    snippet:
      'P2: bài năm 2017 nói toàn ngành bao bì, gồm nhựa. Số cũ, không đại diện thùng carton hiện tại.',
  },
  {
    session: 2,
    url: 'https://www.sggp.org.vn/cong-nghiep-che-bien-va-bao-goi-thuc-pham-tang-truong-15-20nam-post531772.html',
    title: 'Công nghiệp chế biến và bao gói thực phẩm tăng trưởng 15–20%/năm',
    publisher: 'Sài Gòn Giải Phóng',
    snippet:
      'P2: bài năm 2019, khác thời kỳ và phạm vi. Không dùng để đặt mục tiêu tăng trưởng hiện tại.',
  },
  {
    session: 2,
    url: 'https://stockbiz.vn/tin-tuc/nganh-bao-bi-giay-doi-mat-voi-nguy-co-thieu-hut-nguon-cung-keo-dai-gia-ban-tiep-tuc-duoc-ho-tro/41642988',
    title: 'Ngành bao bì giấy đối mặt nguy cơ thiếu hụt nguồn cung kéo dài',
    publisher: 'Stockbiz, dẫn VPPA',
    publishedAt: '2026-09-03T00:00:00.000Z',
    snippet:
      'P2: 7 tháng 2026 tiêu thụ giấy bao bì tăng 7%, sản xuất trong nước giảm 8%; giá giấy được hỗ trợ. Không có giá giấy Việt Nam tháng 10 trong nguồn này.',
  },
  {
    session: 2,
    url: 'https://www.mordorintelligence.com/industry-reports/vietnamcontainerboard-market',
    title: 'Vietnam containerboard market',
    publisher: 'Mordor Intelligence',
    snippet:
      'P2 / sổ cuối: giấy làm thùng 2,64 tỷ USD năm 2025, tăng khoảng 6,2%/năm; thực phẩm–đồ uống khoảng 41%. Khác phạm vi với thùng thành phẩm.',
  },
  {
    session: 2,
    url: 'https://vneconomy.vn/may-tinh-do-dien-tu-cua-viet-nam-xuat-sang-hoa-ky-dat-28-ty-usd-trong-nua-dau-nam.htm',
    title: 'Máy tính, đồ điện tử của Việt Nam xuất sang Hoa Kỳ đạt 28 tỷ USD trong nửa đầu năm',
    publisher: 'VnEconomy',
    publishedAt: '2026-07-28T00:00:00.000Z',
    snippet:
      'P2: điện tử xuất 71 tỷ USD trong nửa đầu 2026, 28 tỷ sang Mỹ, khoảng 39%. Sửa nhận định điện tử không phụ thuộc Mỹ.',
  },
  {
    session: 2,
    url: 'https://trangvangvietnam.com/sp/62533/thung-carton-5-lop.html',
    title: 'Thùng carton 5 lớp',
    publisher: 'Trang Vàng Việt Nam',
    snippet:
      'P2: tham khảo thùng cho hàng nặng trên khoảng 15kg. Khả năng chịu tải và chịu ẩm của Phú An vẫn cần chạy thử.',
  },
  {
    session: 2,
    url: 'https://newsroom.scgpackaging.com/wp-content/uploads/2026/05/EN_News-Release_SCGP_Investment_Final.pdf',
    title: 'SCGP investment in Vietnam corrugated packaging',
    publisher: 'SCG Packaging',
    publishedAt: '2026-05-26T00:00:00.000Z',
    snippet:
      'P2–P3: xưởng thùng mới TP.HCM 26.800 tấn/năm, dự kiến chạy tháng 9/2027; dự báo tăng trưởng khoảng 7%/năm. Đây là SCGP Thái Lan, không phải bằng chứng về đối thủ Trung Quốc.',
  },
  {
    session: 3,
    url: 'https://doanhnhan.baophapluat.vn/bao-bi-bien-hoa-svi-chot-ngay-roi-san-hose-vao-ngay-23-2.html',
    title: 'Bao bì Biên Hòa (SVI) chốt ngày rời sàn HOSE vào ngày 23/2',
    publisher: 'Báo Pháp Luật Việt Nam',
    snippet:
      'P3: SOVI 9T/2025 doanh thu khoảng 1.107 tỷ, lãi khoảng 26 tỷ. Không dùng lợi nhuận toàn doanh nghiệp để kết luận biên lãi riêng offset.',
  },
  {
    session: 3,
    url: 'https://www.euwid-paper.com/news/companies/mm-packaging-france-installs-new-offset-press-151210/',
    title: 'MM Packaging France installs new offset press',
    publisher: 'EUWID',
    snippet:
      'P3: máy offset khổ lớn tại Pháp khoảng 4 triệu euro, năm 2010. Tham khảo lịch sử, không phải báo giá đầu tư tại Việt Nam.',
  },
  {
    session: 3,
    url: 'https://www.packaging-gateway.com/news/scgp-stake-spv/',
    title: 'SCGP stake in Starprint Vietnam',
    publisher: 'Packaging Gateway',
    snippet:
      'P3: SCGP mua 70% Starprint, năng lực offset 16.500 tấn/năm ở Đồng Nai. Cạnh tranh có vốn và khách sẵn.',
  },
  {
    session: 3,
    url: 'https://simplize.vn/co-phieu/SVI/so-sanh',
    title: 'SVI — so sánh doanh nghiệp',
    publisher: 'Simplize',
    snippet:
      'P3: được dẫn cho thông tin SOVI có xưởng offset riêng. Không có số xác nhận offset lãi gấp đôi.',
  },
  {
    session: 3,
    url: 'https://www.mordorintelligence.com/industry-reports/vietnam-folding-carton-market',
    title: 'Vietnam folding carton market',
    publisher: 'Mordor Intelligence',
    snippet:
      'P3: hộp offset Việt Nam khoảng 625 triệu USD năm 2025, tăng khoảng 6,6%/năm. Không phải lợi nhuận của Phú An.',
  },
  {
    session: 5,
    url: 'https://baolaocai.vn/nganh-go-viet-tranh-duoc-cu-soc-khi-my-hoan-tang-thue-den-nam-2027-post890501.html',
    title: 'Ngành gỗ Việt tránh được cú sốc khi Mỹ hoãn tăng thuế đến năm 2027',
    publisher: 'Báo Lào Cai',
    snippet:
      'P5: hoãn tăng thuế đến 1/1/2027; bọc nệm 30%, tủ bếp/lavabo 50%, mức hiện hành 10–25%. Chưa rõ mức cuối và khách có xuất đúng nhóm hàng này không.',
  },
];

export const ownerClaims = [
  'Thị trường bao bì còn tăng 15–20% một năm, cứ mở rộng là bán được.',
  'Năm 2027 phải lên 250 tỷ, mua thêm dây chuyền 3 (khoảng 35 tỷ).',
  'Khách FDI không bỏ mình đâu, mình làm cho họ 8 năm rồi.',
  'Làm bao bì in offset cao cấp cho mỹ phẩm, thực phẩm thì lãi gấp đôi.',
  'Đối thủ Trung Quốc không vào được Bình Dương vì vận chuyển thùng carton đắt.',
];

export const heads = [
  { name: 'chị Ngân', role: 'Kinh doanh' },
  { name: 'anh Tâm', role: 'Sản xuất' },
  { name: 'chị Diệp', role: 'Kế toán' },
  { name: 'anh Lực', role: 'Mua hàng' },
];

type Note = {
  type: StrategyData<'notebook'>['type'];
  session: number;
  text: string;
  quote?: string;
  head?: number;
  source?: number;
  method?: string;
  derived?: Record<string, string>;
  owner?: boolean;
  due?: 'todayMorning' | 'todayNoon' | 'todayEvening' | 'wednesday' | 'weekEnd';
};

/** Notebook summaries; owner text and explicit quote fields preserve verbatim excerpts. */
export const notes: Note[] = [
  ...ownerClaims.map((text): Note => ({ type: 'owner_claim', session: 1, text, owner: true })),
  {
    type: 'fact',
    session: 4,
    head: 2,
    derived: {
      '145':
        'Ước tính của quân sư: doanh thu kế toán 108,6 tỷ / 9 tháng × 12 ≈144,8 tỷ, làm tròn 145 tỷ; chưa phải dự báo đã xác nhận.',
    },
    text: 'Doanh thu 9T/2026 108,6 tỷ; nhịp này cả năm ~145 tỷ, muốn đạt 150 thì Q4 phải bán 41,4 tỷ (chưa đủ đơn). Khách nội thất 26,1 tỷ = 24%.',
  },
  {
    type: 'fact',
    session: 4,
    head: 1,
    text: 'Máy chạy T8–9–10: máy 1 63/59/57%, máy 2 60/56/54%, tụt dần. Không từ chối đơn.',
  },
  {
    type: 'fact',
    session: 4,
    head: 2,
    text: 'Lãi gộp/tấn T8 1,85tr → T9 1,52tr (−18%). Khách nợ bình quân 75 ngày, 4 khách >60 ngày. Giấy–keo–mực tạm ≈72% giá bán.',
    derived: {
      '18': 'Quân sư tính từ số chị Diệp: (1,85 − 1,52) / 1,85 ≈18%; chưa phải lãi ròng.',
      '72': 'Quân sư tính từ bảng tạm chị Diệp: giấy–keo–mực 7,2 tỷ / doanh thu giả định 10 tỷ =72%; chưa phải riêng tỷ trọng giấy.',
    },
  },
  {
    type: 'fact',
    session: 4,
    head: 3,
    text: 'Liner 10.800đ/kg (+4%), giấy sóng 9.200đ/kg (+3%) tháng 10, chưa VAT. Nợ nhà giấy 8,6 tỷ, hạn 30 ngày; 2,1 tỷ đến hạn tuần 3. Kho đủ ~18 ngày. 1 nhà giấy có thể tăng tiếp tháng 11.',
  },
  {
    type: 'fact',
    session: 4,
    head: 2,
    text: 'Khách nội thất lùi trả 2,4 tỷ thêm 30 ngày (đã quá hạn 15 ngày), cùng lúc đòi giảm giá.',
  },
  {
    type: 'fact',
    session: 4,
    head: 0,
    text: 'An Hòa Foods (đang mua Thành Đạt); Nam Việt Food (mua Tân Lập; muốn thử 500 thùng chịu ẩm); Bếp Việt (chưa rõ mua của ai).',
  },
  {
    type: 'fact',
    session: 4,
    head: 0,
    text: 'Hoàng Gia bỏ vì giao trễ 2 đợt; Minh Thành nói giá cao (chưa thấy giá bên mới). 3 khách chưa hỏi.',
  },
  {
    type: 'decision',
    session: 1,
    owner: true,
    text: 'Ừ, hiểu rồi. 185 tỷ chưa chắc, 165 tỷ cũng mới là mốc tạm. Tuần này tôi gặp khách lớn, chị Ngân tìm 20 khách mới, còn máy 3 thì hoãn.',
  },
  {
    type: 'decision',
    session: 2,
    owner: true,
    text: 'Bảo Ngân lọc trước 5 khách thực phẩm có tên, đang dùng thùng 5 lớp, mỗi tháng mua bao nhiêu. Máy móc anh hỏi anh Tâm. Có khách cụ thể rồi hãy tính 20–30 tỷ.',
  },
  { type: 'decision', session: 3, owner: true, text: 'Chốt A, offset thuê ngoài.' },
  {
    type: 'decision',
    session: 4,
    owner: true,
    text: 'Khách nội thất anh sẽ gọi ngay, nhưng chưa chốt ngưng giao. Xem đơn đã cam kết, tiền thu và lãi từng đơn trước. Mốc trả 1,2 tỷ cũng là em đề xuất, chưa phải bên kia hứa nhé.',
  },
  {
    type: 'decision',
    session: 4,
    owner: true,
    text: 'Bỏ đoạn tính 2,2–2,9% đi, chưa đủ số thì đừng đưa thêm mức tăng.',
  },
  {
    type: 'decision',
    session: 5,
    owner: true,
    text: 'Khách nội thất anh gọi sáng nay, nhưng chuyện giảm giá để anh thương lượng cùng lịch trả tiền, chưa chốt phải tiền về mới bàn.',
  },
  {
    type: 'decision',
    session: 5,
    owner: true,
    text: 'Ngân lấy giá gia công, hỏi luôn bên đó giữ giá được mấy ngày rồi trình anh.',
  },
  {
    type: 'promise',
    session: 5,
    due: 'todayMorning',
    text: 'Chị Diệp: đơn đã cam kết, tiền nợ theo hạn, lãi từng đơn của khách nội thất; trước 10h, trễ từ phiên trước.',
  },
  {
    type: 'promise',
    session: 5,
    due: 'todayNoon',
    text: 'Chị Diệp: bảng tiền 2 tuần — thiếu bao nhiêu (không tính 2,4 tỷ nội thất), từng khoản đến hạn ngày nào, hạn mức vay còn bao nhiêu, rút ngay được không.',
  },
  {
    type: 'promise',
    session: 5,
    due: 'todayNoon',
    text: 'Anh Lực: hỏi nhà giấy có cho giãn một phần 2,1 tỷ không.',
  },
  {
    type: 'promise',
    session: 4,
    due: 'wednesday',
    text: 'Chị Diệp kéo anh Tâm + chị Ngân họp chiều thứ Hai; thứ Tư ra bảng 11 dòng cho đơn 500 thùng.',
  },
  {
    type: 'promise',
    session: 4,
    text: 'Chị Ngân + chị Diệp: bảng giá từng khách (giá đang bán, loại giấy, lãi/tấn) để chủ duyệt. Chưa có hạn.',
  },
  {
    type: 'promise',
    session: 4,
    due: 'weekEnd',
    text: 'Chị Ngân: 3/5 khách mất còn lại (trong tuần 3).',
  },
  {
    type: 'promise',
    session: 5,
    due: 'todayEvening',
    text: 'Chị Ngân: hỏi An Hòa cần giá thùng, hộp quà hay cả hai; kích thước + số lượng. Thùng: chị Ngân + chị Diệp tính, trình anh trước 17h. Hộp: hỏi nhà in giá + giữ giá mấy ngày, trình anh.',
  },
  {
    type: 'promise',
    session: 5,
    owner: true,
    due: 'todayMorning',
    text: 'Khách nội thất anh gọi sáng nay, nhưng chuyện giảm giá để anh thương lượng cùng lịch trả tiền, chưa chốt phải tiền về mới bàn.',
  },
  {
    type: 'open_question',
    session: 5,
    text: 'Khách nội thất trả 2,4 tỷ ngày nào, hứa miệng hay ghi giấy? (chờ kết quả gọi)',
  },
  {
    type: 'open_question',
    session: 5,
    text: 'Công ty có thiếu tiền tuần này không, hạn mức vay còn bao nhiêu? (chờ bảng tiền trưa nay)',
  },
  {
    type: 'open_question',
    session: 4,
    text: 'Lãi gộp/tấn T10? Nếu tụt tiếp là 2 tháng liền → báo giá lại.',
  },
  {
    type: 'open_question',
    session: 4,
    text: 'Mỗi 1 tỷ bán thêm còn lại thật bao nhiêu (chờ bảng 11 dòng)?',
  },
  {
    type: 'open_question',
    session: 4,
    text: 'Phủ chống thấm ở Dĩ An: giá? (chờ mẫu). Nhà in gia công offset nào, giá bao nhiêu?',
  },
  {
    type: 'owner_preference',
    session: 1,
    owner: true,
    text: 'Nhưng lần sau nói ngắn kiểu này ngay từ đầu nhé.',
  },
  {
    type: 'owner_preference',
    session: 4,
    owner: true,
    text: 'Bảng tiền nhớ tính cả khoản phải trả khác; tiền khách chưa xác nhận thì để riêng, đừng tính là chắc thu.',
  },
  {
    type: 'owner_preference',
    session: 5,
    text: 'Không tự đặt điều kiện thương lượng thay chủ. Đưa số + câu cần hỏi, để chủ chốt.',
    quote: 'Không tự đặt điều kiện thương lượng thay chủ.',
    method:
      'Sổ công ty sau phiên năm, mục Cách nói với chủ; ghi nhận từ các lần chủ sửa lời khuyên, không phải lời nói mới.',
  },
  {
    type: 'fact',
    session: 1,
    method:
      'Hồ sơ công ty mẫu; giả định đầu bài, chưa được chủ cung cấp và chưa kiểm qua sổ kế toán. Không phải số lấy từ website.',
    text: 'Hồ sơ công ty mẫu: thành lập 2012; 85 người; 2 dây chuyền carton 5 lớp, 1 máy flexo 4 màu. Doanh thu 2025 là 142 tỷ, lãi ròng khoảng 3,1%; vay ngân hàng 38 tỷ. Đây là hồ sơ đầu bài, chưa đối chiếu sổ.',
  },
  {
    type: 'fact',
    session: 2,
    source: 1,
    text: 'Thùng carton Việt Nam 1.261 triệu USD năm 2025, tăng khoảng 11,6%/năm — Ken Research. Không đồng nhất với thị trường giấy làm thùng.',
  },
  {
    type: 'fact',
    session: 5,
    source: 16,
    text: 'Báo Lào Cai: Mỹ hoãn tăng thuế đồ gỗ đến 1/1/2027; bọc nệm 30%, tủ bếp/lavabo 50%; hiện hành 10–25%. Chưa biết khách nội thất của mình có bán đúng nhóm hàng đó không; mức cuối còn tùy đàm phán.',
  },
];

export const rules = [
  [
    '6 tuần mà chưa có 5 khách thực phẩm có tên',
    'Đổi lời chào hàng. Chưa nghĩ tới máy mới.',
    'Mỗi tuần chị Ngân gặp chưa tới 3 khách; hiện có 2 buổi.',
    'chị Ngân',
    'triggered',
  ],
  [
    'Máy chạy ≥85% suốt 3 tháng và có đơn đặt trước',
    'Mở lại chuyện dây chuyền 3, hẹn xem 6/2027.',
    'Phải từ chối đơn hoặc chạy tăng ca thường xuyên; hiện chưa thiếu máy.',
    'anh Tâm',
    'watching',
  ],
  [
    'Có ≥3 khách đặt hộp in đẹp lặp lại qua nhà in gia công trong 6 tháng',
    'Mới tính offset, xin báo giá máy thật.',
    'Đơn gia công lặp lại hằng tháng.',
    'chị Ngân',
    'watching',
  ],
  [
    'Giấy lên giá mà mình chưa tăng giá bán',
    'Báo giá lại các khách lớn trước, trình chủ duyệt từng khách.',
    'Lãi mỗi tấn thùng tụt 2 tháng liền; hiện mới có T9, chờ T10.',
    'chị Diệp',
    'watching',
  ],
  [
    'Khách mới đòi nợ lâu hơn khách cũ, trên 60 ngày',
    'Chỉ nhận khi giá bù vốn kẹt, hoặc cọc/giao từng đợt; không tự ngưng đơn đã cam kết.',
    'Đơn đầu chưa trả mà đã đặt đơn thứ hai.',
    'chị Diệp',
    'watching',
  ],
  [
    'Dòng 11 âm hoặc gần 0',
    'Chưa đi chào giá. Sửa giá chào hoặc điều kiện nợ trước; không nhân đơn thử thành doanh thu năm.',
    'Tăng ca hoặc vốn phải thu lớn bất thường; bảng đơn thử chưa xong.',
    'chị Diệp',
    'watching',
  ],
  [
    'Nợ quá hạn trên 500 triệu',
    'Báo chủ trong ngày.',
    'Khoản 2,4 tỷ đã quá hạn, từng bị báo muộn 2 tuần.',
    'chị Diệp',
    'triggered',
  ],
  [
    'Nhà giấy ra giá mới hoặc nhà in chỉ giữ giá ngắn',
    'Báo ngay cho chủ; báo giá khách ghi ngày hết hạn cụ thể theo xác nhận của nhà cung cấp.',
    'Nhà giấy có thể tăng tháng 11; thời gian giữ giá chưa xác nhận.',
    'anh Lực',
    'watching',
  ],
] as const;

/** Session four questions and verbatim responses, with Markdown emphasis removed. */
export const checkInQuestions: string[][] = [
  [
    'Đã có mấy khách thực phẩm/đồ uống có tên? Ghi tên + họ đang mua thùng của ai.',
    'Tuần này gặp được mấy buổi? Khách nào hẹn gửi mẫu/báo giá?',
    '5 khách đã mất: ghi tên + vì sao bỏ mình (giá, giao trễ, chất lượng, khác)?',
    'Có khách nào hỏi hộp in đẹp (offset) không? Ai, bao nhiêu hộp?',
  ],
  [
    '% chạy máy từng tháng 8, 9, 10 (máy 1, máy 2)?',
    'Tuần này có từ chối đơn hay tăng ca không? Bao nhiêu giờ?',
    'Số giờ tăng ca nếu bán thêm 10 tỷ/năm — đã gửi chị Diệp chưa?',
    'Thùng 3 lớp + phủ chống thấm thuê ngoài: hỏi được chỗ nào, giá bao nhiêu?',
  ],
  [
    'Bảng 11 dòng xong chưa? Dòng "mỗi 1 tỷ bán thêm còn ___ triệu" ra bao nhiêu? Ô nào còn trống, chờ ai?',
    'Doanh thu 9 tháng 2026 thật bao nhiêu? Khách nội thất chiếm mấy %?',
    'Khách nợ trung bình bao nhiêu ngày? Có khách nào quá 60 ngày không?',
    'Lãi trên mỗi tấn 2 tháng gần đây lên hay xuống?',
  ],
  [
    'Giá giấy làm thùng tháng này bao nhiêu đồng/kg? So tháng trước lên/xuống mấy %?',
    'Nhà giấy có báo tăng giá hay giảm hàng giao tháng 11–12 không?',
    'Mình đang nợ nhà giấy bao nhiêu, mấy ngày phải trả?',
    'Tồn giấy trong kho đủ chạy mấy ngày?',
  ],
];
export const checkInAnswers: string[][] = [
  [
    'Em mới có 3 khách thực phẩm, chưa đủ 5 anh: An Hòa Foods đang mua Thành Đạt; Nam Việt Food mua Tân Lập; Bếp Việt chưa chịu nói nhà cung cấp. Tên em ghi theo bên mua giới thiệu, chưa lấy đủ thông tin pháp nhân.',
    'Tuần này gặp được 2 buổi. An Hòa đưa mẫu thùng đựng sốt, hẹn thứ Ba gửi giá; Nam Việt muốn thử 500 thùng trước, yêu cầu chịu ẩm.',
    'Danh sách khách mất em mới hỏi được 2/5: Hoàng Gia nói mình giao trễ hai đợt; Minh Thành nói giá cao nhưng chưa cho xem giá bên mới. Ba khách kia em chưa gọi xong, em trễ việc này.',
    'An Hòa có hỏi 10.000 hộp in đẹp đựng bộ quà Tết. Mới hỏi thôi anh, chưa có kích thước nên em chưa xin giá gia công.',
  ],
  [
    'Máy 1 tháng 8–9–10: 63%, 59%, 57%; máy 2: 60%, 56%, 54%. Tháng 10 là số tạm đến hôm qua. Em tính theo giờ chạy thực tế trên giờ ca chuẩn.',
    'Không từ chối đơn. Có 24 giờ tăng ca của tổ in vì một đơn đổi mẫu gấp, không phải thiếu công suất máy sóng.',
    'Chưa gửi chị Diệp. Bán thêm loại thùng nào, chia đơn ra sao thì em mới tính giờ được; em chưa ngồi với Ngân để chốt.',
    'Có một chỗ ở Dĩ An nói nhận phủ chống thấm. Chưa có mẫu nên họ chưa báo giá. Thùng 3 lớp máy mình làm được, còn chịu tải và chịu ẩm phải chạy thử mới dám nhận.',
  ],
  [
    'Bảng 11 dòng chưa xong. Với 10 tỷ bán thêm/năm: giấy–keo–mực tạm 7,2 tỷ; điện–xe–hoa hồng 950 triệu. Lương tăng ca chờ anh Tâm; tồn kho và hạn nợ nhà giấy chờ anh Lực. Dòng “mỗi 1 tỷ còn lại thật” em để trống, chưa kết luận.',
    'Doanh thu 9 tháng là 108,6 tỷ, chưa trừ khoản giảm giá khách nội thất đang yêu cầu. Khách này 26,1 tỷ, chiếm 24%. Muốn cả năm đạt 150 tỷ thì quý IV phải bán 41,4 tỷ; hiện chưa có đủ đơn xác nhận.',
    'Bình quân khoảng 75 ngày, có 4 khách trên 60 ngày. Em báo anh việc này hơi muộn: khách nội thất vừa báo lùi trả 2,4 tỷ thêm 30 ngày. Khoản đó đã quá hạn 15 ngày; em tưởng họ chuyển trong tuần nên chưa báo. Em đã gửi anh tin nhắn của bên mua, chưa có ngày trả được xác nhận lại.',
    'Lãi gộp mỗi tấn tháng 8 khoảng 1,85 triệu, tháng 9 còn 1,52 triệu, tính cùng cách và chưa trừ chi phí quản lý, lãi vay. Giấy tăng mà một số giá bán chưa sửa được.',
  ],
  [
    'Giấy về kho tháng này, chưa VAT: liner thường 10.800 đồng/kg, tăng khoảng 4%; giấy sóng 9.200 đồng/kg, tăng khoảng 3%. Đây là hai loại mua chính, không phải giá bình quân tất cả giấy.',
    'Một nhà báo tháng 11 có thể tăng tiếp, chưa ra thông báo giá. Nhà còn lại vẫn nhận lịch giao, chưa báo cắt hàng. Tôi chưa chốt mua dồn.',
    'Đang nợ nhà giấy 8,6 tỷ, hạn thanh toán chủ yếu 30 ngày; trong đó 2,1 tỷ đến hạn tuần tới. Sáng nay tôi mới gửi bảng chi tiết cho Diệp.',
    'Kho đủ khoảng 18 ngày chạy theo mức hiện tại. Riêng liner dùng cho khách nội thất còn gần 27 ngày vì đơn giảm; loại đó mua thêm lúc này dễ nằm kho.',
  ],
];
