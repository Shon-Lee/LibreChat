# CEO OS: phương pháp nghiên cứu cho từng yếu tố trong 87 yếu tố

Ngày 11/12/2026. Viết theo BRD `2026-12-11-ceo-os-bo-thu-6-cong-ty.md` mà chủ dự án đã đồng ý hôm nay. Mã yếu tố lấy từ khung đã chốt `2026-12-10-ceo-os-khung-chien-luoc-87-yeu-to.md`.

## Tài liệu này để làm gì
- Máy nghiên cứu lâu nay được sửa theo lỗi thấy ở Bình Minh và PNJ. Tài liệu này là phương pháp chung. Với mỗi yếu tố, nó nói ba điều:
  - số lấy ở đâu, theo loại công ty;
  - một con số phải qua những phép kiểm nào;
  - khi nào thì hỏi chủ thay vì tìm tiếp.
- Code được giữ theo tài liệu này. Một bản sửa chỉ được nhận khi nó là luật cho một yếu tố hay cho mọi yếu tố, không phải luật cho một công ty (BRD, mục 4).
- Phần 4 là danh sách việc cho người sửa code tiếp theo, xếp theo mức gây hiểu sai cho chủ.

## Chữ viết tắt dùng trong bảng
| Viết tắt | Nghĩa |
|---|---|
| BCTC HN | Báo cáo tài chính hợp nhất (Thông tư 202/2014/TT-BTC). Công ty không có công ty con thì dùng BCTC riêng. |
| B01, B02, B03 | Bảng cân đối kế toán, Báo cáo kết quả kinh doanh, Báo cáo lưu chuyển tiền tệ (mẫu B01-DN, B02-DN, B03-DN; bản hợp nhất có đuôi /HN). |
| TM | Thuyết minh báo cáo tài chính (mẫu B09-DN). Tên mục thuyết minh ghi trong ngoặc, ví dụ TM (vay và nợ thuê tài chính). |
| BCTN | Báo cáo thường niên (theo Thông tư 96/2020/TT-BTC). |
| NQ ĐHĐCĐ, NQ HĐQT | Nghị quyết đại hội đồng cổ đông (thường niên hay bất thường, kèm tài liệu họp), nghị quyết hội đồng quản trị. |
| CBTT | Công bố thông tin trên HOSE, HNX, UPCoM và trên trang quan hệ cổ đông của công ty, kể cả tin bất thường. |
| BCQT | Báo cáo tình hình quản trị công ty (6 tháng, năm): có giao dịch với bên liên quan và các nghị quyết HĐQT trong kỳ. |
| ĐKDN | Cổng thông tin quốc gia về đăng ký doanh nghiệp (dangkykinhdoanh.gov.vn) và tra cứu mã số thuế của cơ quan thuế. |
| TP HNX | Chuyên trang thông tin trái phiếu doanh nghiệp riêng lẻ của HNX: tổ chức phát hành công bố điều kiện trái phiếu, báo cáo tài chính năm và chỉ tiêu tài chính định kỳ. |
| ĐTM | Quyết định phê duyệt báo cáo đánh giá tác động môi trường hay giấy phép môi trường của nhà máy; thường ghi công suất thiết kế và diện tích. |
| CTCK | Báo cáo phân tích của công ty chứng khoán (SSI, VNDirect, FPTS, MBS, Vietcap...). Có ngày phát hành; chỉ dùng khi không có bản gốc. |

---

## 1. Bộ phép kiểm

Mỗi phép kiểm có một mã cố định, một câu nói nó kiểm gì, và một phép thử code chạy được, không tốn tiền gọi AI. Một dòng trượt phép kiểm thì: code tự sửa khi sửa được mà không bịa (ví dụ sửa số trang), không thì bỏ con số đó. Con số bị bỏ mà chủ biết được thì thành câu hỏi cho chủ.

| Mã | Kiểm gì | Phép thử (đạt khi) |
|---|---|---|
| `page` | Con số có trên đúng trang được trích. | Mở nguồn. Nguồn là HTML hay PDF có lớp chữ thì lấy chữ của đúng trang (`#page=N`; với HTML là cả trang). Trên đó tìm con số theo mọi cách viết: theo đơn vị đã ghi, theo đồng, theo triệu đồng; dấu chấm hay dấu phẩy; sai không quá nửa đơn vị của chữ số cuối. Thấy thì đạt. Thấy ở trang khác của cùng tệp thì code sửa số trang, không loại. PDF không có lớp chữ (bản quét) được miễn, nhưng dòng phải ghi "bản quét, chưa kiểm số trên trang". Trượt khi: đường dẫn trả lỗi; đường dẫn mang mã truy cập tạm (tham số `token`, `jwt`, `Expires`, `Signature`); hoặc không trang nào của tệp có con số. |
| `source_period` | Nguồn không thể ra đời trước kỳ của con số. | Ngày cuối kỳ của con số không muộn hơn ngày phát hành của nguồn (`publishedAt`, hay năm và quý đọc từ tên tệp). Ví dụ số "Q3/2026" mà nguồn là BCTN 2025 phát hành 04/2026 thì trượt. Phép này rẻ và chạy trước `page`. |
| `latest` | Đúng kỳ mới nhất có tại ngày chạy. | Công ty niêm yết: ngày chạy cách cuối quý gần nhất hơn 45 ngày thì C6 phải có số của quý đó. C12 phải trích nghị quyết ĐHĐCĐ mới nhất trong 12 tháng, kể cả đại hội bất thường. Số vĩ mô: chuỗi tháng có `asOf` không cũ hơn 45 ngày; chuỗi quý không cũ hơn 100 ngày; chuỗi năm không cũ hơn 15 tháng. Văn bản luật thì phải còn hiệu lực tại ngày chạy. |
| `scope` | Đúng phạm vi: hợp nhất hay công ty mẹ, doanh thu gộp hay thuần, pháp nhân Việt Nam hay cả tập đoàn. | Mỗi số tài chính của công ty có công ty con mang `consolidated` rõ ràng; tập đoàn mà số là số riêng thì trượt. Nhãn doanh thu nói rõ "thuần" hay "gộp". Một phép so (kế hoạch với thực hiện, công ty với đối thủ, mảng với tổng, phải thu với doanh thu) chỉ đạt khi hai số cùng phạm vi, hoặc dòng nói rõ chỗ khác. |
| `unit` | Đúng đơn vị và đúng hệ số đổi. | `unit` nằm trong danh sách của yếu tố: "tỷ đồng", "người", "%", "VND/USD", "tấn", "ngày", "tháng". Đổi từ đồng sang tỷ chia 10^9, từ triệu đồng sang tỷ chia 10^3. Khi đã có chữ của trang (`page`), số trên trang chia đúng hệ số phải ra số đã ghi. Số tiền "tỷ đồng" nhỏ hơn 0,001 hay lớn hơn 10.000.000 thì trượt. |
| `own_scale` | Quy mô là của chính công ty, không phải của cả nước hay cả ngành. | Số ở yếu tố của công ty (nhóm C, D, E, F, G) mà nhãn hay câu nguồn nói "cả nước", "toàn ngành", "thị trường" thì trượt. Số tiền của công ty lớn hơn 3 lần tổng tài sản năm mới nhất ở C6 cũng trượt. Ngược lại, số ở A và ở B1, B7 không được làm quy mô của công ty hay của một hướng đi; luật `macro_stake` hiện có ở F4 là một trường hợp của phép này. Số người phải là của toàn công ty hay toàn tập đoàn, nhãn nói rõ phạm vi nào. |
| `consistent` | Cùng một thước đo ở cùng một ngày thì các yếu tố phải khớp nhau, hoặc có câu giải thích. | Gom các con số của cả hồ sơ theo ba thứ: thước đo (chuẩn hóa từ nhãn: số cửa hàng, số người, doanh thu thuần, tiền...), kỳ, phạm vi. Hai số cùng nhóm lệch hơn 0,5% thì trượt; với số đếm như cửa hàng hay người thì lệch bất kỳ cũng trượt. Được miễn khi một dòng có câu giải thích nêu cả hai số. Tổng các mảng ở C5 phải bằng doanh thu C6 cùng kỳ, sai không quá 1%. |
| `after_period` | Các khoản đã duyệt chi và các sự kiện sau ngày khóa sổ được tính vào. | Lấy một số dư (tiền, nợ) có ngày khóa sổ D. Trong hồ sơ có thể có sự kiện có nguồn, được duyệt sau D và không muộn hơn ngày chạy: cổ tức tiền đã duyệt hay tạm ứng, mua lại cổ phiếu, khoản vay mới, trả nợ, phát hành thêm. Mỗi sự kiện như vậy phải được cộng hay trừ vào trần tiền, hoặc dòng ghi "chưa trừ <khoản> <số> (<ngày duyệt>)". Nợ vay ngắn hạn cùng ngày D phải đứng cạnh trần tiền. |
| `sourced_or_asked` | Không có số nào thiếu nguồn mà vẫn được trình bày như số thật. | Xét mọi con số trong `summary`, trong `line` và `note` của một dòng; bỏ qua số một chữ số, năm, ngày và mã. Mỗi số phải có ở một trong ba chỗ: `figures` có nguồn của chính dòng đó (dòng `sourced`); các dòng nêu trong `basis` (dòng `inferred`); hay câu trả lời của chủ. Số không có ở đâu thì bị bỏ, và dòng có câu hỏi cho chủ. Công ty chưa niêm yết mà C6, E1, D4 không có nguồn thì phải là câu hỏi, không bao giờ là số đoán. |
| `same_doc` | Tài liệu một yếu tố đã mở thì các yếu tố cùng tài liệu cũng được đọc. | Các yếu tố cùng một nhóm tài liệu được liệt kê ở phần 3. Một yếu tố trong nhóm đã trích tài liệu X mà yếu tố khác cùng nhóm vẫn `missing` thì có hai cách đạt: dòng `missing` ghi "đã đọc <mục thuyết minh> của <X>, không có", hoặc yếu tố đó được đọc lại từ X. Trượt khi dòng chỉ ghi câu chung "chưa tìm được nguồn". |
| `owner_call` | Lựa chọn của chủ không được máy điền như một dữ kiện. | Có hai loại mã. Mã hoàn toàn của chủ (D2, D3, D7, D9, D10, E9, F3, F6, F8, G6, và mức lệch ở G7) chỉ được ở một trong ba trạng thái: `owner`, `missing` kèm câu hỏi, hay `inferred` có `suggested: true` và có căn cứ. Mã nửa dữ kiện nửa lựa chọn (D1, D4, D5, F1, G5): phần hiện trạng có thể `sourced`, còn số nào mang nhãn ngưỡng, trần hay tối đa phải là của chủ. Hai loại đều trượt khi có `sourced` ở phần lựa chọn. |

