# Audit độc lập v10: đa loại hình doanh nghiệp, phân mảnh và độ trung thực số liệu

Ngày: 09/12/2026
Đối tượng: `docs/ux-chat-artifact/designs/ceo-os-board-v10.html` (3.854 dòng), 10 ảnh `png/v10_01..v10_10`, so với `ceo-os-board-v9.html`, audit v8, spec AOP 09/12 và chuỗi spec `docs/superpowers/specs/2026-12-*.md`.
Vai: kiến trúc sư sản phẩm kiêm chuyên gia tài chính vận hành, đã nhìn qua 5 loại hình doanh nghiệp.
Bản thiết kế thay thế: `docs/superpowers/specs/2026-12-09-ceo-os-unified-master-spec-v1.md`.

## 0. Kết luận

v10 chưa dùng làm nền để code được. Có ba lý do.

1. **Hai bộ máy tính không nói chuyện với nhau.** Màn 01 đến 07 chạy bằng `recomputeV9()` cộng các con số gõ cứng. Màn 08 (7 Sheet AOP) chạy bằng `scaledSkuRows()`, `computePvm()` cộng các bảng gõ cứng. Kéo thanh trượt ở Màn 07 không làm Sheet nào nhúc nhích. Đổi kịch bản hay tích Rủi ro Cơ hội ở Màn 08 không làm Màn 01 đến 07 nhúc nhích. Chạy lại `recomputeV9()` với giá trị mặc định cho ra +13,8 tỷ/năm và 2,7 tháng tiền mặt. Màn 01 ghi +14,8 và 9,4 tỷ/năm, 2,1 tháng. Cùng một công ty, cùng một khoảnh khắc, ba đáp án.
2. **Chỉ phần PVM (Sheet 1 và 2) là toán thật.** Tôi chạy lại bằng Node, tổng bốn thành phần khớp doanh thu cả ba kịch bản. Các sheet còn lại là bảng điền sẵn. Phần lớn kịch bản Thận trọng, Bứt phá chỉ là hệ số nhân chọn sao cho ra đúng 212 và 268.
3. **Cả cấu trúc là của một nhà máy bao bì.** Công suất là máy in và giờ đổi khuôn, giá vốn là giấy cuộn 70%, rò rỉ là đại lý nợ và đơn lẻ. Đưa tiệm bán lẻ, trung tâm Anh ngữ, agency hay SaaS vào là vỡ ngay ở khái niệm, không chỉ ở nhãn chữ (mục 2).

Điều làm được: PVM bốn thành phần, tách tiền thu một lần khỏi tiền hằng năm, sổ R&O có tích bật tắt, bảng nội dung chuẩn nghiệp vụ Phú An. Những phần này giữ lại và chuyển vào một đồ thị tính toán duy nhất.

## 1. Cách làm và giới hạn

- Đọc toàn bộ phần JS của v10 (`recomputeV9`, `SCEN_META`, `MASTER_SKUS`, `DRILL_DATA`, `RISKS_DATA`, `OPPS_DATA`, `renderSheet1..7`, `computePvm`, `renderWbCharts`, `exportActiveSheet`).
- Trích bốn mảng dữ liệu bằng Node và chạy lại công thức cho ba kịch bản và hai bộ giá trị thanh trượt (mặc định, stress). Mọi con số "tính lại" dưới đây là kết quả chạy đó.
- Xem ảnh `v10_09` (Màn 01) và `v10_10` (Sheet 2, Bứt phá, giao diện tối).
- Khảo sát 16 spec tháng 12, 4 tài liệu UX, PRD, tech-spec backend, và cấu trúc code `ceo-os-v1-build` (mục 6).
- Giới hạn trung thực: đây không phải audit mù hoàn toàn. Tôi đã đọc spec AOP và audit v8 trước khi đọc mã v10. Để bù, mọi kết luận về v10 đều dựa vào số tôi tự tính lại, không dựa vào lời mô tả trong spec. Không có người dùng thật nào bấm thử. Không chạy trình duyệt, chỉ đọc mã và ảnh có sẵn.

## 2. Trục 1: thử tải đa loại hình doanh nghiệp

### 2.1 Những chỗ v10 gắn cứng vào bao bì Phú An

