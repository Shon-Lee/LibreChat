# Bảng Thuật Ngữ Tiếng Việt Đời Thường — Sổ Điều Hành (CEO OS v1)

> **Nguyên tắc bắt buộc trên mọi màn hình và mọi tin nhắn của Trợ lý:**
>
> 1. **Đọc hiểu ngay lần đầu:** Viết bằng tiếng Việt đời thường mà chủ xưởng, chủ cửa hàng, chủ doanh nghiệp nhỏ (10–250 người) dùng hằng ngày.
> 2. **Không từ lóng tự chế, không kịch tính hóa, không tiếng Anh:** Cấm tuyệt đối các từ như _két, giữ két, phán quyết, Bản Chốt Phán Quyết, nhánh 1..4, chốt chặn Nếu–Thì, phép thử 14 ngày, Tủ hồ sơ, Canvas, playbook, Grill-me, cổ chai, đơn cá voi, đồ thửa, công thần, động cơ tính toán, định luật sắt, toán tất định, MCP, token, KPI, Marketing, F&B, ON_.
> 3. **Mỗi khái niệm chỉ có 1 tên duy nhất** xuyên suốt Trò chuyện, Kế hoạch năm, Việc tuần này, Bộ máy, Bản đã lưu và Cài đặt.
> 4. **Mọi con số đều có đơn vị rõ ràng và giải thích ý nghĩa:** Viết rõ `giờ` (không viết tắt `g` dễ nhầm thành gam), `tháng` (không viết `0th`, `12th+`), `triệu` / `tỷ`, và nói rõ con số đó có nghĩa gì + cần làm gì tiếp theo.

---

## 1. Tên gọi chung & Điều hướng (1 khái niệm = 1 tên)

| Từ cũ / Chưa thống nhất                                                                  | Từ mới thống nhất                   | Ghi chú áp dụng                                                                                                                                 |
| ---------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `CEO OS`                                                                                 | `Sổ Điều Hành`                      | Đặt trong 1 hằng số duy nhất `CEO_PRODUCT_NAME` tại `client/src/components/Ceo/paths.ts` (đổi lại `CEO OS` chỉ bằng 1 dòng nếu chủ sở hữu muốn) |
| `Quân sư` / ký hiệu `QS`                                                                 | `Trợ lý` / ký hiệu `TL`             | Ngắn gọn, đời thường, không màu mè                                                                                                              |
| `Kế hoạch & Hồ sơ` / `Tủ hồ sơ`                                                          | `Kế hoạch & Bản lưu` / `Bản đã lưu` | Nói thẳng là nơi cất các bản kế hoạch, việc tuần và tệp số liệu đã lưu (không nhầm với hồ sơ giấy tờ pháp lý)                                   |
| `Canvas` / `Khung kế hoạch`                                                              | `Bảng kế hoạch bên phải`            | Cách gọi phần xem kế hoạch cạnh khung trò chuyện                                                                                                |
| `playbook` / `bài tư vấn`                                                                | `chủ đề cần hỏi`                    | Cách gọi các nhóm câu hỏi hỗ trợ chủ doanh nghiệp                                                                                               |
| `Tính toán nội bộ · Bảo mật trên máy` / `Bảo mật nội bộ` (nhãn cam trên thanh đầu trang) | _(Bỏ khỏi thanh đầu trang)_         | Giảm nhiễu thị giác; câu cam kết bảo mật đặt gọn dưới màn chào mừng và trong `Cài đặt`                                                          |
| `Marketing`                                                                              | `Tìm khách mới`                     | Tên mảng thứ 2 trong 5 mảng công việc (thay từ tiếng Anh)                                                                                       |
| `Nhân sự/bộ máy` / `Bộ máy`                                                              | `Nhân sự` / `Nhân sự & việc`        | Mảng thứ 5 là `Nhân sự`; tab xem khối lượng việc là `Nhân sự & việc`                                                                            |
| `Bán lẻ / F&B`                                                                           | `Bán lẻ, ăn uống`                   | Bỏ viết tắt tiếng Anh `F&B`                                                                                                                     |
| `ON` / `A+` / `Đang bật` / `Chữ to`                                                      | `Cỡ chữ lớn` (`Bật` / `Tắt`)        | Nút cỡ chữ rõ trạng thái `Bật` / `Tắt`                                                                                                          |
| `Bản 1`, `Bản số 1`                                                                      | `Lần 1`, `Lần soạn`                 | Giữ `Bản nháp` / `Đã chốt` cho trạng thái; số thứ tự viết `Lần 1` để không trùng với `Bản đã lưu`                                               |
| `tệp` / `file` (dùng lẫn lộn)                                                            | `tệp số liệu` (hoặc `tệp`)          | Thống nhất cách gọi tệp Excel, PDF, ảnh tải lên                                                                                                 |