---

## 2. Bảng phương pháp 87 yếu tố

Đọc cột "Hỏi chủ khi nào" như sau:
- "Không" là không bao giờ hỏi, vì số có ở nguồn công khai hay do code tính.
- "Khi thiếu" là hỏi khi máy đã tìm theo các cột bên trái mà không có nguồn.
- "Luôn" là lựa chọn của chủ; máy chỉ gợi ý.

Mỗi ô hỏi có một câu mẫu. Câu thật nằm ở `questions.ts`, mỗi câu hỏi một việc và cho trả lời bằng khoảng khi hỏi số tiền.

### A. Vĩ mô chung (16)
Nhóm A dùng chung cho mọi khách nên số chung không theo loại công ty. Hai cột nguồn khác nhau ở phần "chạm vào công ty": với công ty niêm yết, phần này đọc ở thuyết minh; với công ty chưa niêm yết, phần này hỏi chủ.

| Mã | Yếu tố | Kỳ cần | Niêm yết: lấy ở đâu | Chưa niêm yết: lấy ở đâu | Hỏi chủ khi nào (câu mẫu) | Phép kiểm |
|---|---|---|---|---|---|---|
| A1 | Tăng trưởng kinh tế | Quý mới nhất + dự báo năm tới | Thông cáo quý của Cục Thống kê; chỉ tiêu năm tới trong nghị quyết của Quốc hội; dự báo của World Bank, IMF, ADB (ghi ngày) | Như bên trái | Không | `latest`, `page`, `unit` |
| A2 | Lạm phát | Tháng mới nhất (so cùng kỳ và bình quân từ đầu năm) | Thông cáo tháng của Cục Thống kê, kể cả chỉ số giá của nhóm hàng ngành. Phần chạm công ty: TM (chi phí sản xuất kinh doanh theo yếu tố), phần nguyên vật liệu | Số chung như bên trái | Không | `latest`, `page`, `unit` |
| A3 | Lãi suất và tín dụng | Tháng mới nhất | Ngân hàng Nhà nước (lãi suất điều hành, tăng trưởng tín dụng, thông cáo); báo chính thống trích số của Ngân hàng Nhà nước. Phần chạm công ty: TM (vay và nợ thuê tài chính) cho lãi suất công ty đang trả | Số chung như bên trái; lãi suất công ty đang trả thì hỏi chủ | Khi thiếu (chưa niêm yết): "Khoản vay ngân hàng lớn nhất của công ty đang chịu lãi suất bao nhiêu một năm?" | `latest`, `page`, `scope` (lãi điều hành hay lãi cho vay), `unit` |
| A4 | Tỷ giá | Ngày mới nhất + xu hướng 12 tháng | Tỷ giá trung tâm của Ngân hàng Nhà nước; giá niêm yết của Vietcombank. Phần chạm công ty: TM (quản lý rủi ro tài chính), mục rủi ro tỷ giá và số dư ngoại tệ | Số chung như bên trái; phần ngoại tệ của công ty thì hỏi chủ | Khi thiếu: "Khoảng bao nhiêu phần trăm tiền mua nguyên liệu, hoặc tiền bán hàng, tính bằng ngoại tệ?" | `latest`, `page`, `unit` |
| A5 | Sức mua | Tháng mới nhất | Cục Thống kê (tổng mức bán lẻ hàng hóa và dịch vụ); khảo sát niềm tin tiêu dùng có ngày | Như bên trái | Không | `latest`, `page`, `unit` |
| A6 | Giá năng lượng | Kỳ điều hành mới nhất | Bộ Công Thương và Petrolimex (giá xăng dầu theo kỳ); quyết định biểu giá điện của EVN. Phần chạm công ty: báo cáo phát triển bền vững (điện, nhiên liệu tiêu thụ) nếu có | Số chung như bên trái; tiền năng lượng của công ty thì hỏi chủ | Khi thiếu: "Tiền điện và nhiên liệu mỗi tháng của công ty khoảng bao nhiêu?" | `latest`, `page`, `unit` |
| A7 | Đầu tư công và vốn nước ngoài | Tháng mới nhất, lũy kế từ đầu năm | Bộ Tài chính (giải ngân đầu tư công); Cục Thống kê và cơ quan quản lý đầu tư nước ngoài (FDI đăng ký, thực hiện) | Như bên trái | Không | `latest`, `page`, `unit` |
| A8 | Xuất nhập khẩu và thuế quan | Tháng mới nhất, lũy kế + thuế đang áp của nước mua | Số liệu hải quan (customs.gov.vn); văn bản thuế của nước mua (Mỹ: USTR, Nhà Trắng; EU: Công báo EU). Phần chạm công ty: TM (thông tin bộ phận), bộ phận theo vùng địa lý | Số chung như bên trái; khách nước ngoài có thể thấy ở dữ liệu vận đơn nhập khẩu công khai của Mỹ; phần xuất khẩu thì hỏi chủ | Khi thiếu: "Xuất khẩu chiếm khoảng bao nhiêu phần trăm doanh thu, nước nào mua nhiều nhất?" | `latest`, `page`, `unit`, `scope` (pháp nhân Việt Nam) |
| A9 | Hiệp định thương mại | Biểu thuế đang hiệu lực + lộ trình năm tới | Nghị định biểu thuế xuất nhập khẩu ưu đãi đặc biệt theo từng hiệp định (EVFTA, CPTPP, RCEP); Bộ Công Thương, Trung tâm WTO của VCCI; tra đúng mã HS của mặt hàng | Như bên trái; mã HS hỏi chủ khi không thấy | Khi thiếu và công ty có xuất khẩu: "Mặt hàng xuất chính của công ty mang mã HS nào?" | `latest` (còn hiệu lực), `page` |
| A10 | Thuế và chính sách chung | Văn bản hiệu lực năm chạy + năm tới | Văn bản của Bộ Tài chính và cơ quan thuế; Công báo. Phần chạm công ty: TM (thuế thu nhập doanh nghiệp), gồm thuế suất áp dụng và ưu đãi | Số chung như bên trái; ưu đãi riêng thì hỏi chủ | Khi thiếu: "Công ty có đang hưởng ưu đãi thuế thu nhập doanh nghiệp nào không, tới năm nào?" | `latest`, `page`, `scope` (thuế suất phổ thông hay ưu đãi) |
| A11 | Lao động và lương | Nghị định lương tối thiểu vùng đang hiệu lực + mức từ 1/1 năm tới | Nghị định lương tối thiểu vùng; Cục Thống kê (thu nhập bình quân); báo cáo lương thị trường có ngày. Phần chạm công ty: BCTN (số người, thu nhập bình quân) | Số chung như bên trái; lương của công ty thì hỏi chủ | Khi thiếu: "Lương bình quân một người làm mỗi tháng ở công ty khoảng bao nhiêu?" | `latest`, `page`, `unit` |
| A12 | Dân số | Năm mới nhất | Niên giám thống kê, điều tra dân số giữa kỳ của Cục Thống kê, cho vùng bán chính ở C4 | Như bên trái | Khi C4 không nói vùng bán: "Công ty bán nhiều nhất ở tỉnh, thành nào?" | `latest`, `page` |
| A13 | Xã hội và thói quen | 2 năm gần nhất | Khảo sát người tiêu dùng có ngày (NielsenIQ, Kantar, Decision Lab); sách trắng thương mại điện tử của Bộ Công Thương | Như bên trái | Không | `latest`, `page` |
| A14 | Công nghệ chung | 2 năm gần nhất | Sách trắng thương mại điện tử; báo cáo e-Conomy SEA; số thanh toán không tiền mặt của Ngân hàng Nhà nước | Như bên trái | Không | `latest`, `page` |
| A15 | Môi trường và khí hậu | Năm mới nhất + lộ trình thuế carbon biên giới của EU | Chung: văn bản chiến lược khí hậu của Chính phủ; quy định thuế carbon biên giới của EU. Phần riêng: BCTN hay báo cáo phát triển bền vững (phát thải, năng lượng); TM (thông tin bộ phận) cho phần bán sang EU | Chung như bên trái; phần riêng hỏi chủ khi có xuất khẩu | Khi thiếu và có xuất khẩu: "Công ty có bán hàng sang EU không, mặt hàng nào?" | `latest`, `page` |
| A16 | Chính trị và luật chung | Luật có hiệu lực trong 12 tháng tới | Công báo (congbao.chinhphu.vn), cơ sở dữ liệu văn bản pháp luật, trang của Quốc hội; phần riêng là luật chạm ngành của công ty | Như bên trái | Không | `latest` (còn hiệu lực), `page` |