| # | Vị trí trong v10 | Gắn cứng gì | Hệ quả với doanh nghiệp khác |
|---|---|---|---|
| H1 | `MASTER_SKUS` (dòng 3063) | 10 dòng "thùng", đơn vị triệu thùng, `list27`, `disc` (chiết khấu đại lý), `c26/c27` (giá vốn mỗi thùng) | Dịch vụ không có "thùng". SaaS không có giá vốn trên mỗi đơn vị theo kiểu này. Dự án tính theo mốc, không theo đơn vị. |
| H2 | `recomputeV9` dòng 2526 | `(54 - dso)/365 * 186.4 + 0.92`: kỳ thu tiền 54 ngày, doanh thu 186,4, hằng số 0,92 | Công ty thu tiền trước (giáo dục, SaaS thuê bao năm) có kỳ thu âm. Công thức cho kết quả vô nghĩa. |
| H3 | `recomputeV9` dòng 2532 | `unhedgedPaperHit = (paper-4)% * 129.8 * 0.28`: tăng giá giấy, giá vốn giấy 129,8, hệ số 0,28 | Bán lẻ cần "tỷ lệ giảm giá nhập, phí sàn". Dịch vụ cần "lương giảng viên". Không có thanh trượt nào dùng lại được. |
| H4 | `recomputeV9` dòng 2533 đến 2536 | `cold * 3.67`, biên 28,5%, trừ 0,45 chi phí cố định, `otherNewRev = 26.0` | "Khách kho lạnh" là một biến của một ngành. 26,0 là tổng hai ngách khác gõ cứng. |
| H5 | `recomputeV9` dòng 2549 đến 2551 | Nợ quá hạn `15.8 - (54-dso)*0.48`, giờ đổi khuôn `retain>=40 ? 11.2 : 13.4`, tập trung khách `38.0/totalRev` | Bộ 5 ngưỡng an toàn là của Phú An (nợ quá hạn, đổi khuôn, 1 khách). Tiệm bán lẻ cần tồn kho chết và tỷ lệ hoàn. Trung tâm cần tỷ lệ lấp đầy lớp. |
| H6 | Màn 01 đến 07 (HTML) | Đại lý nợ, ca gom chiều thứ Năm, 22,4% giờ dừng máy, kho lạnh, 118 khách nhỏ, `DRILL_DATA` | Là nội dung demo, hợp lý với Phú An. Vấn đề là không tách "nội dung mẫu" khỏi "cấu trúc màn hình". |
| H7 | Sheet 3 (`renderSheet3`) | "Tải công suất máy thực chạy 2 xưởng": 76%, 89% (Mua Q3), trần 90%; chuỗi 168,2 → 364,0 | Công suất là một con số điền tay, đúng cho máy in, sai cho ghế lớp học, giờ giảng viên, giờ billable, hạ tầng SaaS. |
| H8 | Sheet 4 (`renderSheet4`) | 5 phòng ban cố định: Kinh doanh, Kỹ thuật mẫu, Sản xuất 2 xưởng, Mua giấy & Kho cuộn, Tài chính & NS | Trung tâm Anh ngữ không có "Mua giấy & Kho cuộn". Agency không có "Sản xuất 2 xưởng". |
| H9 | Sheet 5 (`renderSheet5`) | 6 hạng mục ngân sách, 5 bộ phận lương, "mẫu thử 48h", "ProPak" | Cấu trúc ngân sách theo hoạt động nên giữ. Danh sách hoạt động phải là cấu hình theo ngành. |
| H10 | Sheet 6 (`renderSheet6`, dòng 3510) | Hai dòng giá vốn: "giá vốn giấy cuộn (65 đến 70% DT)" và "mực, keo phủ ẩm, lương xưởng" | Bán lẻ: giá vốn hàng bán, phí sàn, vận chuyển. Dịch vụ: lương giảng viên, thuê cơ sở. SaaS: hạ tầng, AI, hỗ trợ. P&L cần khung chung với dòng thay được. |
| H11 | `RISKS_DATA`, `OPPS_DATA` | Giấy Kraft, QA khách Dược, Tân Phú, đại lý trễ, cảng Cát Lái | Là dữ liệu. Chỉ cần tách khỏi mã. |
| H12 | Cả file | Không có khái niệm "loại hình doanh nghiệp" trong dữ liệu. Tên công ty nằm trong HTML (33 chỗ có chữ "Phú An" hoặc "bao bì") | Không có chỗ để chọn ngành khi tạo doanh nghiệp. |

### 2.2 Năm loại hình đặt vào v10, chỗ nào vỡ

Ký hiệu: **Vỡ** là sai về khái niệm hoặc toán, **Đổi** là dùng được nếu đổi nhãn hoặc tham số, **Giữ** là dùng nguyên.

