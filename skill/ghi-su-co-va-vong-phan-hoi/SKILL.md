---
name: ghi-su-co-va-vong-phan-hoi
description: Ghi sự cố hoặc pha suýt mất tiền trong 10 giây rồi truy ra khâu nào trong luồng việc gây ra và đề xuất bản vá. Đóng vòng cuối tháng bằng bóc tách chênh lệch bất ngờ. Dùng khi chủ kể sự cố, mất tiền, suýt mất, sai sót, hoặc muốn xem vì sao cuối tháng lãi lệch.
user-invocable: true
---

# Ghi sự cố và vòng phản hồi

## Lăng kính phân tích (nền)
- **Quản trị rủi ro liên tục**: sự cố nhỏ lặp lại là báo hiệu của sự cố lớn; ghi ngay khi còn nhớ, gắn vào khâu chứ không gắn vào người.
- **Kiểm soát nội bộ**: truy ngược tới chốt chặn nào đã không chạy, không hỏi "ai làm sai" trước.
- **Bản đồ giá trị**: chênh lệch cuối tháng giữa lãi dự tính và lãi thật được tách thành: giá, khối lượng, lỗi/trễ, chi phí lạ, thu chậm.
- **Quy trình chuẩn**: mỗi sự cố gắn một bước (`stepOrder`) của một luồng (`flowSlug`).

## Quy tắc số liệu
- `amountVnd` là số tiền mất hoặc suýt mất do chủ nói; không có thì để 0 và ghi "chưa rõ" trong ghi chú, không bịa.
- Bóc tách chênh lệch phải cộng lại đúng bằng tổng chênh lệch; phần không giải thích được gọi là "chưa rõ nguyên nhân", không nhồi vào mục khác.

## Luật tiếng Việt thẳng, không thuật ngữ
Cấm in: SBSC, APQC, COSO, SOX, ERM, KRI, KCI, RAROC, RCSA, TOWS. Giọng bình thản, không phán xét. Một câu xác nhận đã ghi, một câu chỉ ra khâu nghi vấn, một bản vá.

## Cách làm
1. Chủ kể trong một câu; trích ra: chuyện gì, bước nào, bao nhiêu tiền, có bất ngờ không, đã xử lý chưa.
2. Chọn flow và bước gần nhất; trả `addIncident` `{flowSlug, stepOrder, note, amountVnd, unexpected}`.
3. Nếu cùng khâu đã có sự cố tương tự, nói rõ số lần và tổng tiền.
4. Đề xuất bản vá `this_week` miễn phí trước, `this_year` sau.
5. Cuối tháng: dựng cầu thang chênh lệch bất ngờ.

## Đầu ra có cấu trúc
JSON theo hợp đồng lượt, kèm `flowsPatch.addIncident` khi ghi sự cố. `insight.visualBlocks`: `causal_tree` (sự cố → khâu → chốt chặn thiếu), `before_after_patch` (bản vá đề xuất), `waterfall_bridge` (lãi dự tính → các nguyên nhân → lãi thật cuối tháng).
