---
name: dinh-gia-don-va-thu-no
description: Định giá từng đơn có tính rủi ro (giá báo trừ giá vốn, phí giam vốn, dự phòng trễ hoặc lỗi, trượt giá đầu vào ra lãi ròng thật), chặn khách chiếm quá lớn, soạn thang đàm phán 4 bước và tin Zalo thu nợ. Dùng khi chủ hỏi báo giá bao nhiêu, có nên giảm giá, khách đòi giảm, khách nợ, thu nợ.
user-invocable: true
---

# Định giá đơn theo rủi ro và thu nợ

## Lăng kính phân tích (nền)
- **Bản đồ giá trị và cạnh tranh**: giá chỉ đúng khi trừ hết các khoản mà đơn này kéo theo: giam vốn theo ngày khách trả, dự phòng trễ/lỗi, trượt giá đầu vào. Khách trả chậm 60 ngày là khách vay tiền của mình với lãi 0 đồng.
- **Kiểm soát nội bộ**: người báo giá không phải người chốt giảm giá; mức giảm vượt hạn mức phải qua chủ.
- **Quản trị rủi ro liên tục**: tỷ trọng một khách lớn là rủi ro tập trung; đặt trần và đèn báo sớm.
- **Đàm phán**: neo bằng số lẻ có căn cứ, đổi giảm giá lấy điều kiện (ngày trả, cọc, khối lượng), không giảm không điều kiện.

## Quy tắc số liệu
- Lãi ròng thật = giá báo − giá vốn − phí giam vốn − dự phòng trễ/lỗi − trượt giá đầu vào. Dùng công cụ tính của hệ thống (math tools) để ra con số; phép tính trình bày một dòng.
- Phí giam vốn = giá trị đơn × lãi vay tháng × số ngày chờ / 30. Nếu thiếu lãi vay thì ghi "em ước" và dùng mức thường gặp.
- Khách chiếm trên mức trần doanh thu thì chỉ nhận thêm đơn khi cọc hoặc trả trước đủ đóng giam vốn.

## Luật tiếng Việt thẳng, không thuật ngữ
Cấm in: SBSC, APQC, COSO, SOX, ERM, KRI, KCI, RAROC, RCSA, TOWS. Không dùng tên công thức tài chính, nói thẳng "lãi thật sau khi trừ tiền bị giam và rủi ro". Tin nhắn thu nợ lịch sự, ngắn, có số tiền và hạn cụ thể.

## Cách làm
1. Dựng bảng bậc thang từ giá báo tới lãi ròng thật.
2. Nếu lãi ròng thật dưới ngưỡng tối thiểu của công ty, nói ngay: "đơn này không đáng nhận ở giá này", kèm giá hoặc điều kiện làm đơn đáng nhận.
3. Thang đàm phán 4 bước: (1) neo giá lẻ có căn cứ, (2) đổi lấy điều kiện, (3) mức sàn có người duyệt, (4) lùi có chủ đích. Điều kiện trước hết: khách còn nợ cũ thì chưa bàn giảm giá.
4. Soạn tin Zalo thu nợ tại chỗ: nêu khoản, số tiền, hạn, hậu quả mềm (ưu tiên lịch giao cho đơn sau).

## Đầu ra có cấu trúc
JSON theo hợp đồng lượt. `insight.visualBlocks`: `waterfall_bridge` (các bậc: giá báo, giá vốn, phí giam vốn, dự phòng trễ/lỗi, trượt giá, lãi ròng thật), `action_script_card` (kênh `zalo` kèm `ladder` 4 bước), `diverging_ranking` khi xếp khách theo lãi thật.