| Thành phần v10 | 1. Sản xuất B2B (Phú An) | 2. Thương mại, bán lẻ, phân phối, e-com | 3. Dịch vụ, giáo dục, phòng khám, chuỗi cơ sở | 4. Dự án, agency, xây lắp | 5. SaaS, thuê bao |
|---|---|---|---|---|---|
| Đơn vị sản lượng ("triệu thùng") | Giữ | **Vỡ**: nghìn đơn, giỏ hàng trung bình, SKU khác nhau hoàn toàn | **Vỡ**: không có "sản phẩm", có lượt học viên, gói khóa, lượt khám | **Vỡ**: không có sản lượng lặp, có số dự án và giá trị hợp đồng | **Vỡ**: sản lượng là số thuê bao và MRR |
| PVM theo SKU (Sheet 2) | Giữ | Đổi: giữ được PVM theo nhóm hàng, thêm kênh | Đổi: PVM theo gói, thêm "học viên mới, học tiếp, hủy" | **Vỡ**: không có P và V đồng nhất, cần phân rã theo phạm vi dự án | **Vỡ**: PVM sai bản chất, cần cầu nối MRR: mới, mở rộng, giảm, rời |
| Công suất, Sheet 3 và H7 | Giữ (máy in) | Đổi: sức chứa kho, giờ mở cửa, số điểm bán | **Vỡ**: tỷ lệ lấp đầy lớp/ghế, giờ giảng viên là nút thắt thật | **Vỡ**: công suất là giờ billable của nhân sự, tỷ lệ sử dụng | Đổi: hạ tầng, số ca hỗ trợ trên người |
| Giá vốn (Sheet 6, hai dòng) | Giữ | **Vỡ**: giá vốn hàng bán, phí sàn, chiết khấu kênh, hoàn đơn: không dòng nào có | **Vỡ**: giá vốn là lương giảng viên, thuê mặt bằng, theo ca | **Vỡ**: giá vốn là chi phí nhân sự dự án và thầu phụ | **Vỡ**: giá vốn là hạ tầng, API AI, hỗ trợ khách |
| Bẫy vốn lưu động (H2) | Giữ: phải thu đại lý | **Vỡ**: bẫy thật là tồn kho (DIO), không phải phải thu | **Vỡ ngược chiều**: học phí thu trước, tiền vào trước doanh thu ghi nhận. Công thức kỳ thu cho số âm vô nghĩa | **Vỡ**: nghiệm thu theo mốc, tiền kẹt ở công trình dở dang | Đổi: thu trước theo năm, bẫy là doanh thu hoãn ghi nhận |
| Rò rỉ (Màn 02) "khách lẻ, đổi khuôn" | Giữ | **Vỡ**: rò ở tồn kho chết, phí sàn, hoàn đơn, SKU đuôi dài | **Vỡ**: rò ở lớp ít người, học viên bỏ giữa chừng, giờ giảng viên trống | **Vỡ**: rò ở trượt phạm vi, giờ không tính phí | **Vỡ**: rò ở khách rời, gói rẻ ngốn hỗ trợ, chi phí hạ tầng |
| Tăng trưởng (Màn 03, 04, 05) | Giữ (ICP, gói, phễu, khách cũ) | Đổi: ICP là tệp người mua, không phải 16 nhà máy. Phễu là quảng cáo → đơn | Đổi: phễu là lead → học thử → ghi danh. Giữ chân là tỷ lệ học tiếp | Đổi: phễu là đề xuất → thắng thầu | Đổi: phễu là dùng thử → trả tiền. Giữ chân là NRR |
| 5 ngưỡng an toàn (`recomputeV9`) | Giữ | **Vỡ**: không có "nợ quá hạn", "đổi khuôn" | **Vỡ**: không có "đổi khuôn" | **Vỡ**: không có "đổi khuôn" | **Vỡ**: churn, CAC payback mới là ngưỡng |
| Sheet 4, 5 phòng ban | Giữ | Đổi: mua hàng, kho, vận hành cửa hàng, marketing, tài chính | Đổi: tuyển sinh, học thuật, vận hành cơ sở, marketing, tài chính | Đổi: bán, thực hiện dự án, thiết kế, PMO, tài chính | Đổi: sản phẩm, kỹ thuật, bán, thành công khách hàng, tài chính |
| Mùa vụ (qShare, 12 tháng) | Giữ (Tết, xuất khẩu) | Giữ (Tết, 11/11, 12/12) | Giữ (đầu năm học, hè) | Đổi: theo lịch nghiệm thu | Đổi: gần phẳng, theo chu kỳ gia hạn |

Điểm gãy nặng nhất:

- **Giáo dục (loại 3).** Trung tâm Anh ngữ trong video AOP của chị Thùy Anh thu học phí trước. Tiền vào két trước khi ghi nhận doanh thu. P&L báo lãi nhỏ nhưng két dày, tiêu lẹm phần thu trước thì tháng sau gãy. v10 chỉ có chiều ngược lại (phải thu đại lý). Cần một nút "doanh thu hoãn ghi nhận" trong lõi, không phải trong adapter.
- **Dịch vụ B2B (loại 4).** Không có "đơn giá × sản lượng". Doanh thu theo mốc nghiệm thu, nên PVM bốn thành phần của spec AOP không áp dụng được. Cầu nối thay thế là: giá trị hợp đồng mới + thay đổi phạm vi + trượt tiến độ + giờ billable.
- **SaaS (loại 5).** Lõi tăng trưởng là MRR, churn, NRR, CAC payback. "Giá × sản lượng × cơ cấu × ngách mới" thành cầu nối MRR: mới + mở rộng - giảm gói - rời.
- **Bán lẻ (loại 2).** Quản trị tồn kho (DIO) và phí kênh là bẫy tiền. Công thức `dso` của v10 không dùng được.

Kết luận trục 1: ba phần của v10 là chung cho mọi ngành (tách tiền một lần khỏi tiền hằng năm, PVM làm khung phân rã tăng trưởng, cặp Rủi ro và Cơ hội). Ba phần là ngành (đơn vị sản lượng, nút thắt công suất, giá vốn). Hai phần phải đưa vào lõi vì ngành nào cũng có: nút thắt công suất (dưới dạng một ràng buộc tổng quát) và doanh thu hoãn ghi nhận. Master spec xử lý theo đó.

## 3. Trục 2: phân mảnh

### 3.1 Phân mảnh bên trong v10

**Hai bộ máy, hai nguồn sự thật.**