### B. Yếu tố ảnh hưởng ngành (19)
Nhóm B dùng chung cho các khách cùng ngành trong 7 ngày. Hai cột nguồn chỉ khác ở phần nói về chính công ty: B4, B5, B13, B17 và vị trí của công ty ở B10.

| Mã | Yếu tố | Kỳ cần | Niêm yết: lấy ở đâu | Chưa niêm yết: lấy ở đâu | Hỏi chủ khi nào (câu mẫu) | Phép kiểm |
|---|---|---|---|---|---|---|
| B1 | Quy mô và tăng trưởng ngành | 3 năm + dự báo năm tới | Hiệp hội ngành (ví dụ hiệp hội nhựa, thép, thủy sản, dệt may); chỉ số sản xuất theo ngành của Cục Thống kê; BCTN của công ty đầu ngành, phần thị trường; báo cáo ngành của CTCK; tổ chức quốc tế của ngành (ví dụ Hội đồng Vàng Thế giới cho vàng) | Như bên trái | Không | `page`, `latest`, `unit`, `scope` (sản lượng hay doanh thu; nội địa hay gồm xuất khẩu), `own_scale` |
| B2 | Động lực cầu | Hiện tại | Suy ra từ A và B1; báo cáo ngành của CTCK; BCTN của đầu ngành | Như bên trái | Không | `sourced_or_asked` |
| B3 | Chu kỳ ngành | 8 quý gần nhất | Doanh thu và biên lãi gộp theo quý của nhóm công ty niêm yết cùng ngành (BCTC quý, CBTT); báo cáo ngành | Như bên trái | Không | `latest`, `page` |
| B4 | Mùa vụ | 8 quý gần nhất | Doanh thu thuần theo quý của chính công ty (BCTC HN quý) và của công ty niêm yết cùng ngành; sản lượng theo quý của hiệp hội | Doanh thu theo quý của công ty niêm yết cùng ngành; sản lượng theo quý của hiệp hội; mùa của chính công ty thì hỏi chủ | Khi thiếu (chưa niêm yết): "Tháng nào trong năm công ty bán nhiều nhất, tháng nào ít nhất?" | `latest`, `page`, `scope` |
| B5 | Giá đầu vào chính | Giá hiện tại + 12 tháng | Tỷ trọng: TM (chi phí sản xuất kinh doanh theo yếu tố) và BCTN (nguyên liệu chính). Giá: sở giao dịch hàng hóa và báo giá ngành có ngày (LME, SGX, Sở Giao dịch Hàng hóa Việt Nam), Bộ Công Thương | Giá như bên trái; tỷ trọng của công ty thì hỏi chủ | Khi thiếu: "Ba nguyên liệu nào chiếm nhiều tiền nhất trong giá vốn, mỗi thứ khoảng bao nhiêu phần trăm?" | `latest`, `page`, `unit` |
| B6 | Giá bán của ngành | 12 tháng | Thông báo điều chỉnh giá của công ty đầu ngành (CBTT, website); chỉ số giá nhóm hàng của Cục Thống kê; báo cáo ngành | Như bên trái; giá của chính công ty thì hỏi chủ | Khi thiếu: "Năm nay công ty đã tăng hay giảm giá bán khoảng bao nhiêu phần trăm?" | `latest`, `page` |
| B7 | Cung toàn ngành | Năm mới nhất + nhà máy sắp chạy | Hiệp hội ngành; báo cáo ngành; CBTT dự án của công ty niêm yết; ĐTM của nhà máy mới (công suất thiết kế) | Như bên trái | Không | `latest`, `page`, `unit`, `own_scale` |
| B8 | Hàng nhập và phòng vệ thương mại | Vụ việc đang hiệu lực hay đang điều tra | Cục Phòng vệ thương mại, Bộ Công Thương (trav.gov.vn): quyết định áp thuế, cảnh báo sớm; cơ quan điều tra của nước nhập khẩu | Như bên trái | Không | `latest`, `page` |
| B9 | Năm lực cạnh tranh | Hiện tại | Suy ra từ B1 đến B19 và nhóm C | Như bên trái | Không | `sourced_or_asked` |
| B10 | Đối thủ chính | Năm mới nhất + quý mới nhất | Đối thủ niêm yết: BCTC HN của từng đối thủ (CBTT, trang cổ đông của họ). Đối thủ chưa niêm yết: TP HNX, bảng xếp hạng doanh nghiệp lớn (chỉ là thứ hạng), báo chí. Thị phần: báo cáo ngành có ghi nguồn | Như bên trái; vị trí của công ty thì hỏi chủ | Khi không có báo cáo nào nói vị trí của công ty: "Ở vùng bán chính, anh/chị đang đứng thứ mấy và ai đứng đầu?" | `page`, `latest`, `scope` (doanh thu thuần, hợp nhất), `unit`, `own_scale` |
| B11 | So với đối thủ | Cùng kỳ với B10 | Suy ra từ B10, C5, C6, C8 | Suy ra từ B10 và câu trả lời của chủ | Khi thiếu: "Khách hay so công ty mình với ai, và mình hơn họ ở điểm nào?" | `scope` (so cùng phạm vi, cùng kỳ), `consistent`, `sourced_or_asked` |
| B12 | Hàng thay thế | Hiện tại | Báo cáo ngành; nghiên cứu của hiệp hội | Như bên trái | Không | `page` |
| B13 | Khách hàng và nhu cầu | Năm mới nhất | BCTN (phần thị trường, nhóm khách); TM (thông tin bộ phận); báo cáo ngành cho cơ cấu nhu cầu cả ngành | Website (khách tiêu biểu, đối tác), báo chí, khách hay đối tác tự công bố nhà cung cấp; cơ cấu thì hỏi chủ | Khi thiếu: "Ba nhóm khách mua nhiều nhất là ai, mỗi nhóm chiếm khoảng bao nhiêu phần trăm doanh thu?" | `page`, `scope` (cả ngành hay của công ty) |
| B14 | Quy định riêng ngành | Văn bản đang hiệu lực | Cơ sở dữ liệu văn bản pháp luật, Công báo, trang của bộ quản lý ngành; ghi số hiệu và ngày hiệu lực | Như bên trái | Không | `latest` (còn hiệu lực, chưa bị thay), `page` |
| B15 | Tiêu chuẩn và chứng nhận | Bản đang hiệu lực | TCVN, QCVN; chứng nhận công ty đang có ghi ở BCTN hay website | Chứng nhận trên website; tra cứu của tổ chức chứng nhận; còn lại hỏi chủ | Khi thiếu: "Công ty đang có những chứng nhận nào (ISO, HACCP, BRC...) và khi nào hết hạn?" | `latest`, `page` |
| B16 | Công nghệ riêng ngành | 2 năm gần nhất | Báo cáo ngành; BCTN của đầu ngành (đầu tư công nghệ) | Như bên trái | Không | `latest`, `page` |
| B17 | Kênh phân phối | Năm mới nhất | BCTN (số đại lý, nhà phân phối, cơ cấu kênh); TM (thông tin bộ phận) | Website (hệ thống đại lý, cửa hàng); gian hàng chính hãng trên sàn thương mại điện tử; cơ cấu kênh thì hỏi chủ | Khi thiếu: "Bao nhiêu phần trăm doanh thu đi qua đại lý, bán thẳng và bán online?" | `page`, `consistent` (số điểm bán với C3, E8) |
| B18 | Sở hữu trí tuệ | Hiện tại | Cục Sở hữu trí tuệ (tra nhãn hiệu, sáng chế); kho nhãn hiệu của WIPO; bản án công khai của Tòa án | Như bên trái | Không | `page` |
| B19 | Số chuẩn của ngành | Năm mới nhất, ít nhất 3 công ty niêm yết cùng ngành | BCTC của từng công ty cùng ngành; code tính tỷ số từ số gốc, không chép tỷ số trang trung gian đã tính sẵn. Không đủ 3 công ty thì `missing` và nói rõ vì sao | Như bên trái | Không | `page`, `latest`, `scope`, `unit` |

