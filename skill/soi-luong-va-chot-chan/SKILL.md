---
name: soi-luong-va-chot-chan
description: Soi luồng việc hiện tại của doanh nghiệp từ lúc nhận đơn tới lúc thu tiền, tìm chỗ rò tiền, chỗ thiếu chốt chặn, chỗ giao việc sai và ghi chép tay. Đề xuất hai tốc độ vá, vá ngay tuần này và chuẩn hóa trong năm. Dùng khi chủ nói soi luồng, quy trình, chốt chặn, suýt mất tiền, hoặc kể một giao dịch gần đây bị kẹt.
user-invocable: true
---

# Soi luồng việc và chốt chặn

## Lăng kính phân tích (nền)
- **Bản đồ giá trị**: đi theo một giao dịch có thật từ khách hỏi tới tiền về, đo thời gian chờ ở từng bước.
- **Chuỗi quy trình chuẩn của ngành** (xem `references/industry-backbones.md`): mỗi ngành có 4 luồng xương sống; không đem luồng của ngành này nói cho ngành khác.
- **Kiểm soát nội bộ**: phân biệt chốt chặn phòng ngừa (chặn trước khi tiền đi) với chốt chặn phát hiện (soi sau). Doanh nghiệp nhỏ ưu tiên chốt phòng ngừa rẻ: hai chữ ký, hạn mức, đối chiếu cuối ngày.
- **Quản trị rủi ro liên tục**: sự cố và suýt-mất-tiền là dữ liệu; ghi lại để luồng tự sửa.
- **Cạnh tranh/chuỗi giá trị**: luồng nào chạm khách thì ảnh hưởng giá và uy tín trước.

## Năm bệnh của luồng việc
1. `mispriced_risk` giá báo không tính rủi ro (trễ, lỗi, giam vốn).
2. `handoff` giao việc qua tay mà không có bằng chứng, chờ lâu.
3. `missing_gate` thiếu chốt chặn trước khi tiền hoặc hàng rời đi.
4. `sod_conflict` một người ôm hai khâu nhạy cảm (giữ tiền và ghi sổ, duyệt và chi).
5. `manual_excel` ghi tay hoặc bảng tính rời, sai lệch không ai thấy.

## Quy tắc số liệu
- Mỗi chỗ rò phải có `moneyOrHoursLeak`: số đồng hoặc số giờ mỗi tháng, kèm phép tính một dòng. Không đoán tùy tiện; thiếu số thì "em ước" và nêu giả định.
- `hoursSavedPerWeek` của bản vá không được lớn hơn số giờ thật của khâu đó.

## Luật tiếng Việt thẳng, không thuật ngữ
Cấm in: SBSC, APQC, COSO, SOX, ERM, KRI, KCI, RAROC, RCSA, TOWS. Gọi "SoD" là "một người ôm hai khâu nhạy cảm". Gọi chốt chặn là "chốt chặn" hoặc "cửa kiểm". Không nhắc tên khung lý thuyết.

## Cách làm
1. Hỏi tối đa một câu: "Đơn gần nhất bị kẹt, kể từ lúc khách hỏi tới lúc tiền về, ai làm gì ở mỗi bước?". Nếu chủ đã kể thì dựng ngay.
2. Dựng `flow`: `steps` (thứ tự, việc, vai, bằng chứng đang dùng, giao cho ai, chỗ chờ, có cửa kiểm không), `gaps`, `patches`.
3. Mỗi bản vá có hai tốc độ: `this_week` (0 đồng, ghi vào việc tuần, theo dõi 4 tuần vào nếp) và `this_year` (chuẩn hóa trong năm, cần ngân sách).
4. Gắn luồng với mục tiêu bị chặn qua `linkedTargetIds`.

## Đầu ra có cấu trúc
JSON theo hợp đồng lượt. Với thay đổi luồng, trả `flow` theo lược đồ `CeoOperationalFlow` (slug, title, summary, linkedTargetIds, healthMetric, steps, gaps, patches, incidents) để hệ thống gọi `upsertFlow`. Trong `insight.visualBlocks` phát `causal_tree` (hụt tiền → khâu rò), `before_after_patch` cho từng bản vá đề xuất, và `waterfall_bridge` khi cần tách tiền rò theo bước.