| Hành động của CEO | Kết quả mong đợi | Kết quả thật |
|---|---|---|
| Kéo `a-dso` ở Màn 07 từ 37 về 46 ngày | Sheet 6 dòng 14 (dòng tiền), Màn 01 KPI "+9,6 tỷ", biểu đồ mùa vụ đổi theo | Chỉ `out-onetime`, `out-annual`, `out-mincash`, `s7-verdict-bar` đổi. Sheet 6 vẫn `+9,4`. Màn 01 vẫn `+9,6`. |
| Kéo `a-cold` về 3 khách | `M08` (Sheet 1, 1,60 triệu thùng) giảm, PVM Sheet 2 đổi cột Ngách mới, Sheet 3 dòng "Ba ngách mới" đổi | `M08` giữ 1,60. `a-cold` chỉ nhân với hằng số 3,67 trong `recomputeV9`. Hai chỗ lưu cùng một sự thật (số khách kho lạnh). |
| Bấm `Bứt phá (268t)` ở Màn 08 | Màn 01 mục tiêu, Màn 06 ngưỡng, Màn 07 kết quả đổi | `setWbScenario` chỉ gọi `renderAllWorkbook`. Sheet 1 và 2 đổi. Sheet 3, 4, 5, 6, 7 không đổi. Màn 01 đến 07 không đổi. |
| Tắt rủi ro `r1` (giấy tăng 12%) ở Sheet 7 | Dòng giá vốn giấy Sheet 6, runway, Màn 06 đổi | Chỉ `renderSheet7` chạy. `adjOp = 22.5 + net` dùng hằng 22,5 gõ cứng. P&L không đổi. |
| Bấm "Chốt quyết định" (`commitDecision`) | Lưu quyết định, giả định, người giao | Ghi một câu vào `innerHTML`. Không có lưu. Tải lại là mất. |
| Bấm "Lưu số của tôi làm mặc định" (`saveCeoMemory`) | Lần mở sau dùng số của CEO | Thêm một dòng vào DOM. Không có `localStorage`, không có `fetch`. Tải lại là mất. |

**Một sự kiện, nhiều con số khác nhau.**

| Chỉ tiêu | Nơi 1 | Nơi 2 | Nơi 3 | Nơi 4 |
|---|---|---|---|---|
| Lãi tiền mặt thêm mỗi năm | Màn 01 tiêu đề, huy hiệu: **+14,8** | Màn 01 thẻ KPI: **+9,4/năm** | Sheet 6 dòng 14: mức **+9,4**, chênh **+14,8** | `recomputeV9` mặc định (chạy lại): **+13,8** (dòng tiền ròng +8,4) |
| Tiền mặt đủ chi, giá trị thấp nhất | Màn 01 thẻ: **2,1** (hiện tại) | Màn 01 biểu đồ, Sheet 6B T4: **2,2** | HTML tĩnh Màn 07 `out-mincash`: **2,2** | `recomputeV9` mặc định: **2,66** (hiện "2,7 tháng") |
| Doanh thu quý | Sheet 1 (từ `qShare`): 48,5 / 60,4 / 65,3 / 67,8 | Sheet 6A: 52,2 / 59,5 / 64,1 / 66,2 | Sheet 6B Q1 + Q2 (tháng): 50,2 / 62,1 | không có |
| Sản lượng Bứt phá, Thận trọng | Sheet 1 tính: 25,44 / 20,78 triệu | Sheet 3 và 6A gõ cứng: 25,65 / 20,75 | | |
| Lãi gộp Bứt phá, Thận trọng | Sheet 1 tính: 60,5 (22,6%) / 46,9 (22,1%) | Sheet 6 gõ cứng: 61,6 (23,0%) / 45,4 (21,4%) | | |
| Rủi ro và Cơ hội | Spec AOP: 5 rủi ro, -6,2; 5 đòn bẩy, +8,9; ròng +2,7 | Mã v10: 6 rủi ro, -6,8; 6 đòn bẩy, +9,8; ròng +3,0 | `WB_TAB_META.t7.fx`: +3,0 | |
| Ngân sách hoạt động | Sheet 5: tổng 14,38 (đã gồm CAPEX 2,4; không gồm: 11,98) | Sheet 6 dòng 8 "Chi phí Bán hàng & Mở thị trường": 11,8 | | |

**Trùng lặp nội dung giữa Màn 01 đến 07 và 7 Sheet.**

| Cặp | Trùng gì | Cách xử lý ở master spec |
|---|---|---|
| Màn 01 và Sheet 6 | Cầu nối lãi hằng năm, dòng tiền một lần, 12 tháng tiền mặt | Màn 01 là *góc nhìn quyết định* của cùng dữ liệu Sheet 6 |
| Màn 05 (lộ trình doanh thu) và Sheet 1 đến 3 | Chuỗi doanh thu, nhóm khách | Chỉ có Sheet; màn quyết định trích |
| Màn 06 (giấy, đối thủ) và Sheet 7 | Rủi ro giá giấy, ngưỡng an toàn | Chỉ một danh sách rủi ro, bật tắt thấy kết quả khắp nơi |
| Màn 03, 04 và Sheet 1 | Ngách mới 48 tỷ, giỏ hàng | Ngách mới là một thực thể, không phải hai bản |
| Thanh trên: "Sổ Kế hoạch Năm", "Đổi giả định" | Trùng với mục 08 và 07 trong thanh bên | Một đường vào |
| Thanh bên: "7 câu hỏi" và "7 Sheet" | Hai con số 7 trong hai danh sách khác nhau | Hợp nhất điều hướng |