### C. Bên trong công ty (13)
| Mã | Yếu tố | Kỳ cần | Niêm yết: lấy ở đâu | Chưa niêm yết: lấy ở đâu | Hỏi chủ khi nào (câu mẫu) | Phép kiểm |
|---|---|---|---|---|---|---|
| C1 | Hồ sơ pháp lý | Hiện hành | BCTN (thông tin chung); giấy chứng nhận đăng ký doanh nghiệp trong CBTT; bản cáo bạch | ĐKDN (tên, mã số thuế, ngày lập, người đại diện, ngành nghề); tra cứu mã số thuế; trang liên hệ của website | Khi không chắc đúng pháp nhân: "Mã số thuế của công ty là gì?" | `page`, `scope` (đúng pháp nhân, không nhầm công ty cùng tên) |
| C2 | Sở hữu và tập đoàn | Kỳ mới nhất | BCTN (cơ cấu cổ đông, công ty con, công ty liên kết); TM (danh sách công ty con) của BCTC HN; BCQT; CBTT thay đổi cổ đông lớn | ĐKDN (thành viên hay cổ đông sáng lập); báo chí (vốn ngoại, quỹ đầu tư); TP HNX (bên bảo lãnh, công ty mẹ) | Khi thiếu: "Ngoài công ty này, anh/chị còn công ty nào cùng nhóm cần tính chung vào kế hoạch không?" | `latest`, `scope` |
| C3 | Quy mô thật | Ngày khóa sổ mới nhất | TM (đặc điểm hoạt động: số nhân viên cuối kỳ, số cửa hàng); BCTN (nhân sự, nhà máy, chi nhánh); bản tin kết quả kinh doanh quý (số cửa hàng cuối kỳ) | Website, chỉ khi tự nêu ("130+" là sàn 130); ĐTM (nhà máy); báo chí phỏng vấn lãnh đạo, có ngày. Không suy từ tin tuyển dụng hay cỡ website | Khi thiếu: "Công ty mình hiện có khoảng bao nhiêu người làm việc?" | `page`, `latest`, `own_scale`, `scope`, `consistent` (với E3, E8, B17) |
| C4 | Mô hình kinh doanh | Hiện hành | BCTN (sản phẩm, khách, kênh); website | Website; báo chí | Khi chưa rõ cách thu tiền: "Khách trả tiền theo cách nào: trả ngay, trả chậm bao nhiêu ngày, hay đặt cọc?" | `page` |
| C5 | Mảng kinh doanh | 3 năm + quý mới nhất | TM (thông tin bộ phận); TM (doanh thu chi tiết). Khi thuyết minh chỉ có một bộ phận thì đọc thêm phần báo cáo của Ban Giám đốc trong BCTN: cơ cấu kênh, sản phẩm | Website (dòng sản phẩm, không có số); tỷ trọng thì hỏi chủ | Khi thiếu: "Mảng nào mang lại nhiều doanh thu nhất, chiếm khoảng bao nhiêu phần trăm?" | `page`, `latest`, `scope` (thuần hay gộp, hợp nhất), `unit`, `consistent` (tổng các mảng bằng C6), `same_doc` |
| C6 | Sức khỏe tài chính | 3 năm + quý mới nhất (cả quý riêng lẫn lũy kế) | BCTC HN năm đã kiểm toán (B01, B02, B03) trong BCTN; BCTC HN quý mới nhất trên trang cổ đông và CBTT HOSE, HNX; văn bản giải trình biến động lợi nhuận đi kèm | TP HNX (báo cáo tài chính năm và chỉ tiêu tài chính của tổ chức phát hành trái phiếu); báo chí trích số của chính công ty, có ngày và ghi rõ "theo báo"; bảng xếp hạng doanh nghiệp lớn chỉ cho thứ hạng, không cho số | Khi thiếu: "Doanh thu năm vừa rồi của công ty khoảng bao nhiêu?" | `page`, `source_period`, `latest`, `scope`, `unit`, `consistent`, `sourced_or_asked`, `same_doc` |
| C7 | Vận hành và công suất | Năm mới nhất | BCTN (công suất thiết kế, sản lượng); bản cáo bạch; CBTT dự án | ĐTM hay giấy phép môi trường (công suất thiết kế); quyết định chủ trương đầu tư của tỉnh; báo chí | Khi thiếu mức đang dùng: "Máy móc, xưởng hoặc cửa hàng hiện đang dùng khoảng bao nhiêu phần trăm công suất?" | `page`, `unit`, `latest`, `own_scale` |
| C8 | Mốc so sánh vận hành | 3 năm + quý mới nhất | Code tính từ B01 và B02 của C6: ngày tồn kho = tồn kho / giá vốn x 365; ngày thu tiền = phải thu / doanh thu thuần x 365. Mô hình không tự viết số | Hỏi chủ | Khi thiếu: "Trung bình khách trả tiền sau bao nhiêu ngày kể từ khi giao hàng?" | `consistent` (tính lại được từ C6), `scope`, `latest` |
| C9 | Hệ thống và dữ liệu | Hiện hành | BCTN (chuyển đổi số); câu chuyện khách hàng do hãng phần mềm công bố; tin tuyển dụng (phần mềm yêu cầu) | Câu chuyện khách hàng của hãng phần mềm; tin tuyển dụng; còn lại hỏi chủ | Khi thiếu: "Công ty đang dùng phần mềm gì cho kế toán, bán hàng và kho?" | `page`, `latest` |
| C10 | Năng lực lõi | Hiện tại | Suy ra từ nhóm C và B11 | Suy ra; xác nhận với chủ | Khi thiếu căn cứ: "Theo anh/chị, khách chọn công ty mình thay vì đối thủ vì điều gì?" | `sourced_or_asked` |
| C11 | Chuỗi tạo ra tiền | 3 năm + quý mới nhất | Code tính từ BCTC (ngày thu tiền, ngày tồn kho, ngày trả người bán); BCTN nếu nêu chỗ chậm | Hỏi chủ | Khi thiếu: "Từ lúc nhận đơn tới lúc thu được tiền thường mất bao nhiêu ngày, chậm nhất ở khâu nào?" | `consistent` (với C8), `sourced_or_asked` |
| C12 | Kế hoạch đã công bố | Năm hiện hành + năm tới nếu có | NQ ĐHĐCĐ mới nhất (thường niên và bất thường) và tờ trình kế hoạch trong tài liệu họp; NQ HĐQT điều chỉnh kế hoạch. Ghi rõ doanh thu "gộp" hay "thuần", hợp nhất hay công ty mẹ | Báo chí (lãnh đạo nêu mục tiêu, có ngày); TP HNX (phương án dùng vốn) | Khi thiếu: "Năm nay công ty đặt mục tiêu doanh thu và lợi nhuận bao nhiêu?" | `page`, `latest`, `scope` (gộp hay thuần), `consistent` |
| C13 | Tin gần đây | 12 tháng qua | CBTT bất thường; NQ HĐQT; TM (sự kiện phát sinh sau ngày kết thúc kỳ kế toán); TM (nợ tiềm tàng); báo chí | Báo chí; bản án công khai; danh sách doanh nghiệp bị xử phạt hay nợ thuế do cơ quan nhà nước công khai; ĐKDN (đổi người đại diện) | Không | `page`, `latest` |

### D. Tư thế rủi ro (10)
Phần "hiện trạng" (công ty đang ở đâu) là dữ kiện, lấy theo cột nguồn. Phần "ngưỡng" (chủ chịu tới đâu) luôn là của chủ; máy và động cơ chỉ gợi ý.