---

## 2. Tiền mặt, Kế hoạch năm & Đơn vị đo lường

| Từ cũ                                            | Từ mới dễ hiểu                                                    | Lý do đổi                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `két`, `két tiền`, `giữ két`, `điểm an toàn két` | `tiền mặt hiện có`, `mức an toàn tiền mặt`                        | Chủ doanh nghiệp gọi là tiền mặt / tiền trong tài khoản, không gọi là “két” |
| `Tiền mặt thực chịu`                             | `Số ngày đủ trả chi phí`                                          | Nói thẳng ý nghĩa con số                                                    |
| `Sức chịu đựng tiền mặt & tốc độ chi tháng`      | `Tiền mặt hiện có đủ chi mấy tháng?`                              | Tiêu đề dạng câu hỏi đời thường, đọc hiểu ngay                              |
| `Mốc an toàn 6 tháng` / `0th` / `12th+`          | `Mức an toàn: từ 6 tháng` / `0 tháng` / `12+ tháng`               | Không viết tắt `th`                                                         |
| `Nút thắt năm {{year}}` / `Nút thắt số 1`        | `Chỗ đang kẹt lớn nhất`                                           | Nói đúng việc đang làm chậm hoặc mất tiền                                   |
| `Hướng đi`                                       | `Mục tiêu chính năm {{year}}`                                     | Rõ ràng hơn từ trừu tượng “Hướng đi”                                        |
| `Không làm`                                      | `Việc dứt khoát không làm`                                        | Rõ ý giữ kỷ luật không dàn trải                                             |
| `Đích năm` / `Đổi đích`                          | `Mục tiêu năm` / `Đổi mục tiêu`                                   | Tự nhiên, quen thuộc                                                        |
| `Phân bổ ngân sách & trọng tâm 5 phòng ban`      | `Ngân sách dự kiến cho 5 mảng`                                    | Ngắn gọn, đúng nội dung biểu đồ                                             |
| `Đường tiến độ 12 tháng` / `Mốc theo tháng`      | `Tiến độ dự kiến từng quý, từng tháng`                            | Dễ hiểu cho người xem lần đầu                                               |
| `Từ tệp` / `Chủ cung cấp` / `Ước tính`           | `Từ tệp tải lên` / `Số anh/chị nhập` / `Tạm tính theo ngành`      | Giải thích rõ con số lấy ở đâu                                              |
| `50g/44g`, `35g`, `6g tuần này`                  | `50 / 44 giờ`, `35 giờ`, `Tối đa 6 giờ`                           | Tránh nhầm `g` là gam; ghi rõ đó là mức trần giờ làm                        |
| `1 mốc` (`unit: "mốc"`)                          | `3 khách` (`unit: "khách"`) hoặc đơn vị thật (`đơn`, `%`, `ngày`) | Không dùng đơn vị vô nghĩa `1 mốc`                                          |

---

## 3. Trò chuyện tư vấn & Hỏi kỹ trước khi chi tiền

