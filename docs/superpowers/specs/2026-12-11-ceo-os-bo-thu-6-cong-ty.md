# BRD: Bộ thử 6 công ty và phương pháp theo từng yếu tố

Ngày 11/12/2026. Chủ dự án đã đồng ý ("ok đồng ý chú xử lý đi, lấy mấy case ko niêm yết cũng ngon").

## Vấn đề
- Máy nghiên cứu đang được sửa theo lỗi thấy trên hai công ty, Bình Minh và PNJ. Cả hai đều niêm yết và công bố đủ số.
- Các luật sửa là luật chung, nhưng điểm mù thì chưa ai thấy. Phần lớn khách CEO OS là công ty chưa niêm yết, nhiều công ty có website sơ sài.
- Sửa theo từng công ty thì không bao giờ biết đã xong.

## Mục tiêu
Phương pháp nghiên cứu đúng cho mọi loại công ty. Đo bằng một bộ thử cố định, không đo bằng cảm giác.

## Phạm vi
1. **Phương pháp theo yếu tố.** Bảng 87 yếu tố có thêm hai cột.
   - **Lấy ở đâu, theo loại công ty:**
     - Niêm yết: báo cáo tài chính, thuyết minh, nghị quyết đại hội cổ đông, công bố thông tin.
     - Chưa niêm yết: website, báo chí, công bố trái phiếu, hồ sơ ngành, đối tác.
     - Không có nguồn: hỏi chủ bằng một câu cụ thể.
   - **Phép kiểm:**
     - Số có trên đúng trang được trích.
     - Đúng kỳ mới nhất.
     - Đúng phạm vi: hợp nhất hay công ty mẹ, doanh thu gộp hay thuần.
     - Đúng đơn vị.
     - Quy mô là của chính công ty.
     - Không mâu thuẫn với yếu tố khác.
2. **Bộ thử 6 công ty**, cố định cho mọi lần đo:

   | Công ty | Loại | Thử nhánh nào |
   |---|---|---|
   | Nhựa Bình Minh (binhminhplastic.com.vn) | Niêm yết, sản xuất, khỏe | Trần tiền, hướng tăng trưởng |
   | PNJ (pnj.com.vn) | Niêm yết, bán lẻ, đang khủng hoảng | Xử lý rủi ro lớn nhất, nợ, giữ tiền |
   | Hòa Phát (hoaphat.com.vn) | Niêm yết, công nghiệp nặng, tập đoàn lớn | Nhiều mảng, giá nguyên liệu, vốn lớn |
   | Kềm Nghĩa (nghia.vn) | Chưa niêm yết, sản xuất, xuất khẩu | Số liệu rải rác trên báo, xuất khẩu |
   | Pizza 4P's (pizza4ps.com) | Chưa niêm yết, dịch vụ ăn uống, mở ra nước ngoài | Ngành dịch vụ, số từ công bố trái phiếu và báo chí |
   | TVP Food (tvpfood.com) | Chưa niêm yết, nhỏ, website sơ sài, làm hàng cho chuỗi | Thiếu nguồn: máy phải hỏi chủ, không được bịa |

3. **Đáp án và chấm.**
   - Anti dựng đáp án cho từng công ty từ nguồn công khai, trước khi xem hồ sơ máy làm, để đáp án không bị dẫn dắt. Đáp án gồm:
     - số phải có;
     - số công khai mà máy phải lấy được;
     - số không được xuất hiện;
     - mâu thuẫn cần giải.
   - Công cụ chấm chạy không tốn tiền AI.
4. **Luật nhận một bản sửa:**
   - Viết thành luật cho một yếu tố hoặc cho mọi yếu tố, không viết cho một công ty.
   - Điểm của cả 6 công ty không được tụt.

## Đạt khi
- Không có số sai trong số đáp án đã kiểm. Không có số "không được xuất hiện". Không còn mâu thuẫn chưa giải.
- Công ty niêm yết: lấy được ít nhất 80% số công khai quan trọng, gồm tiền, nợ vay đến hạn, kết quả quý mới nhất, cam kết thuê và các khoản đã duyệt chi.
- Công ty chưa niêm yết:
  - Mọi số tài chính đều có nguồn, hoặc là câu hỏi cho chủ. Không có số đoán đội lốt số thật.
  - Mục tiền (E1) không có nguồn thì là câu hỏi cho chủ.
- Mỗi công ty có 2–3 hướng đi phục vụ mục tiêu số 1. Mỗi hướng có trần tiền, hoặc ghi rõ "chờ số từ anh/chị".

## Ngoài phạm vi
- Bộ riêng cho từng ngành; vẫn dùng khuôn chung.
- Giao diện mới.
- Đưa lên bản chạy thật, việc này chờ chủ quyết sau khi đạt.

## Chi phí và nhịp chạy
- Chạy đủ 6 công ty mất khoảng 4,7 triệu token. Chỉ chạy đủ ở hai mốc:
  - mốc gốc, sau đợt 8;
  - mốc cuối.
- Giữa hai mốc chỉ chạy lại phần bị ảnh hưởng, rồi chấm.
- Mỗi lần chạy đều báo chủ chi phí.

## Ai làm
| Người | Việc |
|---|---|
| Sonnet | Sửa code máy nghiên cứu (đợt 7, 8 và các phép kiểm theo yếu tố) |
| Opus | Viết hai cột phương pháp cho 87 yếu tố |
| Anti | Đáp án 6 công ty và công cụ chấm |
| Điều phối | Nghiệm thu từng đợt, báo chủ |