| Mã | Yếu tố | Kỳ cần | Niêm yết: lấy ở đâu | Chưa niêm yết: lấy ở đâu | Hỏi chủ khi nào (câu mẫu) | Phép kiểm |
|---|---|---|---|---|---|---|
| D1 | Mục tiêu số 1 lúc này | Hiện tại | Gợi ý suy từ C6 (lỗ hay lãi, quý mới nhất), C12, G4 | Gợi ý suy từ câu trả lời của chủ và G4 | Luôn: "Năm tới, điều anh/chị cần giữ nhất là gì: tăng doanh thu, giữ biên lãi, giữ tiền mặt, đúng luật hay khách hài lòng?" | `owner_call`, `sourced_or_asked` |
| D2 | Mức lỗ tối đa chấp nhận | Năm tới | Gợi ý do động cơ tính từ lợi nhuận và vốn chủ ở C6 | Hỏi chủ | Luôn: "Trong năm tới, nếu kịch bản xấu xảy ra, anh/chị chịu lỗ tối đa bao nhiêu?" | `owner_call` |
| D3 | Tiền mặt tối thiểu | Hiện tại | Gợi ý: chi phí một tháng = (giá vốn + chi phí bán hàng + chi phí quản lý) / 12, lấy từ B02 năm mới nhất ở C6 | Gợi ý từ câu trả lời C6; hỏi chủ | Luôn: "Tài khoản luôn phải còn tiền đủ chi bao nhiêu tháng?" | `owner_call`, `consistent` |
| D4 | Nợ vay tối đa | Hiện trạng: ngày khóa sổ mới nhất. Ngưỡng: năm tới | Hiện trạng: B01 (vay ngắn và dài hạn, vốn chủ); TM (vay và nợ thuê tài chính); B02 (chi phí lãi vay, lợi nhuận trước thuế). Code tính nợ vay / vốn chủ và số lần lợi nhuận trước lãi vay trả được lãi | TP HNX (hệ số nợ trên vốn chủ mà tổ chức phát hành phải công bố); còn lại hỏi chủ | Hiện trạng khi thiếu: "Tổng nợ vay hiện nay khoảng bao nhiêu, và bao nhiêu phải trả trong 12 tháng tới?" Ngưỡng luôn hỏi: "Nợ vay tối đa bằng bao nhiêu lần vốn chủ thì anh/chị còn yên tâm?" | `latest`, `scope`, `consistent` (với E1, E7), `owner_call` (ngưỡng), `same_doc` |
| D5 | Tập trung khách hàng | Hiện trạng: năm mới nhất. Ngưỡng: năm tới | Hiện trạng: TM (phải thu ngắn hạn của khách hàng), phần chi tiết khách chiếm tỷ trọng lớn; TM (bên liên quan), phần doanh thu với bên liên quan; BCTN. Phải ghi đây là tỷ trọng công nợ, không phải tỷ trọng doanh thu | Hỏi chủ | Hiện trạng khi thiếu: "Khách lớn nhất chiếm khoảng bao nhiêu phần trăm doanh thu năm vừa rồi?" Ngưỡng luôn hỏi: "Một khách chiếm tối đa bao nhiêu phần trăm doanh thu thì anh/chị còn yên tâm?" | `page`, `latest`, `scope` (công nợ hay doanh thu), `owner_call`, `same_doc` |
| D6 | Tập trung nguồn hàng và thị trường | Năm mới nhất + lũy kế quý mới nhất | TM (nghiệp vụ và số dư với bên liên quan), phần mua hàng; TM (thông tin bộ phận) theo vùng; BCQT (giao dịch bên liên quan); BCTN (nhà cung cấp chính). Mẫu số là tổng chi phí nguyên vật liệu ở TM (chi phí theo yếu tố) | Hỏi chủ | Khi thiếu: "Nhà cung cấp lớn nhất chiếm khoảng bao nhiêu phần trăm tiền mua hàng, và nếu họ ngưng thì bao lâu mới có nguồn thay?" | `page`, `latest`, `scope` (mẫu số nào), `same_doc` |
| D7 | Khẩu vị với việc mới | Hiện tại | Gợi ý: ngân sách đầu tư đã duyệt trong NQ ĐHĐCĐ | Hỏi chủ | Luôn: "Với một việc mới chưa chắc thắng, anh/chị muốn thử nhỏ trước hay làm lớn ngay, và dành tối đa bao nhiêu phần lợi nhuận cho nó?" | `owner_call` |
| D8 | Phòng ngừa tỷ giá, lãi suất, giá nguyên liệu | Ngày khóa sổ mới nhất | TM (quản lý rủi ro tài chính): rủi ro tỷ giá, lãi suất, giá hàng hóa; TM (công cụ phái sinh); TM (vay), phần lãi thả nổi. Câu "chưa dùng công cụ phái sinh" là dữ kiện có nguồn | Hỏi chủ | Phần còn lại cho chủ: "Công ty có khóa trước tỷ giá, lãi suất hoặc giá nguyên liệu không, và khóa tới khi nào?" | `page`, `latest`, `same_doc` |
| D9 | Ranh giới không vượt | Hiện tại | Gợi ý: điều lệ và quy chế quản trị (giới hạn bảo lãnh, giao dịch bên liên quan phải qua ĐHĐCĐ) | Hỏi chủ | Luôn: "Có điều gì công ty nhất định không làm dù có lời, ví dụ vay nóng, bán dưới giá vốn hay chậm lương?" | `owner_call` |
| D10 | Khẩu vị từng mảng | Hiện tại; chỉ khi C5 có từ 2 mảng | Danh sách mảng lấy từ TM (thông tin bộ phận) ở C5 | Danh sách mảng từ câu trả lời C5 | Luôn, khi có từ 2 mảng: "Mảng nào anh/chị chấp nhận lỗ một thời gian để lớn, mảng nào phải luôn có lãi?" | `owner_call`, `consistent` (mảng khớp C5) |

### E. Ràng buộc (10)
| Mã | Yếu tố | Kỳ cần | Niêm yết: lấy ở đâu | Chưa niêm yết: lấy ở đâu | Hỏi chủ khi nào (câu mẫu) | Phép kiểm |
|---|---|---|---|---|---|---|
| E1 | Vốn | Ngày khóa sổ của quý mới nhất + các sự kiện từ ngày đó tới ngày chạy | B01 quý mới nhất: tiền, tiền gửi có kỳ hạn, đầu tư nắm giữ đến ngày đáo hạn ngắn hạn. TM (tiền): khoản bị hạn chế, ký quỹ. TM (vay và nợ thuê tài chính): nợ đến hạn trong 12 tháng, tài sản thế chấp. TM (sự kiện phát sinh sau ngày kết thúc kỳ kế toán). NQ HĐQT tạm ứng cổ tức; NQ ĐHĐCĐ chia cổ tức hay phát hành thêm. Code tính trần: tiền + tiền gửi - khoản bị hạn chế - khoản đã duyệt chi; nợ ngắn hạn đứng cạnh | TP HNX (tiền cuối kỳ của tổ chức phát hành); còn lại hỏi chủ | Chưa niêm yết, khi thiếu: "Hiện công ty có bao nhiêu tiền dùng được ngay, sau khi trừ các khoản đã hứa chi?" Mọi công ty: "Hạn mức vay ngân hàng còn dùng được khoảng bao nhiêu?" (hạn mức chưa dùng hầu như không công bố) | `page`, `source_period`, `latest`, `after_period`, `scope`, `unit`, `same_doc`, `sourced_or_asked` |
| E2 | Công suất | Năm mới nhất | BCTN (công suất công bố); TM (tài sản cố định, xây dựng cơ bản dở dang); TM (cam kết vốn): máy, nhà xưởng sắp nhận; CBTT dự án | ĐTM hay giấy phép môi trường; quyết định chủ trương đầu tư; danh sách doanh nghiệp trong khu công nghiệp | Khi thiếu: "Nếu đơn hàng tăng gấp rưỡi, chỗ nào hết sức trước: máy, mặt bằng, kho hay người?" | `page`, `unit`, `latest`, `consistent` (với C7) |
| E3 | Con người | Ngày khóa sổ mới nhất | Số người lấy từ C3; mức lương thị trường từ A11; BCTN (kế hoạch tuyển hay cắt giảm, thu nhập bình quân) | Tin tuyển dụng (vị trí đang tuyển, không suy ra số người); số người từ C3 | Phần còn lại cho chủ: "Việc nào đang thiếu người nhất mà anh/chị chưa tuyển được?" | `consistent` (với C3), `latest`, `sourced_or_asked` |
| E4 | Pháp lý và giấy phép | Hiện hành | BCTN; CBTT (giấy phép mới, bị thu hồi, bị đình chỉ); báo cáo phát triển bền vững; B14 | ĐTM hay giấy phép môi trường; quyết định của sở ngành; B14 | Khi thiếu: "Có giấy phép nào sắp hết hạn hoặc đang chờ cấp mà nếu chậm thì kế hoạch phải lùi?" | `page`, `latest` |
| E5 | Thời gian và mùa vụ | 8 quý gần nhất + lịch năm tới | Doanh thu theo quý ở BCTC HN quý (cùng nguồn với B4); lịch Tết, mùa vụ của ngành | B4; hỏi chủ | Khi thiếu: "Có hạn cứng nào trong năm mà lỡ là mất cả mùa không?" | `latest`, `consistent` (với B4) |
| E6 | Hợp đồng đang ràng buộc | Ngày khóa sổ mới nhất | TM (cam kết thuê hoạt động): tiền thuê tối thiểu theo hạn dưới 1 năm, 1 đến 5 năm, trên 5 năm. TM (cam kết vốn, cam kết mua bán). TM (nợ tiềm tàng): bảo lãnh. CBTT hợp đồng lớn. BCTN: độc quyền, bao tiêu | Báo chí (nhượng quyền, độc quyền, hợp đồng lớn); hỏi chủ | Khi thiếu: "Công ty có hợp đồng thuê, mua tối thiểu hay độc quyền nào phải trả tiền dù kế hoạch thay đổi không, tổng khoảng bao nhiêu?" | `page`, `latest`, `unit`, `same_doc` |
| E7 | Cam kết với ngân hàng và cổ đông | Ngày khóa sổ mới nhất + nghị quyết tới ngày chạy | TM (vay): bên cho vay, kể cả cá nhân và bên liên quan; tài sản bảo đảm; kỳ hạn; lãi suất. TM (vốn chủ sở hữu): cổ tức đã công bố. NQ ĐHĐCĐ: cổ tức, phát hành, các việc phải xin cổ đông. NQ HĐQT: tạm ứng cổ tức, vay bên liên quan. Điều kiện trái phiếu nếu có. Điều lệ | TP HNX (điều kiện trái phiếu, tài sản bảo đảm, cam kết tài chính); hỏi chủ | Khi thiếu: "Khoản vay nào có điều kiện mà nếu vi phạm thì ngân hàng được đòi trước hạn, ví dụ nợ trên vốn chủ không quá bao nhiêu?" | `page`, `latest`, `after_period`, `same_doc` |
| E8 | Chuỗi cung ứng và phân phối | Ngày khóa sổ mới nhất | TM (bên liên quan): nhà cung cấp lớn; BCTN (nhà máy, kho, hệ thống phân phối); bản tin kết quả kinh doanh (số điểm bán cuối kỳ) | Website (hệ thống đại lý, kho); hỏi chủ | Phần còn lại cho chủ: "Nguồn hàng hay kho vận nào mà nếu đứt thì anh/chị phải dừng sản xuất hoặc giao hàng?" | `page`, `source_period`, `latest`, `consistent` (với C3, B17) |
| E9 | Sức của đội quản lý | Hiện tại | Gợi ý: BCTN (ban điều hành, thay đổi cấp cao) và C13 | Hỏi chủ | Luôn: "Đội quản lý hiện gánh được tối đa mấy việc lớn cùng lúc mà không bỏ bê việc đang chạy?" | `owner_call` |
| E10 | Thiếu số liệu | Hiện tại | Code liệt kê từ các yếu tố còn `missing` và các câu hỏi còn mở; không tìm web | Như bên trái | Không hỏi riêng; mỗi số thiếu đã có câu hỏi ở yếu tố của nó | `sourced_or_asked` |