| Từ cũ (khó hiểu / kịch tính)                                                     | Từ mới đời thường                                                                 |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `Chọn bài tư vấn` / `Chọn kiểu Quân sư đồng hành`                                | `Chọn chủ đề cần hỏi`                                                             |
| `Grill-me` / `Phản biện thẳng` / `Hỏi vặn để chốt quyết định`                    | `Hỏi kỹ trước khi quyết`                                                          |
| `Nhánh 1/4 .. Nhánh 4/4` / `Cây Phản Biện` / `4 nhánh`                           | `Câu hỏi 1/4 .. Câu hỏi 4/4`                                                      |
| `1. Đáy lỗ tiền mặt`                                                             | `1. Mức lỗ chịu được`                                                             |
| `2. Nút thắt thật`                                                               | `2. Chỗ đang kẹt thật`                                                            |
| `3. Người gánh & cản`                                                            | `3. Ai đứng ra làm`                                                               |
| `4. Phép thử 14 ngày` / `phép thử 14 ngày`                                       | `4. Thử 2 tuần` / `thử 2 tuần`                                                    |
| `Phán quyết` / `Bản Chốt Phán Quyết` / `Đã khóa phán quyết · 4/4 nhánh`          | `Kết luận`                                                                        |
| `Chốt phán quyết luôn giúp anh`                                                  | `Xem kết luận ngay`                                                               |
| `Dữ kiện đã khóa qua các nhánh:`                                                 | `Thông tin anh/chị đã chọn:`                                                      |
| `3 Chốt chặn Nếu – Thì bắt buộc:` / `Điều kiện dừng (nếu … thì …):`              | `Khi nào nên dừng:`                                                               |
| `một cục tiền lớn`                                                               | `một khoản chi lớn`                                                               |
| `Xem căn cứ` / `nguồn web`                                                       | `Vì sao có các số này` / `thông tin lấy từ internet`                              |
| `Lũy kế` / `T1..T12`                                                             | `Cộng dồn` / `Tháng 1..Tháng 12`                                                  |
| `Nhận` / `Nhận tất cả (10 việc)`                                                 | `Đồng ý` / `Đồng ý làm cả 10 việc`                                                |
| `Lưu ảnh 9:16`                                                                   | `Lưu ảnh (xem trên điện thoại)`                                                   |
| `Đưa phán quyết này vào Kế hoạch năm`                                            | `Đưa vào Kế hoạch năm`                                                            |
| `Bắt 1 cổ chai` / `Hội đồng 3 góc nhìn`                                          | `Tìm việc đang kìm công ty` / `Soi từ 3 mặt: Tiền mặt · Khách hàng · Vận hành`    |
| `Cứu dòng tiền` / `Cấp cứu dòng tiền 72 giờ` / `Phác đồ dòng tiền 72h`           | `Giữ tiền mặt trong 3 ngày tới`                                                   |
| `Soi đơn lỗ ngầm` / `Giải phẫu đơn cá voi · Bóc lỗ ngầm` / `Đơn cá voi nuốt lãi` | `Tìm đơn hàng làm cực mà lỗ` / `Đơn làm riêng tốn công, giam vốn`                 |
| `Kình ngư nuôi sống` / `Đồ thửa`                                                 | `Khách đặt đều, trả đúng hạn` / `Đơn đặt làm riêng`                               |
| `Duyệt mua máy` / `Cổng thẩm định đầu tư` / `Dự phòng trượt giá`                 | `Tính kỹ trước khi mua sắm lớn` / `Tiền dự phòng phát sinh`                       |
| `Đàm phán 4 nấc` / `Nấc 1..4` / `3 nhịp tin nhắn Zalo`                           | `Thương lượng giá & nhắc nợ` / `Bước 1..4` / `Tin nhắn Zalo mẫu gửi khách`        |
| `Khoán thưởng chống giấu bài & gỡ công thần` / `2 Giỏ khách`                     | `Tính thưởng để giữ người giỏi` / `Tách khách cũ và khách mới của công ty`        |
| `Định luật Sắt #1..#4` / `Cảnh báo Kỷ luật Sinh tồn` / `PHẢN ĐÒN NGỤY BIỆN`      | `Nguyên tắc an toàn` / `Lưu ý quan trọng trước khi quyết`                         |
| `Bộ quy tắc bảo vệ két & Động cơ tính toán` / `Máy chủ MCP` / `token`            | `Nguyên tắc tính số liệu`                                                         |
| `Tìm việc đang kìm công ty` / `Soi từ 3 mặt` / `kìm`                             | `Tìm việc đang cản công ty` / `Kiểm tra Tiền mặt · Khách hàng · Vận hành` / `cản` |
| `Áp dụng vào bản nháp` / `Áp dụng vào bản mới`                                   | `Áp dụng ngay` / `Áp dụng (tạo Lần mới)`                                          |
| `SỐ ĐÃ NHẬP` / `TÍNH TỪ SỐ ĐÃ NHẬP` / `TỆP`                                      | `Số anh/chị nhập` / `Em tính từ số đã nhập` / `Tệp đính kèm`                      |
| Con số chưa được chủ doanh nghiệp nhập                                           | Hiện `Chưa nhập số` / `Chưa nhập tiền mặt` hoặc ghi rõ `(tạm ước)` + nhắc sửa     |

---

## 4. Việc tuần này, Bộ máy & Tủ hồ sơ