**Không có đầu vào dữ liệu.** `grep` trong v10 không có `<input type="file">`, `fetch(`, `localStorage`, không có khung chat. Chỉ có `tk-body` (ô gõ giao việc). CEO của một công ty mới không có đường nào đưa số liệu vào. Dòng "Chốt sổ 30/11/2026 · MISA & nhật ký máy" là chữ trang trí. Ô trong bảng không sửa được. Xuất file `exportActiveSheet()` xuất TSV từ `innerText`, không phải từ dữ liệu.

### 3.2 Phân mảnh giữa các spec

Kiểm kê 16 file trong `docs/superpowers/specs/` cộng 6 file nền.

| File | Nội dung chính | Quyết định |
|---|---|---|
| `2026-12-09-cask-aop-webinar-distillation-and-sheets.md` | 4 tầng quản trị, 7 bước AOP, công thức PVM, ánh xạ 7 Sheet | **Giữ phần lõi**; hợp nhất vào master spec mục 3, 4 và 7. Bảng ánh xạ sheet cho mã v10 phải sửa số R&O (5/6 rủi ro) |
| `2026-12-08-ceo-os-frappe-v16-erm-flows-viz-design.md` | Tokens, luồng, viz 2 tầng, 7 skill | **Giữ** phần token và viz; bỏ khái niệm ERM tư vấn |
| `2026-12-08-ceo-os-all-screens-script-openui-design.md` + `script-openui-generative-workspace-distillation.md` | Khung 3 ô, generative UI | **Hợp nhất** thành mục điều hướng master spec |
| `2026-12-08-sketched-ai-vip-pro-ui-distillation.md` + `2026-12-06-...sbsc-apqc-sketchd-vip-design.md` | Onboarding nhanh, độ thẩm mỹ | **Giữ** ý "giá trị trước 5 phút"; khai tử khung SBSC 5 tầng và APQC |
| `2026-12-08-ceo-os-intent1-composer-design.md` | Thanh gõ bắt ý | **Giữ** cho khung chat và nhập số |
| `2026-12-08-ceo-os-casecomp-strategy-dossier-outline.md` | Cấu trúc hồ sơ chiến lược | **Giữ** làm mẫu xuất PDF; không nằm trong lõi |
| `2026-12-05-ceo-os-cascade-liveplan-refine-design.md` | Cascade, LivePlan | **Khai tử**, ý đã nằm trong AOP |
| `2026-12-08-ceo-os-enterprise-architecture-deep-theory-design.md` (6 chỗ ADR/RTO/ABB/SBB) | EA A đến Z | **Khai tử**: đã bị bác ở audit v8 |
| `2026-12-08-ceo-os-ea-archify-integration-spec.md` (3 chỗ) + `2026-12-08-ea-bootcamp-4day-process-distillation.md` (6 chỗ) | EA 7 giai đoạn, đồ thị Archify | **Khai tử** phần EA. Chỉ giữ bộ biên dịch đồ thị nếu cần vẽ |
| `2026-12-08-ceo-os-claude-handoff.md` (1 chỗ) | Handoff cũ | **Khai tử**, thay bằng master spec |
| `2026-12-07-ceo-os-v2-independent-audit.md`, `...customer-mystery-shop-report.md`, `2026-12-08-ceo-os-5steps-report.md` | Báo cáo kiểm thử | **Lưu trữ**, không phải spec; không đọc để code |
| `ux-chat-artifact/audits/2026-12-09-independent-ceo-audit-v8.md` | Audit v8 | **Giữ** làm danh sách luật văn phong (mục 1 và 5 của audit đó) |
| `ux-chat-artifact/01-proposal.md`, `02-ia-and-content-contract.md`, `04-layout-and-component-spec.md` | 2 màn hình chat + thư viện, dữ liệu kế hoạch năm | **Lỗi thời một phần**: mô tả 2 màn, thực tế v10 có 8. Giữ hợp đồng tải file (02, mục 3) và token. Còn lại bị master spec thay |
| `_product/prd.md` | PRD mục tiêu và 3 mẫu ngành | **Giữ**, cập nhật 3 mẫu ngành thành 5 archetype |
| `backend/tech-spec.md` | Backend chiến lược (B1 đến B6) | **Giữ**, thêm mô-đun mô hình tài chính (master spec mục 8) |

Hậu quả hiện tại: dev đọc spec EA sẽ dựng ADR, RTO, 7 giai đoạn. Đọc spec AOP sẽ dựng 7 Sheet. Đọc UX 02 sẽ dựng 2 màn. Không ai biết cái nào thắng.

## 4. Trục 3: độ trung thực số liệu và tương tác

### 4.1 Sheet 2 khi bấm Bứt phá

Tôi chạy lại `computePvm()` cho ba kịch bản. Tổng bốn thành phần luôn khớp tổng doanh thu, nên toán PVM không sai.

| Kịch bản | Do SL (`dVol`) | Do Giá (`dPrice`) | Do Cơ cấu (`dMix`) | Ngách mới (`dNpd`) | Tổng | Doanh thu 2027 |
|---|---|---|---|---|---|---|
| Thận trọng | -12,40 | +4,53 | +4,74 | +28,77 | +25,65 | 212,05 |
| Chuẩn | -2,24 | +4,80 | +5,04 | +48,00 | +55,60 | 242,00 |
| Bứt phá | **+6,06** | +5,01 | +5,24 | +65,33 | +81,64 | 268,04 |