### F. Chiến lược (12)
| Mã | Yếu tố | Kỳ cần | Niêm yết: lấy ở đâu | Chưa niêm yết: lấy ở đâu | Hỏi chủ khi nào (câu mẫu) | Phép kiểm |
|---|---|---|---|---|---|---|
| F1 | Tầm nhìn 3 đến 5 năm | 3 đến 5 năm tới | Nháp suy từ F2, C12, phần định hướng phát triển của BCTN | Nháp suy từ F2, website và câu trả lời của chủ | Luôn xác nhận: "Ba đến năm năm nữa anh/chị muốn công ty lớn cỡ nào và được biết đến vì điều gì?" | `owner_call`, `sourced_or_asked` |
| F2 | Sứ mệnh | Hiện hành | BCTN (tầm nhìn, sứ mệnh); trang giới thiệu của website; trích nguyên văn | Trang giới thiệu của website | Khi không công bố: "Anh/chị nói giúp một câu: công ty mình có mặt để làm gì cho khách?" | `page` |
| F3 | Người liên quan | Hiện tại | Gợi ý từ C2 (cổ đông lớn, HĐQT) và E7 (ngân hàng cho vay) | Gợi ý từ ĐKDN (thành viên góp vốn); hỏi chủ | Luôn: "Với một quyết định lớn, ngoài anh/chị còn ai phải đồng ý hoặc có thể cản?" | `owner_call` |
| F4 | Các hướng đi | 3 đến 5 năm; quy mô theo năm đầy đủ mới nhất và quý mới nhất | Suy ra từ A đến E. Quy mô (stake) do code tính từ C6, C8 khi có | Như bên trái; loại thiếu số chỉ chủ biết thì chờ chủ (`awaiting`) | Khi quy mô của một loại cần số chỉ chủ biết: "Thị phần của công ty ở vùng bán chính khoảng bao nhiêu phần trăm?" | `own_scale`, `latest`, `after_period` (trần E1), `scope`, `sourced_or_asked` |
| F5 | Tác động lên vận hành | Theo phương án | Động cơ tính từ F4 và E1, E2, E3 | Như bên trái | Khi giá của phương án không có nguồn: "Phương án A cần khoảng bao nhiêu tiền đầu tư?" | `consistent` (với E1, E2, E3), `sourced_or_asked` |
| F6 | Hướng dài hạn đã chọn | 3 đến 5 năm | Chủ chọn trong F4 | Như bên trái | Luôn: "Trong các hướng đi trên, anh/chị chọn hướng nào làm chính?" | `owner_call` |
| F7 | Đồng bộ các bộ phận | Năm tới | Động cơ tính | Như bên trái | Không | `consistent` |
| F8 | Cơ cấu tổ chức | Hiện tại | Gợi ý từ sơ đồ tổ chức trong BCTN | Website (đội ngũ lãnh đạo); hỏi chủ | Luôn: "Ai đang giữ việc bán hàng, sản xuất, tài chính; có việc nào chưa ai giữ?" | `owner_call` |
| F9 | Mục tiêu năm và mốc gốc | Mốc gốc: năm đầy đủ mới nhất + lũy kế quý mới nhất. Mục tiêu: năm tới | Mốc gốc từ C6; kế hoạch từ C12, so cùng phạm vi (thuần với thuần) | Mốc gốc từ câu trả lời C6 | Luôn: "Mục tiêu doanh thu năm tới anh/chị muốn đặt bao nhiêu?" | `latest`, `scope`, `consistent` |
| F10 | Chiến lược từng mảng | 3 năm tới; chỉ khi C5 có từ 2 mảng | BCTN (định hướng từng mảng); C5 | Câu trả lời C5 | Luôn, khi có từ 2 mảng: "Mảng nào giữ, mảng nào đẩy, mảng nào thu hẹp?" | `consistent` (với C5), `owner_call` |
| F11 | Trải nghiệm khách | 12 tháng qua | BCTN (khảo sát khách nếu có); đánh giá công khai (bản đồ, sàn thương mại điện tử); báo chí | Đánh giá công khai; báo chí; hỏi chủ | Khi thiếu: "Khách hay phàn nàn nhất về điều gì?" | `page`, `latest` |
| F12 | Tái cấu trúc, mua bán | 12 tháng qua | NQ ĐHĐCĐ và NQ HĐQT (mua, bán, góp vốn công ty con); CBTT; TM (đầu tư vào công ty con, công ty liên kết) | Báo chí; ĐKDN (thay đổi thành viên góp vốn) | Khi thiếu: "Anh/chị có đang cân nhắc mua, bán hay góp vốn với công ty nào không?" | `page`, `latest` |

### G. Thực thi và theo dõi (7)
| Mã | Yếu tố | Kỳ cần | Niêm yết: lấy ở đâu | Chưa niêm yết: lấy ở đâu | Hỏi chủ khi nào (câu mẫu) | Phép kiểm |
|---|---|---|---|---|---|---|
| G1 | Việc lớn và thứ tự | 12 tháng tới | Động cơ dựng từ F4, F6 | Như bên trái | Luôn: "Trong các việc này, việc nào anh/chị muốn làm trước?" | `consistent`, `owner_call` (thứ tự) |
| G2 | Làm ngay, làm tiếp, làm sau | 12 tháng tới | Động cơ xếp theo G1 và E9 | Như bên trái | Không | `consistent` (số việc làm ngay không quá E9) |
| G3 | Thước đo | Mốc gốc: kỳ mới nhất | Động cơ; mốc gốc lấy từ C6, C8 | Mốc gốc từ câu trả lời của chủ | Không | `latest`, `sourced_or_asked` |
| G4 | Rủi ro và cơ hội | 12 tháng tới | TM (quản lý rủi ro tài chính); TM (nợ tiềm tàng); TM (sự kiện sau ngày kết thúc kỳ); mục rủi ro của BCTN; CBTT; A8, B8, C13 | Báo chí; A, B, C13 | Luôn cho người giữ: "Ai sẽ giữ việc theo dõi rủi ro này?" | `page`, `latest`, `own_scale` (mức thiệt ở tầm công ty), `sourced_or_asked` |
| G5 | Nguyên tắc | Hiện tại | Suy ra; mỗi ngưỡng trong luật lấy từ hồ sơ hay của chủ | Như bên trái | Luôn duyệt: "Luật nào trong danh sách anh/chị muốn bỏ hay sửa mức?" | `sourced_or_asked`, `owner_call` |
| G6 | Ngoại lệ có hạn | Hiện tại | Chủ | Chủ | Luôn: "Hiện có ngoại lệ nào đang chạy, ai chịu và hết hạn ngày nào?" | `owner_call` |
| G7 | Điểm xem lại | Giá trị hiện tại: kỳ mới nhất | Số theo dõi lấy từ các yếu tố đã có nguồn; mức lệch là của chủ | Như bên trái | Luôn cho mức lệch: "Các số đang theo dõi lệch bao nhiêu phần trăm so với hiện tại thì anh/chị muốn xem lại kế hoạch?" | `latest`, `sourced_or_asked`, `owner_call` |

