import { aop } from 'librechat-data-provider';
import { OWNER_KNOWS } from './elements';
import { e1Ceiling } from './cash';

type ElementId = aop.ElementId;

interface Template {
  elementId: ElementId;
  question: string;
  acceptsRange: boolean;
  unit?: string;
  why: string;
  /** Một câu thường, không thuật ngữ; thuật ngữ nào buộc phải dùng thì giải thích ngay trong câu đó. */
  explain: string;
  /** Một câu trả lời mẫu, theo đúng đơn vị đang hỏi. */
  example: string;
  /** Việc app tính từ câu trả lời, nói bằng chữ thường (phép tính nằm ở `ratio.ts`, `days.ts`, `cash.ts`). */
  computes: string;
  /** Việc chủ cho biết, nối sau "Anh/chị cho biết" ở dòng của yếu tố còn thiếu. */
  tell: string;
  /** Thứ tự theo việc kế hoạch cần trước: 1 tiền và nợ, 2 doanh thu và lãi, 3 còn lại. */
  rank: 1 | 2 | 3;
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

/** Câu mở đầu của dòng yếu tố còn thiếu mà chủ trả lời được. */
export const OWNER_TELL = 'Anh/chị cho biết';

/**
 * Câu hỏi cho chủ khi một yếu tố chủ biết còn thiếu, mỗi câu một việc, bằng số hằng ngày chủ có trong đầu hay trên sao kê (không hỏi tỷ lệ hay thuật ngữ tài chính).
 * Số tiền cho phép trả lời bằng khoảng; "chưa biết" luôn là câu trả lời hợp lệ. Mỗi câu có `explain`, `example`, `computes`.
 * Số gợi ý cho D2 đến D5 do động cơ tính; ở đây chỉ hỏi chủ khi chưa có số nào.
 */
export const TEMPLATES: readonly Template[] = [
  // Hạng 1: tiền và nợ.
  { elementId: 'E1', rank: 1, ask: 'figure', public: true, acceptsRange: true, unit: 'tỷ đồng', question: 'Trong số tiền mặt và tiền gửi đó, bao nhiêu dùng được ngay, không tính tiền đã hứa chi hay bị giữ lại (cổ tức đã duyệt, tiền ký quỹ, tiền đặt cọc)?', why: 'Đây là trần tiền của mọi phương án; chỉ anh/chị biết khoản nào đã hứa chi.', explain: 'Số tiền anh/chị có thể chi ngay hôm nay: tiền trong két và các tài khoản ngân hàng, trừ khoản đã hứa chi cho người khác.', example: '2 tỷ', computes: 'Em lấy số này làm trần tiền cho mọi phương án và tính mỗi phương án dùng hết bao nhiêu phần trăm số tiền đó.', tell: 'số tiền công ty có thể chi ngay, không tính khoản đã hứa chi' },
  { elementId: 'C6', rank: 1, acceptsRange: true, unit: 'tỷ đồng', question: 'Tiền mặt và tiền gửi ngân hàng hiện có khoảng bao nhiêu?', why: 'Để biết công ty trụ được mấy tháng khi có biến cố.', explain: 'Cộng tiền trong két với số dư các tài khoản ngân hàng, kể cả sổ tiết kiệm.', example: '3 tỷ', computes: 'Em chia số này cho tiền chi mỗi tháng để biết công ty trụ được mấy tháng nếu không thu thêm đồng nào.', tell: 'tiền mặt và tiền gửi ngân hàng hiện có' },
  { elementId: 'D4', rank: 1, public: true, acceptsRange: true, unit: 'tỷ đồng', question: 'Tổng nợ vay ngân hàng và trái phiếu hiện có khoảng bao nhiêu, trong đó bao nhiêu đến hạn trong 12 tháng tới?', why: 'Nợ đến hạn là khoản phải trả trước khi nghĩ tới hướng đi mới.', explain: 'Nợ vay là mọi khoản đã vay mà còn phải trả: ngân hàng, trái phiếu, vay người quen. "Đến hạn trong 12 tháng" là phần phải trả xong trong năm tới.', example: 'Vay 8 tỷ, trong đó 3 tỷ đến hạn trong 12 tháng', computes: 'Em đặt khoản đến hạn cạnh tiền dùng được và báo tháng nào có thể thiếu tiền để trả.', tell: 'tổng nợ vay và phần đến hạn trong 12 tháng tới' },
  { elementId: 'E7', rank: 1, public: true, acceptsRange: false, question: 'Các khoản vay đang có điều kiện gì: lãi suất, ngày đến hạn, có thế chấp gì không? Ngân hàng có ghi điều kiện kiểu "nợ không được quá mấy lần vốn của công ty" không, hay anh/chị chưa để ý?', why: 'Điều kiện vay là trần cứng: vượt nó thì bị đòi nợ sớm.', explain: 'Hợp đồng vay thường ghi vài điều kiện mà nếu vi phạm, ngân hàng được đòi nợ sớm; hay gặp nhất là nợ không được vượt một số lần vốn của công ty.', example: 'Lãi 9% một năm, hết hạn 6/2027, thế chấp nhà xưởng; nợ không quá 3 lần vốn', computes: 'Em so nợ hiện tại với mức ngân hàng cho phép và cho biết còn vay thêm được bao nhiêu trước khi chạm mức đó.', tell: 'điều kiện các khoản vay: lãi suất, ngày đến hạn, thế chấp, và mức nợ tối đa ngân hàng cho phép nếu có' },
  { elementId: 'E6', rank: 1, public: true, acceptsRange: true, unit: 'tỷ đồng', question: 'Có khoản nào đã cam kết phải trả mà chưa trả hết không: thuê mặt bằng hay máy, hợp đồng mua tối thiểu, bảo lãnh cho bên khác, mỗi năm khoảng bao nhiêu?', why: 'Cam kết cứng lấy đi một phần tiền trước khi có hướng đi mới.', explain: 'Cam kết là khoản đã ký phải trả dù bán được hay không: thuê mặt bằng hay máy, hợp đồng mua tối thiểu, bảo lãnh cho người khác.', example: 'Thuê mặt bằng 1,2 tỷ mỗi năm, bảo lãnh cho đối tác 2 tỷ', computes: 'Em trừ các khoản này khỏi tiền dùng được trước khi tính phần còn lại cho hướng đi mới.', tell: 'các khoản đã cam kết phải trả mỗi năm' },
  { elementId: 'E1', rank: 1, acceptsRange: true, unit: 'tỷ đồng', question: 'Hạn mức vay còn dùng được ở ngân hàng khoảng bao nhiêu?', why: 'Vốn là trần cứng của mọi phương án.', explain: 'Hạn mức là số tiền ngân hàng đã đồng ý cho vay thêm mà anh/chị chưa rút; có thì mới dùng được khi cần.', example: '5 tỷ', computes: 'Em cộng số này vào tiền có thể huy động và xem còn đủ cho phương án lớn nhất không.', tell: 'hạn mức vay còn dùng được ở ngân hàng' },
  // Hạng 2: doanh thu và lãi.
  { elementId: 'C6', rank: 2, acceptsRange: true, unit: 'tỷ đồng', question: 'Doanh thu năm vừa rồi của công ty khoảng bao nhiêu?', why: 'Làm mốc gốc cho mục tiêu doanh thu năm tới.', explain: 'Doanh thu là tổng tiền bán hàng cả năm, chưa trừ bất kỳ khoản chi nào.', example: '15 tỷ', computes: 'Em lấy số này làm gốc của mục tiêu doanh thu năm tới và tính mỗi người làm ra bao nhiêu.', tell: 'doanh thu năm vừa rồi' },
  { elementId: 'C6', rank: 2, acceptsRange: true, unit: 'đồng trên 100 đồng bán', question: 'Cứ bán 100 đồng hàng thì tiền hàng hay nguyên liệu bỏ ra khoảng bao nhiêu đồng?', why: 'Để biết mỗi 100 đồng bán còn lại bao nhiêu và tìm chỗ lợi nhuận bị rò.', explain: 'Chỉ tính tiền mua hàng hay nguyên liệu làm ra món hàng đó, chưa tính lương, mặt bằng, điện nước.', example: '70 (bán 100 đồng thì tiền hàng khoảng 70 đồng)', computes: 'Em lấy 100 trừ số này để ra phần còn lại trên mỗi 100 đồng bán, rồi nhân với doanh thu để ra tiền lãi sau tiền hàng cả năm.', tell: 'bán 100 đồng thì tiền hàng hay nguyên liệu khoảng bao nhiêu đồng' },
  { elementId: 'C8', rank: 2, acceptsRange: true, unit: 'tỷ đồng', question: 'Khách đang nợ công ty tổng cộng khoảng bao nhiêu tiền hàng chưa trả?', why: 'Tiền khách nợ là tiền công ty đã làm ra nhưng chưa về tài khoản.', explain: 'Cộng các đơn đã giao mà khách chưa thanh toán; anh/chị thường thấy ở sổ công nợ.', example: '2 tỷ', computes: 'Em tính ra khách trả tiền chậm bao nhiêu ngày và tháng nào có thể thiếu tiền.', tell: 'khách đang nợ công ty tổng cộng bao nhiêu tiền hàng' },
  { elementId: 'C8', rank: 2, acceptsRange: true, unit: 'tỷ đồng', question: 'Hàng đang nằm trong kho trị giá khoảng bao nhiêu, và công ty đang nợ nhà cung cấp tiền hàng khoảng bao nhiêu?', why: 'Hai số này cho biết tiền bị giữ trong hàng và tiền được nhà cung cấp cho chịu.', explain: 'Hàng trong kho tính theo giá mua vào; nợ nhà cung cấp là tiền hàng đã nhận mà chưa trả.', example: 'Kho 3 tỷ, nợ nhà cung cấp 1,5 tỷ', computes: 'Em lấy hàng trong kho cộng tiền khách nợ rồi trừ tiền nợ nhà cung cấp, ra số tiền công ty đang phải ứng ra để chạy việc kinh doanh.', tell: 'hàng trong kho trị giá bao nhiêu và đang nợ nhà cung cấp bao nhiêu' },
  { elementId: 'B5', rank: 2, acceptsRange: true, question: 'Công ty mua những nguyên liệu hay hàng chính nào, mỗi loại chiếm khoảng bao nhiêu phần trăm tiền hàng, và giá 12 tháng qua tăng hay giảm?', why: 'Giá nguyên liệu chính quyết định lãi nhiều hay ít.', explain: 'Chọn 3 đến 5 thứ tốn nhiều tiền nhất khi mua vào; giá của chúng làm lãi đổi nhiều nhất.', example: 'Hạt nhựa 60% tiền hàng, giá tăng khoảng 8% trong 12 tháng; bao bì 10%, giá đi ngang', computes: 'Em tính nếu giá thứ lớn nhất tăng thêm 10% thì lãi sau tiền hàng giảm bao nhiêu đồng trên mỗi 100 đồng bán.', tell: 'các nguyên liệu hay hàng mua chính, phần trăm tiền hàng của từng loại và giá 12 tháng qua tăng hay giảm' },
  { elementId: 'B6', rank: 2, acceptsRange: true, unit: '%', question: 'Giá bán trung bình của công ty 12 tháng qua tăng hay giảm khoảng bao nhiêu phần trăm, và trong ngành ai hay tăng giá trước?', why: 'Giá bán đi cùng giá nguyên liệu mới giữ được lãi.', explain: 'Giá bán trung bình là giá một đơn vị hàng công ty thu về, tính bình quân; xem nó cao hơn hay thấp hơn năm ngoái bao nhiêu.', example: 'Tăng khoảng 5% so với năm ngoái; hãng lớn thường tăng trước', computes: 'Em so mức đổi giá bán với mức đổi giá nguyên liệu để cho biết phần lãi đang rộng ra hay hẹp lại.', tell: 'giá bán trung bình 12 tháng qua tăng hay giảm bao nhiêu phần trăm và ai tăng giá trước' },
  // Hạng 3: còn lại.
  { elementId: 'C3', rank: 3, acceptsRange: false, unit: 'người', question: 'Công ty mình hiện có khoảng bao nhiêu người làm việc?', why: 'Số người quyết định chi phí lương và sức làm của cả kế hoạch.', explain: 'Đếm mọi người đang nhận lương của công ty, kể cả người làm bán thời gian.', example: '25 người', computes: 'Em chia doanh thu cho số người để ra mỗi người làm ra bao nhiêu và so với ngành.', tell: 'công ty có khoảng bao nhiêu người làm việc' },
  { elementId: 'C4', rank: 3, acceptsRange: true, unit: '%', question: 'Khách chính của công ty là ai và bán qua kênh nào: mỗi nhóm khách hay mỗi kênh chiếm khoảng bao nhiêu phần trăm doanh thu?', why: 'Biết tiền đến từ đâu mới biết nhóm nào không được đụng tới.', explain: 'Nhóm khách là loại khách mua (cửa hàng, nhà thầu, người dùng cuối); kênh là đường bán (bán trực tiếp, qua đại lý, qua mạng).', example: 'Đại lý 70%, bán trực tiếp 20%, bán qua mạng 10%', computes: 'Em tính nhóm nào đóng góp nhiều nhất và báo khi một nhóm chiếm quá nhiều doanh thu.', tell: 'khách chính, kênh bán và phần trăm doanh thu của từng nhóm' },
  { elementId: 'C5', rank: 3, acceptsRange: true, unit: '%', question: 'Công ty bán những nhóm hàng hay dịch vụ nào, mỗi nhóm chiếm khoảng bao nhiêu phần trăm doanh thu?', why: 'Để biết nên giữ, đẩy hay thu hẹp nhóm nào.', explain: 'Mỗi nhóm là một loại hàng hay dịch vụ bán riêng; cho biết nhóm nào mang về nhiều tiền nhất.', example: 'Ống nhựa 80% doanh thu, phụ kiện 20%', computes: 'Em tính nhóm nào mang về nhiều tiền nhất để gợi ý nhóm nên giữ, đẩy hay thu hẹp.', tell: 'các nhóm hàng hay dịch vụ và phần trăm doanh thu của từng nhóm' },
  { elementId: 'B4', rank: 3, acceptsRange: false, question: 'Tháng nào trong năm công ty bán nhiều nhất, tháng nào ít nhất?', why: 'Tháng vắng khách vẫn phải trả lương và tiền thuê, nên cần tính trước.', explain: 'Nhìn lại doanh thu từng tháng của năm vừa rồi: tháng nào đông khách nhất, tháng nào vắng nhất.', example: 'Nhiều nhất tháng 11 và 12, ít nhất tháng 2', computes: 'Em đặt các tháng này vào lịch kế hoạch và báo tháng nào tiền vào ít mà chi vẫn phải trả.', tell: 'tháng nào công ty bán nhiều nhất và ít nhất' },
  { elementId: 'B17', rank: 3, acceptsRange: true, unit: '%', question: 'Bán qua mỗi kênh, công ty cho chiết khấu khoảng bao nhiêu phần trăm?', why: 'Chiết khấu lấy đi một phần giá bán của từng kênh.', explain: 'Chiết khấu là phần giá giảm cho đại lý hay cửa hàng khi họ lấy hàng của công ty.', example: 'Đại lý 12%, cửa hàng lẻ 5%', computes: 'Em tính mỗi kênh còn lại bao nhiêu đồng trên mỗi 100 đồng giá niêm yết sau khi trừ chiết khấu.', tell: 'mỗi kênh bán chiết khấu bao nhiêu phần trăm' },
  { elementId: 'C7', rank: 3, acceptsRange: true, unit: '%', question: 'Máy móc, xưởng hoặc cửa hàng hiện đang dùng khoảng bao nhiêu phần trăm công suất?', why: 'Để biết còn chỗ tăng sản lượng không.', explain: 'Công suất là mức tối đa xưởng hay cửa hàng làm được; "đang dùng" là hiện đang làm được bao nhiêu phần của mức đó.', example: '70%', computes: 'Em tính còn tăng được bao nhiêu phần trăm sản lượng trước khi phải mua thêm máy hay mở thêm điểm bán.', tell: 'máy móc, xưởng hay cửa hàng đang dùng khoảng bao nhiêu phần trăm công suất' },
  { elementId: 'E2', rank: 3, acceptsRange: true, question: 'Công ty có những máy móc, xưởng, kho hay cửa hàng nào, mỗi nơi làm ra hay chứa được tối đa bao nhiêu mỗi tháng?', why: 'Sức làm tối đa quyết định hướng đi nào còn làm được mà chưa phải đầu tư thêm.', explain: 'Liệt kê nơi dùng để làm ra hàng hay bán hàng, kèm mức tối đa của từng nơi.', example: '1 xưởng làm tối đa 500 tấn mỗi tháng; 3 cửa hàng', computes: 'Em cộng mức tối đa của từng nơi và so với sản lượng hiện tại để ra còn tăng được bao nhiêu.', tell: 'công ty có những xưởng, máy, kho hay cửa hàng nào và mỗi nơi làm được tối đa bao nhiêu' },
  { elementId: 'D2', rank: 3, acceptsRange: true, unit: 'tỷ đồng', question: 'Trong năm nay, nếu kịch bản xấu xảy ra, anh/chị chịu lỗ tối đa bao nhiêu?', why: 'Để đặt ngưỡng lỗ trong bảng rủi ro.', explain: 'Số lỗ lớn nhất trong năm mà công ty còn chịu được mà không phải dừng hay bán tài sản.', example: '2 tỷ', computes: 'Em lấy số này làm ngưỡng cảnh báo trong bảng rủi ro và loại phương án có thể lỗ quá ngưỡng.', tell: 'số lỗ tối đa trong năm mà anh/chị còn chịu được' },
  { elementId: 'D3', rank: 3, acceptsRange: true, unit: 'tháng', question: 'Tài khoản luôn phải còn tiền đủ chi cho bao nhiêu tháng?', why: 'Để đặt mức tiền mặt tối thiểu.', explain: 'Số tháng tiền chi (lương, thuê, nhập hàng) mà tài khoản luôn phải đủ trả, kể cả khi không bán được gì.', example: '3 tháng', computes: 'Em lấy tiền chi mỗi tháng nhân số tháng này ra mức tiền mặt tối thiểu cần luôn giữ.', tell: 'tài khoản luôn phải còn tiền đủ chi cho bao nhiêu tháng' },
  { elementId: 'D5', rank: 3, acceptsRange: true, unit: '%', question: 'Một khách lớn nhất được chiếm tối đa bao nhiêu phần trăm doanh thu thì anh/chị còn yên tâm?', why: 'Để cảnh báo khi quá phụ thuộc một khách.', explain: 'Nếu khách lớn nhất bỏ đi, doanh thu mất bấy nhiêu phần trăm: đó là mức phụ thuộc vào một khách.', example: '30%', computes: 'Em so phần doanh thu của khách lớn nhất hiện nay với mức này và báo khi vượt.', tell: 'một khách lớn nhất được chiếm tối đa bao nhiêu phần trăm doanh thu thì còn yên tâm' },
  { elementId: 'E3', rank: 3, acceptsRange: false, ask: 'left', question: 'Việc nào đang thiếu người nhất mà anh/chị chưa tuyển được?', why: 'Con người là trần cứng của kế hoạch.', explain: 'Nói việc nào đang thiếu người: bán hàng, kế toán, thợ vận hành.', example: 'Thiếu 2 thợ vận hành máy', computes: 'Em cộng lương của người cần tuyển vào chi phí của kế hoạch và cho biết kế hoạch tốn thêm bao nhiêu mỗi tháng.', tell: 'việc nào đang thiếu người nhất mà chưa tuyển được' },
  { elementId: 'D8', rank: 3, acceptsRange: false, ask: 'left', question: 'Công ty có khóa trước tỷ giá, lãi suất hoặc giá nguyên liệu không, và khóa tới khi nào?', why: 'Để biết biến động giá có đập thẳng vào lãi hay đã được che.', explain: 'Khóa trước là đã ký giá hay tỷ giá cố định với ngân hàng hay nhà cung cấp, để giá đổi sau này công ty không bị ảnh hưởng.', example: 'Khóa tỷ giá đến 6/2027 cho một nửa hàng nhập', computes: 'Em tách phần giá đã được che và phần còn bị ảnh hưởng, rồi tính lãi giảm bao nhiêu nếu giá xấu đi.', tell: 'công ty có khóa trước tỷ giá, lãi suất hay giá nguyên liệu không và khóa tới khi nào' },
  { elementId: 'E8', rank: 3, acceptsRange: false, ask: 'left', question: 'Nguồn hàng hay kho vận nào mà nếu đứt thì anh/chị phải dừng sản xuất hoặc giao hàng?', why: 'Để đặt ràng buộc nguồn cung cho các phương án.', explain: 'Chọn nguồn hàng hay tuyến vận chuyển mà nếu ngừng một tuần là công ty không giao được hàng.', example: 'Một nhà cung cấp hạt nhựa duy nhất ở Bình Dương', computes: 'Em thêm nguồn này vào bảng rủi ro và tính hàng trong kho đủ bán được bao nhiêu ngày nếu nguồn bị đứt.', tell: 'nguồn hàng hay kho vận nào mà nếu đứt thì phải dừng sản xuất hay giao hàng' },
  { elementId: 'E4', rank: 3, acceptsRange: false, question: 'Công ty đang giữ giấy phép nào, giấy nào sắp hết hạn, và việc gì sắp tới cần xin thêm?', why: 'Giấy phép hết hạn hay còn thiếu có thể chặn cả phương án.', explain: 'Giấy phép là giấy cơ quan nhà nước cấp để được làm hay bán: kinh doanh, môi trường, phòng cháy.', example: 'Giấy phép môi trường hết hạn 3/2027', computes: 'Em đặt ngày hết hạn vào lịch và nhắc trước 90 ngày.', tell: 'công ty đang giữ giấy phép nào, giấy nào sắp hết hạn' },
  { elementId: 'E5', rank: 3, acceptsRange: false, question: 'Có thời điểm nào trong năm mà công ty không làm được việc lớn: Tết, mùa mưa, mùa cao điểm bán hàng?', why: 'Để không xếp việc lớn vào những tuần đó.', explain: 'Đây là những tuần không nên khởi công hay đổi hệ thống vì đang bận hoặc nghỉ.', example: 'Tết âm lịch; tháng 7 đến tháng 9 là mùa mưa', computes: 'Em tránh các tuần này khi xếp lịch các việc lớn.', tell: 'những thời điểm trong năm công ty không làm được việc lớn' },
  { elementId: 'C9', rank: 3, acceptsRange: false, question: 'Công ty đang dùng phần mềm hay sổ sách nào để quản lý bán hàng, kho và kế toán?', why: 'Để biết số liệu nào lấy tự động được, số nào phải nhập tay.', explain: 'Cho biết dữ liệu của công ty đang nằm ở đâu.', example: 'Kế toán dùng phần mềm kế toán, bán hàng ghi sổ tay', computes: 'Em chỉ ra số liệu nào lấy được tự động và số nào phải nhập tay.', tell: 'công ty đang dùng phần mềm hay sổ sách nào cho bán hàng, kho và kế toán' },
  { elementId: 'C11', rank: 3, acceptsRange: true, unit: 'ngày', question: 'Từ lúc nhận đơn đến lúc nhận tiền, công ty mất khoảng bao nhiêu ngày, và khâu nào hay chậm?', why: 'Để biết tiền bị giữ lâu ở đâu.', explain: 'Tính từ ngày khách đặt hàng đến ngày tiền về tài khoản; chỗ chậm là chỗ tiền bị giữ lâu.', example: 'Khoảng 45 ngày, chậm nhất ở khâu khách ký nhận', computes: 'Em đặt số ngày này cạnh số ngày khách nợ và số ngày hàng nằm kho để chỉ ra khâu nào giữ tiền lâu nhất.', tell: 'từ lúc nhận đơn đến lúc nhận tiền mất bao nhiêu ngày và khâu nào hay chậm' },
  { elementId: 'C12', rank: 3, acceptsRange: true, unit: 'tỷ đồng', question: 'Mục tiêu doanh thu và lợi nhuận năm tới mà anh/chị hay các cổ đông đã đặt ra là bao nhiêu?', why: 'Để so mục tiêu đã đặt với những gì các phương án làm được.', explain: 'Đây là con số công ty tự đặt cho năm tới, dù chưa công bố ra ngoài.', example: 'Doanh thu 20 tỷ, lợi nhuận 2 tỷ', computes: 'Em so mục tiêu với doanh thu năm vừa rồi để ra mức cần tăng và kiểm tra các phương án có đủ sức đạt không.', tell: 'mục tiêu doanh thu và lợi nhuận năm tới đã đặt ra' },
  { elementId: 'C13', rank: 3, acceptsRange: false, question: 'Trong 12 tháng qua và sắp tới có việc lớn nào như dự án mới, kiện tụng, đổi người lãnh đạo, bị phạt không?', why: 'Những việc này có thể đổi tiền chi hay uy tín của công ty trong năm tới.', explain: 'Những việc ngoài hoạt động hằng ngày mà có thể làm công ty tốn thêm tiền hay mất uy tín.', example: 'Đang kiện một đối tác đòi 500 triệu', computes: 'Em ghi các việc này vào bảng rủi ro kèm số tiền có thể mất.', tell: 'có việc lớn nào như dự án mới, kiện tụng, đổi lãnh đạo hay bị phạt không' },
  { elementId: 'G7', rank: 3, ask: 'watch', acceptsRange: false, unit: '%', question: 'Các số đang theo dõi (tỷ giá, giá nguyên liệu, số ngày thu tiền...) lệch bao nhiêu phần trăm so với mức hiện tại thì anh/chị muốn xem lại kế hoạch?', why: 'Mức lệch chịu được là của anh/chị; chưa có thì điểm xem lại chưa kích hoạt.', explain: 'Mức lệch là mức tăng hay giảm của giá hay chỉ số mà anh/chị thấy cần ngồi lại sửa kế hoạch.', example: '10%', computes: 'Em theo dõi các số này và báo khi nào lệch quá mức anh/chị đặt.', tell: 'các số đang theo dõi lệch bao nhiêu phần trăm thì cần xem lại kế hoạch' },
];

/** Số câu tối đa một hồ sơ chứa (`DossierSchema.openQuestions`); màn hình hỏi chủ vài câu một lần theo `priority`. */
export const MAX_OPEN_QUESTIONS = 24;
/** Năm câu đầu là `priority: 1` (màn hình hỏi danh sách ngắn này trước); bảy câu sau là 2; còn lại là 3. */
const FIRST = 5;
const SECOND = 12;
const priorityAt = (at: number): 1 | 2 | 3 => (at < FIRST ? 1 : at < SECOND ? 2 : 3);

/** Hồ sơ có số tiền dùng được (E1 hay tiền có khóa ở C6) để làm trần cho phương án. */
const hasMoney = (items: readonly aop.DossierItem[]): boolean => e1Ceiling(items) !== undefined;

/** Câu có thuật ngữ tài chính đã dùng trong khung cũ; câu hỏi không dùng chúng trừ khi `explain` giải thích ngay. */
export const JARGON: readonly string[] = ['vốn lưu động', 'biên lãi gộp', 'đòn bẩy', 'EBITDA', 'dòng tiền hoạt động', 'covenant', 'khả năng thanh toán', 'vòng quay'];

/**
 * Hỏi những yếu tố mà chủ biết (`OWNER_KNOWS`) còn `missing` (và G7 khi chưa đặt mức lệch), theo thứ tự kế hoạch cần: tiền và nợ, rồi doanh thu và lãi, rồi phần còn lại.
 * Năm câu đầu `priority: 1`. Yếu tố vĩ mô, quy định và dữ kiện cả ngành chủ không biết thì không có câu hỏi.
 * `skip`: yếu tố không được hỏi chủ, vì chưa đọc được (lượt tìm lỗi) hoặc vì đó là số liệu công ty niêm yết đã công bố.
 * `listed`: công ty niêm yết thì bỏ các câu về tiền dùng được, nợ vay, cam kết và điều kiện vay: báo cáo tài chính đã công bố các số đó.
 * `reserve`: yếu tố mà câu hỏi luôn nằm trong giới hạn khi yếu tố còn vắng (công ty chưa niêm yết: E1, D4, E6, E7); các câu khác nhường chỗ.
 * `limit`: số câu tối đa (mặc định bằng số hồ sơ chứa được).
 */
export function buildOpenQuestions(items: readonly aop.DossierItem[], skip: ReadonlySet<ElementId> = new Set(), listed: boolean = false, reserve: readonly ElementId[] = [], limit: number = MAX_OPEN_QUESTIONS): aop.OpenQuestion[] {
  const byId = new Map(items.map((i) => [i.elementId, i]));
  const open = TEMPLATES.filter((t) => {
    if (!OWNER_KNOWS.has(t.elementId)) return false;
    // Công ty niêm yết bỏ câu về số đã công bố; riêng số tiền dùng được thì vẫn hỏi khi báo cáo chưa đọc ra số tiền nào, vì phương án đang chờ trần tiền.
    if (skip.has(t.elementId) || (listed && t.public && !(t.ask === 'figure' && !hasMoney(items)))) return false;
    const item = byId.get(t.elementId);
    const status = item?.status ?? 'missing';
    // Dòng E1 đã có chữ nhưng chưa có số tiền nào (cả E1 lẫn C6): phương án vẫn đang chờ số này, nên vẫn hỏi.
    if (t.ask === 'figure') return status === 'missing' || (status !== 'owner' && !hasMoney(items));
    if (t.ask === 'watch') return Boolean(item) && status !== 'owner' && status !== 'missing' && (item?.figures?.length ?? 0) > 0;
    if (t.ask === 'left' && item && status !== 'missing' && status !== 'owner') return item.summary.includes(LEFT_FOR_OWNER);
    return status === 'missing';
  });
  const asked = (rank: 1 | 2 | 3): aop.OpenQuestion[] =>
    open.filter((t) => t.rank === rank).map((t) => ({
      elementId: t.elementId,
      question: t.question,
      acceptsRange: t.acceptsRange,
      ...(t.unit ? { unit: t.unit } : {}),
      why: t.why,
      explain: t.explain,
      example: t.example,
      computes: t.computes,
      priority: 3 as const,
    }));
  // Tiền và nợ trước (trần của mọi phương án), rồi các loại hướng đi chờ số từ chủ, rồi doanh thu và lãi, rồi phần còn lại.
  const all = [...asked(1), ...awaitingQuestions(items), ...asked(2), ...asked(3)];
  const ordered = all.length <= limit || reserve.length === 0 ? all.slice(0, limit) : reserved(all, reserve, limit);
  return ordered.map((q, at) => ({ ...q, priority: priorityAt(at) }));
}

/** Câu của yếu tố giữ chỗ vào trước; chỗ còn lại theo thứ tự cũ; danh sách giữ nguyên thứ tự ban đầu. */
function reserved(all: readonly aop.OpenQuestion[], reserve: readonly ElementId[], limit: number): aop.OpenQuestion[] {
  const seen = new Set<ElementId>();
  const held = all.map((q, at) => ({ q, at })).filter(({ q }) => {
    if (!reserve.includes(q.elementId) || q.directionKind !== undefined || seen.has(q.elementId)) return false;
    seen.add(q.elementId);
    return true;
  });
  const chosen = new Set(held.slice(0, limit).map(({ at }) => at));
  for (let at = 0; at < all.length && chosen.size < limit; at++) chosen.add(at);
  return all.filter((_, at) => chosen.has(at));
}

/** Ví dụ trả lời theo đơn vị đang hỏi, cho câu hỏi của loại hướng đi chưa có mẫu riêng. */
function exampleFor(unit: string | undefined): string {
  if (!unit) return '10';
  if (unit.includes('%')) return '5%';
  if (unit.includes('tỷ')) return '2 tỷ';
  if (unit.includes('triệu')) return '300 triệu';
  return `10 ${unit}`;
}

/** Câu hỏi của các loại hướng đi chờ số từ chủ (F4, `kindsConsidered[].awaiting`): mỗi loại một câu. */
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
            explain: 'Đây là con số của riêng công ty mà không báo cáo hay trang web nào có; anh/chị nói gần đúng cũng được.',
            example: exampleFor(r.awaiting.unit),
            computes: 'Em dùng số này để tính hướng đi này lợi bao nhiêu, rồi xếp nó với các hướng đi khác và với số tiền dùng được.',
            priority: 2 as const,
            directionKind: r.directionKind,
          },
        ]
      : [],
  );
}

/**
 * Dòng của yếu tố còn thiếu mà chủ trả lời được nói rõ điều đó: "Anh/chị cho biết ..." (không đổi dòng của yếu tố vĩ mô hay dữ kiện cả ngành).
 * Chỉ thêm khi câu hỏi của yếu tố đó thật sự đang được hỏi; không gọi mô hình.
 */
export function withOwnerLines(items: readonly aop.DossierItem[], asked: readonly aop.OpenQuestion[]): aop.DossierItem[] {
  const tell = new Map<ElementId, string>();
  for (const q of asked) {
    if (q.directionKind !== undefined || tell.has(q.elementId)) continue;
    const t = TEMPLATES.find((x) => x.elementId === q.elementId && x.question === q.question);
    if (t) tell.set(q.elementId, t.tell);
  }
  return items.map((i) => {
    const line = tell.get(i.elementId);
    if (i.status !== 'missing' || !line || i.summary.includes(OWNER_TELL)) return i;
    return { ...i, summary: `${i.summary} ${OWNER_TELL} ${line}.` };
  });
}