Những chỗ không đi theo:

- `WB_TAB_META.t2.fx` (dòng 3038) là chuỗi cứng: "+55,6 = SL cũ (-2,2t) + Giá (+4,8t) + Cơ cấu (+5,0t) + Ba ngách (+48,0t)". Ở Bứt phá, `renderAllWorkbook` chỉ ghi `fx` của tab, không tính lại. Dòng công thức vẫn đọc -2,2 trong khi biểu đồ ở `v10_10` hiện +6,1 và tổng +81,6.
- Khối giải thích bên phải trong Sheet 2 (HTML dòng 2166): "Vì sao Sản lượng giỏ cũ âm (-2,2 tỷ) lại là tin tốt?" là đoạn văn tĩnh. Ở Bứt phá dòng này mâu thuẫn trực tiếp với cột "Do SL cũ" +6,1 và cột tổng +6,1.
- Huy hiệu "Cơ cấu hàng dương +5,2 tỷ" thì đổi (do `renderSheet2` ghi). Chân trang Sheet 2 (`foot`) ghi "+5,0 tỷ" cứng.
- Hệ số kịch bản (`revMultEx` 1,045 và `revMultNpd` 1,36; Thận trọng 0,945 và 0,60) là **hệ số chọn ngược để ra đúng 268 và 212**. Kết quả 268,04 và 212,05 vẫn lệch số hiển thị ở nút (268,0 và 212,0). Kịch bản không phải hậu quả của giả định thật (số khách, tỷ lệ chuyển đổi, công suất). Đây đúng loại "hệ số bịa" mà audit v8 đã chỉ ra ở `recomputeCeoModel()`.

### 4.2 Nút kịch bản hiện trên mọi tab nhưng chỉ có hiệu lực ở hai tab

| Sheet | Phản ứng với `wbScen` | Ghi chú |
|---|---|---|
| 1 Danh mục | Có (nhân hệ số vào `v27`) | |
| 2 PVM | Có, trừ chuỗi `fx`, `foot`, khối giải thích | Mâu thuẫn chữ và số |
| 3 Lộ trình, 3 kịch bản | Không | Bảng kịch bản gõ cứng, biểu đồ 5 năm hai chuỗi gõ cứng |
| 4 Lịch 5 phòng | Không | Sản lượng tháng `m27` gõ cứng, 23,3. Thận trọng nói "khóa 3 suất tuyển" nhưng Sheet 5 không đổi |
| 5 Ngân sách, nhân sự | Không | Tỷ lệ `% DT` chia cho 242 gõ cứng (dòng 3464, 3470) |
| 6 Lãi lỗ | Không (in cả ba cột, không làm nổi bật cột đang chọn) | Ba cột là ba bộ số điền tay |
| 7 R&O | Không | `adjOp = 22.5 + net` với 22,5 gõ cứng |

Huy hiệu trên đầu (`wb-top-badge`) đọc từ `SCEN_META` (lãi ròng 19,8 cho Bứt phá), trong khi Sheet 1 tính ra lãi gộp 60,5 và Sheet 6 điền lãi ròng 19,8. Hai nguồn đồng ý ở một số, không phải vì có phép tính nối chúng.

### 4.3 Các điểm lệch toán khác trong Sheet 6

- Thuế và lãi vay: Chuẩn -5,9 (trên lợi nhuận hoạt động 22,5), Bứt phá -5,4 (trên 25,2), Thận trọng -5,3 (trên 19,3). Lợi nhuận cao hơn mà thuế và lãi thấp hơn. Là con số chọn để ra đúng lãi ròng 19,8 và 14,0.
- Dòng tiền năm (dòng 14): lãi ròng 16,6 → +9,4; 19,8 → +12,2; 14,0 → +6,5. Khoảng cách 7,2, 7,6, 7,5 không giải thích được bằng khấu hao, vốn lưu động hay CAPEX. Công thức nêu ở `WB_TAB_META.t6.fx` ("Lãi ròng + Khấu hao - Vốn lưu động tăng thêm - Đầu tư máy") không có dòng nào thực hiện nó.
- Sheet 5 trộn CAPEX 2,4 (cụm phủ chống ẩm) vào dòng "TỔNG CHI HOẠT ĐỘNG MỞ THỊ TRƯỜNG & ĐẦU TƯ MÁY". Đây đúng lỗi "cộng lẫn tiền một lần với tiền hằng năm" mà audit v8 chỉ ra ở waterfall.
- Sheet 6B hiện "T1 đến T4 (Thực)" của năm 2027, trong khi ngày trên thanh trên là 30/11/2026 và hồ sơ AOP ký 26/12/2026. Số thực của tương lai chỉ hợp lý nếu màn ghi rõ là dữ liệu mô phỏng. Nó chưa ghi.

### 4.4 `recomputeV9`: những hằng số làm nên "toán thật"

`recomputeV9` được dán nhãn "Honest 5-Threshold Audit (Checks ALL 5 thresholds, never lies!)". Phần kiểm 5 ngưỡng thật sự kiểm cả 5, đó là cải thiện so với v8. Nhưng các đầu vào là:

| Hằng số | Dòng | Ý nghĩa thật |
|---|---|---|
| `0.92` | 2526 | Số cộng thêm để `(54-37)/365*186.4 = 8,68` thành đúng 9,6 |
| `186.4` | 2526 | Doanh thu 2026, trong khi kỳ thu tiền áp lên doanh thu 2027 |
| `3.8, 2.6` (`priceFixGain`, `gangRunGain`) | 2529, 2530 | Lợi ích gõ cứng, không phụ thuộc thanh trượt nào |
| `2.2 + retain*1.54` | 2531 | Lãi từ sửa đơn nhỏ, hệ số đường thẳng |
| `0.28` | 2532 | Tỷ lệ giá giấy không chuyển được sang khách |
| `3.67`, `0.285`, `0.45`, `26.0` | 2533 đến 2535 | Doanh thu mỗi khách kho lạnh, biên, chi phí cố định, doanh thu ngách khác |
| `1.95` | 2536 | Lãi vay mua máy |
| `0.9` | 2538 | Khoản trừ không giải thích |
| `2.1 + (oneTime-5)*0.14 - unhedged*0.12` | 2543 | Tiền mặt thấp nhất tính tuyến tính, không có mô hình 12 tháng |
| `-0.75`, `-1.65` | 2544, 2545 | Trừ cứng theo lựa chọn thời điểm chi |
| `15.8 - (54-dso)*0.48`, `retain>=40 ? 11.2 : 13.4`, `38.0/totalRev` | 2549 đến 2551 | Nợ quá hạn, đổi khuôn, tập trung khách |

Bộ stress (`?stress=1`: thu nợ 46 ngày, giấy +15%, 3 khách, chi tháng 1) ra: tiền mặt thấp nhất 0,87 tháng, vi phạm ngưỡng sàn, dòng tiền ròng +2,0. Hợp lý về chiều hướng, nhưng mỗi con số là một công thức riêng, không lấy từ P&L 12 tháng. Cùng chỉ tiêu runway thấp nhất, Sheet 6B (dòng 10 và 11) lại là một chuỗi 12 giá trị gõ tay khác. Ba phương pháp cho một chỉ tiêu.

### 4.5 Công suất không phải ràng buộc

Spec AOP nói "Always based on max capacity of production line" (bước 4). Trong v10 công suất xuất hiện ở hai nơi: một dòng chữ "76% máy" trong Sheet 3 và chuỗi 76% → 89% → 82%. Không có ràng buộc nào chặn kịch bản Bứt phá khi sản lượng 25,44 triệu vượt trần. Không nút nào cho CEO biết sản lượng nào cần mua thêm máy, tháng nào.

### 4.6 Nhật ký thay đổi trạng thái không tồn tại

Không có mô hình "CEO ghi đè". Slider thấy, nhưng không có cột "Theo sổ sách" so với "Theo anh/chị" sau khi kéo (HTML có hai cột nhưng cột phải chỉ là slider). Không có quyết định, câu hỏi, việc giao nào được lưu. `exportTasksMd` đọc `innerText` của DOM.

## 5. Bảng phát hiện theo mức độ

P0 là bắt buộc giải quyết trong thiết kế thống nhất trước khi code.