---

## 3. Các yếu tố đọc từ cùng một tài liệu

### Luật
- Mỗi tài liệu dưới đây được đọc một lần, và một lần đọc điền mọi yếu tố trong hàng của nó. Ví dụ: BCTC HN quý mới nhất, BCTC HN năm trong BCTN, nghị quyết.
- Khi một yếu tố trong hàng đã trích tài liệu đó, yếu tố khác cùng hàng chỉ có hai cách ra:
  - có số từ chính tài liệu đó;
  - hoặc ghi "đã đọc <mục thuyết minh> của <tài liệu>, không có".

  Không yếu tố nào được ghi "chưa tìm được nguồn" trong khi một yếu tố cùng hàng đã trích tài liệu đó (phép kiểm `same_doc`).
- Cả hai lỗi lớn của bộ kiểm chứng đều thuộc loại này:
  - PNJ: C6 trích BCTC HN quý III/2026, nhưng E1, E6, E7, D8 vẫn để trống. Thuyết minh của chính báo cáo đó có khoản vay 700 tỷ đồng của Chủ tịch HĐQT, cam kết thuê 1.759,68 tỷ đồng và câu "chưa sử dụng công cụ phái sinh".
  - Bình Minh: C5 trích BCTN 2025, trang 111, nhưng D6 vẫn để trống. Thuyết minh bên liên quan trên chính trang đó ghi khoản mua của TPC Vina.

### Công ty niêm yết
| Tài liệu | Phần cần đọc | Yếu tố được điền |
|---|---|---|
| BCTC HN quý mới nhất và BCTC HN năm (trong BCTN), bảng chính | B01 | C6 (tiền, tiền gửi, nợ vay, tồn kho, phải thu), E1, D4, C8, D3 (gợi ý) |
| | B02 | C6 (doanh thu thuần, lãi gộp, lãi sau thuế), C8, B4, E5, D2 (gợi ý), D3 (gợi ý), F9 (mốc gốc) |
| | B03 | C6 (dòng tiền kinh doanh) |
| Cùng báo cáo, thuyết minh | Đặc điểm hoạt động (số nhân viên, số cửa hàng) | C3, E3 |
| | Thông tin bộ phận | C5, D6 (theo vùng), D10, F10, A8 (phần xuất khẩu) |
| | Doanh thu chi tiết, các khoản giảm trừ doanh thu | C5, kiểm `scope` của C12 (gộp hay thuần) |
| | Tiền, tiền gửi, khoản bị hạn chế | E1 |
| | Phải thu khách hàng | D5, C8 |
| | Vay và nợ thuê tài chính | E1 (nợ đến hạn, tài sản thế chấp), E7, D4, A3 (lãi suất công ty trả) |
| | Nghiệp vụ và số dư với bên liên quan | D6, E8, C2, D5 (doanh thu bên liên quan) |
| | Cam kết thuê hoạt động, cam kết vốn | E6, E2 |
| | Quản lý rủi ro tài chính, công cụ phái sinh | D8, A4 (phần chạm), A3 (phần chạm), D5 (rủi ro tín dụng), G4 |
| | Chi phí sản xuất kinh doanh theo yếu tố | B5 (tỷ trọng nguyên liệu), D6 (mẫu số), A11 (chi phí nhân công) |
| | Thuế thu nhập doanh nghiệp | A10 (phần chạm) |
| | Vốn chủ sở hữu, cổ tức | E7, C12, `after_period` của E1 |
| | Nợ tiềm tàng, sự kiện phát sinh sau ngày kết thúc kỳ | C13, G4, E6 (bảo lãnh), `after_period` của E1 |
| | Danh sách công ty con, đầu tư vào công ty con và liên kết | C2, F12 |
| BCTN, phần kể chuyện | Thông tin chung, cơ cấu cổ đông | C1, C2 |
| | Nhân sự, nhà máy, hệ thống phân phối | C3, C7, E2, E8, B17 |
| | Báo cáo Ban Giám đốc: cơ cấu kênh, sản phẩm, thị trường | C4, C5, B13, B17 |
| | Tầm nhìn, sứ mệnh, định hướng | F2, F1, F10 |
| | Quản trị rủi ro | G4 |
| | Phát triển bền vững | A15 (phần riêng), A6 (phần chạm), E4 |
| | Sơ đồ tổ chức, ban điều hành | F8 (gợi ý), E9 (gợi ý) |
| NQ ĐHĐCĐ mới nhất (thường niên và bất thường) và tài liệu họp | | C12, E7, F12, D7 (gợi ý ngân sách), `after_period` của E1 (cổ tức, phát hành) |
| NQ HĐQT và CBTT bất thường từ ngày khóa sổ tới ngày chạy | | E1 (`after_period`: tạm ứng cổ tức, vay mới), E7, C13, F12 |
| BCQT (6 tháng, năm) | | C2, D6, E7 (giao dịch với bên liên quan) |
| Bản tin kết quả kinh doanh quý | | C3 (số cửa hàng cuối kỳ), E8, B17; kiểm `consistent` với thuyết minh đặc điểm hoạt động |

### Công ty chưa niêm yết
| Tài liệu | Yếu tố được điền |
|---|---|
| ĐKDN và tra cứu mã số thuế | C1, C2, F3 (gợi ý), C13 (đổi người đại diện), F12 (đổi thành viên góp vốn) |
| TP HNX (khi công ty hay công ty mẹ phát hành trái phiếu) | C6, E1, D4, E7, C2, C12 (phương án dùng vốn) |
| ĐTM hay giấy phép môi trường, quyết định chủ trương đầu tư | C7, E2, E4, C3 (nhà máy), B7 |
| Website: giới thiệu, sản phẩm, hệ thống đại lý, tuyển dụng | C1, C3 (chỉ khi tự nêu), C4, C5 (dòng sản phẩm), B13, B15, B17, E3, E8, F2 |
| Bài báo phỏng vấn lãnh đạo (một bài thường có doanh thu, số người, mục tiêu, thị trường) | C3, C6, C12, A8 (phần xuất khẩu), F1 (gợi ý); mỗi số ghi "theo báo" và ngày bài |

Với công ty chưa niêm yết, một nguồn thường chỉ cho một phần. Phần còn thiếu ở C6, E1, D4 thành câu hỏi cho chủ, không bao giờ thành số đoán (BRD, mục "Đạt khi").

---

## 4. Chỗ hở so với code hôm nay

Xếp theo mức gây hiểu sai cho chủ: chỗ hở làm sai trần tiền hay sai bức tranh hiện tại đứng trước, chỗ hở chỉ làm hồ sơ kém tin cậy đứng sau. Mỗi dòng nêu yếu tố, phép kiểm hay nguồn còn thiếu, và file nên sửa. Tài liệu này không viết code.