| Từ cũ                                                            | Từ mới dễ hiểu                                                                       |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `Kết quả nộp:`                                                   | `Cần có cuối tuần:`                                                                  |
| `Trần chi tuần`                                                  | `Chi tối đa tuần này`                                                                |
| `Tổng giờ tuần`                                                  | `Tổng giờ làm tuần này`                                                              |
| `Xuất thẻ Zalo theo người`                                       | `Gửi việc qua Zalo`                                                                  |
| `Chia theo mảng` / `Bảng gọn`                                    | `Xem theo mảng` / `Xem dạng bảng`                                                    |
| `Tải việc` / `Tải việc theo vai trò` / `Sức chứa 44g/người/tuần` | `Khối lượng việc` / `Ai đang nhiều việc hay ít việc` / `Mức chuẩn 44 giờ/người/tuần` |
| `Đề xuất tinh gọn` / `Tinh gọn bộ máy`                           | `Cách giảm việc quá tải` / `Sắp xếp lại công việc`                                   |
| `Chờ chủ chọn`                                                   | `Chờ anh/chị chọn`                                                                   |
| `Thử với công ty của anh/chị (30 giây)`                          | `Nhập số của công ty tôi (30 giây)`                                                  |

---

## 5. Trạng thái trống (Empty states) & Báo lỗi / Hết giờ (Error & Timeout states)

| Tình huống                                                                 | Câu cũ / Lỗi cũ                                                                                                                                | Câu mới đời thường & Cách xử lý                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chưa có công ty nào                                                        | Chỉ hiện biểu mẫu không có tên sản phẩm; viết tắt `VD:`; lỗi chung chung                                                                       | Hiện nhãn `CEO_PRODUCT_NAME` (`Sổ Điều Hành`) phía trên `Nhập thông tin công ty của anh/chị`; viết rõ `Ví dụ: 16000 hoặc 16 tỷ`; khi lưu lỗi giữ nguyên số đã nhập và báo `Chưa lưu được thông tin công ty. Các số anh/chị vừa nhập vẫn còn nguyên — vui lòng bấm lưu lại nhé.` |
| Chưa có kế hoạch năm (`/plan`, `/plan/week`, `/plan/org`, `/plan/library`) | Mọi tab đều hiện chung `Chưa có kế hoạch năm`; trang `Bản đã lưu` trống vẫn hiện 7 nút lọc và thiếu nút hành động                              | Mỗi tab nói đúng việc đang thiếu (`Chưa có kế hoạch năm` / `Chưa có việc tuần này` / `Chưa có bảng khối lượng việc của bộ máy` / `Chưa có bản nào được lưu`), ẩn bộ lọc thừa khi danh sách bằng 0, chỉ để 1 nút chính `Nhờ Trợ lý lập kế hoạch năm`                             |
| Mở bản lưu bị lỗi / Tệp đã gỡ                                              | `Chưa mở được hồ sơ này` (không có nút Thử lại); nhãn tiếng Anh `FILE`; `nguồn web`                                                            | Đổi thành `Chưa mở được bản lưu này. Anh/chị bấm Thử lại nhé.` kèm nút `Thử lại`; đổi `FILE` → `TỆP`, `nguồn web` → `nguồn bên ngoài`, `khung kế hoạch` → `bảng kế hoạch bên phải`                                                                                              |
| Gửi tin nhắn bị lỗi hoặc phản hồi quá lâu (timeout)                        | Không có giới hạn thời gian chờ; khi lỗi làm mất chữ vừa gõ dù báo "vẫn còn nguyên"; báo `Câu trả lời chưa hợp lệ` dễ hiểu nhầm do người dùng  | Tự ngắt sau 25 giây (`Phản hồi quá lâu nên tạm dừng. Câu hỏi của anh/chị vẫn còn trong ô nhập — bấm Thử lại để gửi tiếp.`); tự điền lại câu vừa hỏi vào ô nhập; đổi lỗi máy chủ thành `Trợ lý chưa tính xong câu trả lời nên kế hoạch chưa thay đổi. Anh/chị bấm Thử lại nhé.`  |
| Không chép / tạo ảnh gửi Zalo được                                         | Báo `Bôi đen chữ rồi chép tay` nhưng trong hộp thoại không có ô chữ để bôi đen; thẻ tin nhắn mẫu báo `Đã sao chép` giả cả khi trình duyệt chặn | Hiện thông báo ngay trong hộp thoại xuất Zalo kèm ô chữ chọn sẵn `Nội dung tin nhắn gửi Zalo (bấm để chọn và chép)`; thẻ tin nhắn mẫu bắt lỗi thật và hướng dẫn bôi đen khung tin nhắn ngay bên dưới                                                                            |