| Mã | Mức | Phát hiện | Căn cứ | Cách xử lý trong master spec |
|---|---|---|---|---|
| F1 | P0 | Hai bộ máy tính tách rời, không có đồ thị phụ thuộc chung | `recomputeV9` và `scaledSkuRows`; bảng 3.1 | Mục 4: đồ thị nhân quả duy nhất, mọi màn chỉ đọc |
| F2 | P0 | Cùng một chỉ tiêu, nhiều giá trị (lãi tiền mặt, runway, doanh thu quý, rủi ro ròng) | Bảng "một sự kiện, nhiều con số" | Mục 4: mỗi chỉ tiêu có một nút duy nhất, mọi hiển thị đọc từ đó |
| F3 | P0 | Kịch bản là hệ số nhân bịa; Sheet 3 đến 7 không phản ứng | `SCEN_META`; mục 4.2 | Mục 3 và 4: kịch bản là một tập giả định; kịch bản chạy toàn đồ thị |
| F4 | P0 | Chữ giải thích tĩnh mâu thuẫn số động (Sheet 2 Bứt phá) | `WB_TAB_META.t2.fx`, HTML dòng 2166 | Mục 4.6: câu giải thích là mẫu sinh từ nút, không có số gõ cứng |
| F5 | P0 | Không có đầu vào dữ liệu thật, không lưu trạng thái | Không `file`, `fetch`, `localStorage` | Mục 5: khởi tạo và nạp dữ liệu; mục 8: lưu trong Mongo |
| F6 | P0 | Cấu trúc gắn cứng vào bao bì: đơn vị, công suất, giá vốn, 5 ngưỡng | Bảng H1 đến H12 | Mục 3: lõi bất biến + adapter ngành |
| F7 | P0 | Thiếu khái niệm lõi cho ngành thu trước, tồn kho, dự án | Bảng 2.2 | Mục 3.2: doanh thu hoãn ghi nhận, tồn kho, WIP là nút lõi tùy chọn |
| F8 | P0 | Công suất không là ràng buộc | Mục 4.5 | Mục 3.4 và 4: nút "trần năng lực" cho mọi archetype |
| F9 | P0 | Spec phân mảnh, spec cũ còn thuật ngữ đã bị bác | Bảng 3.2 | Mục 9: khai tử, một master spec |
| F10 | P1 | Tiền một lần trộn tiền hằng năm ở Sheet 5 (CAPEX 2,4 trong ngân sách hoạt động) | Mục 4.3 | Mục 3.2: `CashEvent.kind` = `one_off` hoặc `recurring` |
| F11 | P1 | Thuế, lãi vay, chênh dòng tiền là số chọn ngược | Mục 4.3 | Mục 4: tính từ P&L; thuế = hàm của lợi nhuận; dòng tiền = lãi ròng + khấu hao - biến động vốn lưu động - CAPEX |
| F12 | P1 | "Số thực T1 đến T4" của năm chưa bắt đầu | Mục 4.3 | Mục 7: đồng hồ mô phỏng (`asOf`) và nhãn "dữ liệu mẫu" |
| F13 | P1 | Hằng số trong `recomputeV9` (bảng 4.4) | Mục 4.4 | Mục 4: mọi hằng số thành giả định có tên, đơn vị, nguồn |
| F14 | P1 | Hai điều hướng trùng (7 câu hỏi + 7 Sheet, nút thanh trên lặp) | Mục 3.1 | Mục 2: một điều hướng 5 không gian |
| F15 | P1 | Số R&O khác giữa spec (5, 6,2, 8,9, 2,7) và mã (6, 6,8, 9,8, 3,0) | Bảng 3.1 | Mục 7: bộ dữ liệu mẫu là nguồn duy nhất |
| F16 | P1 | Sheet 2 của PVM không dùng được cho dịch vụ, dự án, SaaS | Bảng 2.2 | Mục 3.3: `GrowthBridge` có ba kiểu |
| F17 | P2 | `exportActiveSheet` xuất `innerText` | Mục 3.1 | Mục 6: xuất từ dữ liệu có kiểu |
| F18 | P2 | `gm27 = -16.4` gõ cứng cho dòng sản lượng 0 (M07) | `renderSheet1` dòng 3141 | Mục 4: dòng bị cắt không có biên |
| F19 | P2 | Màu và nhãn số lẻ ở một số cột, "Tr" và "Tỷ" trộn đơn vị | Sheet 1 | Mục 6: một hàm định dạng, một đơn vị tiền lõi (đồng nguyên) |
| F20 | P2 | Thuật ngữ còn lại ("DB", "KH 27", "SL cũ", "Cơ cấu") | Sheet 1, 2, 6B | Mục 6: từ điển ≤ 8 từ ngành |

## 6. Codebase thực tế (để master spec bám vào)

Worktree `C:\Users\Lenovo\orca\workspaces\LibreChat\ceo-os-v1-build` (fork LibreChat, workspaces `api`, `client`, `packages/*`):

- Schema Zod đã có tại `packages/data-provider/src/ceo.ts` (2.655 dòng). `CEO_INDUSTRIES` chỉ có 3 giá trị (`retail_fnb`, `manufacturing`, `services`), tiền lưu bằng đồng nguyên (`CEO_INDUSTRY_REVENUE_PER_PERSON` = 400.000.000 và tương tự).
- Máy tính toán thuần đã có tại `packages/api/src/ceo/math/index.ts` (1.132 dòng: `computeRunway`, `computeWhaleCurve`, `computeAckerman`, `computeWeitzman`, `computeRcf`, `computeForecastSpc`, v.v.), có test.
- Hồ sơ ngành: `packages/api/src/ceo/advisor/domain.ts` (8 `CeoDomainKey`: manufacturing, retail_fnb, logistics, b2b_services, education, healthcare, construction, wholesale), `advisor/numbers.ts` (đọc 8 con số công ty), `onboard.ts` (suy ngành từ chữ, đọc website).
- Mongoose: `packages/data-schemas/src/schema/ceo.ts`, kiểu `types/ceo.ts`, `models/ceo.ts`.
- Backend: `api/server/routes/ceo.js`. Cấu hình: `config/ceo-os/` (`seed-demo.js`, `quan-su-prompt.md`).
- Client: `client/src/components/Ceo/` (`chat`, `plan` gồm `Board`, `Week`, `Org`, `Evidence`, `FlowsView`, `PlanVsActual`, `viz`). Tuyến: `/chat` và `/plan/{plan,strategy,flows,week,org,library}` (`paths.ts` `parseRoute`).
- Triển khai: Cloudflare Worker (`ceo-os.lebuibaoson-work.workers.dev`) và server sslip.io.

Hai khoảng trống so với yêu cầu đa ngành: (1) `CEO_INDUSTRIES` ba giá trị không đủ năm archetype và không có cấu hình ngành; (2) chưa có mô-đun mô hình tài chính liên kết (đồ thị) và chưa có bộ mẫu ngành dữ liệu.

## 7. Điều cần chủ sản phẩm duyệt (tóm tắt)

Chi tiết ở cuối master spec (mục 11). Ba quyết định nặng nhất: dùng 5 archetype hay 8 domain đang có, tiền lõi lưu bằng đồng nguyên, và có chấp nhận bỏ khung điều hướng "7 câu hỏi + 7 Sheet" của v10 để chuyển sang 5 không gian không.