| Hạng | Yếu tố | Code đang thiếu | File |
|---|---|---|---|
| 1 | E1, và trần tiền ở mọi phương án F4 | `after_period` và nợ đến hạn. Hôm nay `e1Ceiling` chỉ trừ khoản bị hạn chế cùng kỳ. Nó không trừ cổ tức đã duyệt sau ngày khóa sổ (Bình Minh: tạm ứng 532,10 tỷ đồng, duyệt 28/10/2026) và không đặt nợ vay ngắn hạn cạnh trần (PNJ: 4.320,57 tỷ đồng nợ ngắn hạn so với 1.324,80 tỷ đồng tiền). Cần thêm khóa số cho nợ ngắn hạn và khoản đã duyệt chi; prompt E1 phải đọc NQ HĐQT và TM sự kiện sau kỳ | `packages/api/src/ceo/research/synth.ts` (`e1Ceiling`, `liquidityItem`); `prompts.ts` và `elements.ts` (việc của E1); khóa mới ở `FIGURE_KEYS`, `packages/data-provider/src/ceo/aop/dossier.ts`; ghi vào `deploy/cloudflare/AI-CONTRACT.md` §4 |
| 2 | C6, và mọi thứ dựng trên C6: F4, F9, G7, C8 | `latest` cho quý. Prompt có xin quý mới nhất, nhưng code không kiểm. Bình Minh dừng ở năm 2025 trong khi BCTC quý III/2026 đã có từ 15/10/2026; biên lãi gộp đã giảm từ 46,09% xuống 40,31% mà hồ sơ không thấy. Cần một luật: công ty niêm yết mà ngày chạy cách cuối quý hơn 45 ngày thì C6 thiếu quý đó là bị loại và hỏi lại một lần | `packages/api/src/ceo/research/normalize.ts` (mã loại mới) hoặc `pipeline.ts` (sau lượt company, đã biết `isListedCompany`); câu nhắc ở `prompts.ts` (`REJECT_HINTS`) |
| 3 | E6, E7, D8, D6, D4, D5 | `same_doc` và cách đọc thuyết minh. E6, D4, D5 không thuộc lượt tìm nào (`SECTION_ELEMENTS`). D6, D8, E7 nằm ở lượt regulation, chạy song song và tách khỏi lát C5, C6, C8, nên không biết tệp BCTC mà lát kia đã mở. Cầu nối duy nhất hôm nay là `liquidityItem` (C6 sang E1). Cần: (a) một lần đọc thuyết minh nhận đường dẫn BCTC mà C6 đã trích và điền cả hàng ở phần 3; (b) luật `same_doc` trước khi ráp hồ sơ | `packages/data-provider/src/ceo/aop/elements.ts` (`SECTION_ELEMENTS`: thêm E6, D4, D5); `packages/api/src/ceo/research/elements.ts` (`SECTION_SLICES`, việc của từng mã); `pipeline.ts` (chạy lần đọc thuyết minh sau khi C6 có nguồn; kiểm `same_doc` trước `assemble`); `prompts.ts` |
| 4 | Mọi yếu tố của lượt tìm, nhất là E8, C3, B1 | `sourced_or_asked` cho chữ. Hôm nay `numbersGrounded` chỉ chạy ở F4 và G7 trong lượt tổng hợp. Số viết trong `summary` của một dòng tìm (ví dụ "403 điểm phân phối" ở E8) không bị đối chiếu với `figures` có nguồn. Tệ hơn, số đó vào `digestItems` rồi được coi là "có trong hồ sơ" khi kiểm F4 | `packages/api/src/ceo/research/normalize.ts` (`normalizeSection`: số trong `summary` phải có trong `figures` của dòng); `prompts.ts` (`digestItems` chỉ đưa số đã qua kiểm) |
| 5 | C6, E1, E8, B1, B10, B13 | `source_period` và `page`. `verifyCited` chỉ thử mở các đường dẫn chưa thấy trong lượt tìm. Nó không đọc chữ của trang, nên không bắt được số trích sai trang (B10, B13 của Bình Minh), số không có trong nguồn (B1 của PNJ: "15,1 tấn"), hay số quý III/2026 trích vào BCTN phát hành 04/2026 (E1, E8). `source_period` chỉ cần so ngày nên làm trước; `page` cần tải PDF và lấy chữ của trang, không tốn tiền AI | `packages/api/src/ceo/research/normalize.ts` (`cleanSources`, `source_period`); `verify.ts` (lấy chữ trang và dò số; sửa số trang khi thấy ở trang khác) |
| 6 | C6, E1, D4, E6, E7 của công ty chưa niêm yết | `sourced_or_asked` bằng câu hỏi. `questions.ts` không có câu cho nợ vay đến hạn (D4), cam kết thuê hay mua tối thiểu (E6), điều kiện vay (E7). E1 chỉ hỏi hạn mức vay, không hỏi tiền dùng được. Với phần lớn khách là công ty chưa niêm yết, F4 sẽ chạy mà không có trần nợ hay cam kết cứng nào | `packages/api/src/ceo/research/questions.ts` (`TEMPLATES`; chú ý giới hạn 8 câu, xếp ưu tiên lại) |
| 7 | C3, E8, B17 | `consistent`. Không có bước kiểm chéo nào giữa các yếu tố. PNJ có 424 cửa hàng ở C3 và 403 điểm ở E8 cùng ngày 30/09/2026, không câu nào giải thích. Cần một bước gom số theo thước đo, kỳ, phạm vi trước lượt tổng hợp; lệch thì hoặc giữ cả hai kèm câu giải thích có nguồn, hoặc đánh dấu mâu thuẫn cho chủ | File mới `packages/api/src/ceo/research/consistent.ts`, gọi ở `pipeline.ts` trước lượt tổng hợp |
| 8 | C12, F9, F4, C5 | `scope` cho doanh thu gộp hay thuần. Kế hoạch PNJ 39.057,31 tỷ đồng là doanh thu gộp; C6 là doanh thu thuần. Hồ sơ không nói gì, nên tiến độ kế hoạch tính ra sai. Cần nhãn bắt buộc "thuần" hay "gộp" ở mọi số doanh thu; phép so ở F4, F9 chỉ so cùng loại. C5 cũng phải đọc cơ cấu kênh trong BCTN khi thuyết minh chỉ có một bộ phận | `prompts.ts` và `elements.ts` (việc của C5, C6, C12); `synth.ts` (`latestYear`, các phép so); `aop.DossierFigure` nếu thêm trường phạm vi |
| 9 | C1 đến C7, C12, E1, E2 của công ty chưa niêm yết | Nguồn riêng cho công ty chưa niêm yết. `companyPrompt` chỉ kể BCTN, BCTC, nghị quyết, sàn. Nó không nhắc ĐKDN, TP HNX, ĐTM hay giấy phép môi trường, hay bài phỏng vấn lãnh đạo, nên Kềm Nghĩa và Pizza 4P's sẽ rơi về `missing` sớm. Cần nhánh prompt theo `listed` | `packages/api/src/ceo/research/prompts.ts` (`companyPrompt`, `regulationPrompt`); `pipeline.ts` (biết `listed` trước lượt tìm, từ seed hay một lượt dò nhẹ) |
| 10 | A1 đến A8 | `latest` cho chuỗi vĩ mô. `macroPrompt` chỉ đòi dữ liệu trong 6 tháng; `isStale` dùng mốc 24 tháng cho mọi yếu tố. PNJ: A3 dùng tín dụng tới 28/09/2026 trong khi số tới cuối tháng 11/2026 đã có. Cần mốc theo nhịp của chuỗi: tháng 45 ngày, quý 100 ngày, năm 15 tháng | `packages/api/src/ceo/research/normalize.ts` (`isStale` theo mã); `prompts.ts` (`macroPrompt`) |
| 11 | C3, C7, E2, G4 | `own_scale` ngoài F4. Hôm nay `macro_stake` và `total_stake` chỉ kiểm F4. Một số cả ngành hay cả nước đặt vào C3, C7 hay mức thiệt ở G4 không bị bắt (lỗi cũ "tập đoàn 19 người" là chiều ngược lại của cùng phép này) | `packages/api/src/ceo/research/normalize.ts` (kiểm nhãn và tầm số cho nhóm C, D, E, G4); dùng chung với `aop.headcountOf` |
| 12 | B10, mọi nguồn | `page`, phần đường dẫn hết hạn. Đường dẫn có mã truy cập tạm (FISC, JWT hết hạn từ 03/2026, trả 404) vẫn được nhận, vì đường dẫn đã thấy trong lượt tìm thì không bị thử mở | `packages/api/src/ceo/research/verify.ts` (loại tham số mã tạm; thử mở cả đường dẫn đã quan sát của các mã có số) |
| 13 | D2, D3, D7, D9, D10, E9, F3, F6, F8, G6 | `owner_call` mới được giữ bằng cách không tìm các mã này, chưa phải bằng luật. Khi một lượt sau này có thêm mã nhóm D vào lượt tìm, không gì ngăn mô hình ghi `sourced` cho một ngưỡng. Cần một danh sách mã lựa chọn của chủ và một luật trong `normalizeSection` | `packages/api/src/ceo/research/normalize.ts` (giống `suggestOnly`, nhưng là luật cứng); `packages/data-provider/src/ceo/aop/elements.ts` nếu danh sách dùng chung với giao diện |
| 14 | B4, E5 | Nguồn mùa vụ. B4 chỉ đọc báo cáo quý của công ty cùng ngành, không đọc doanh thu theo quý của chính công ty niêm yết, dù C6 đã mở các BCTC quý đó. Bình Minh để B4 `missing` trong khi ba quý 2026 có sẵn | `packages/api/src/ceo/research/elements.ts` (việc của B4, E5); có thể đưa B4 phần công ty vào hàng BCTC ở phần 3 |

### Ghi chú cho người làm tiếp
- Mỗi hàng trên thành một bản sửa riêng, có kiểm thử cho đúng hành vi bị thiếu, rồi chấm lại trên phần bị ảnh hưởng của bộ 6 công ty (BRD, mục "Chi phí và nhịp chạy").
- Hàng 1, 2, 3 chạm cùng nhóm tài liệu BCTC. Nên làm hàng 3 trước, vì lần đọc thuyết minh chung là chỗ để đặt hàng 1 và hàng 2.
- `page` và `source_period` chạy được trên hồ sơ đã lưu mà không gọi AI. Công cụ chấm của Anti có thể dùng lại cùng các hàm đó.
- Mã phép kiểm ở phần 1 nên thành mã ổn định trong nhật ký, giống `REJECT_RULES`, để biết mỗi lần chạy trượt phép nào bao nhiêu lần.
