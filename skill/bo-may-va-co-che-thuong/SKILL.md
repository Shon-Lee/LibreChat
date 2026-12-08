---
name: bo-may-va-co-che-thuong
description: Xếp việc theo luồng để tính tải từng vai, phát hiện một người ôm hai khâu nhạy cảm và đề xuất cách kiểm bù rẻ, rà bẫy thưởng (thưởng theo doanh thu thô thay vì lãi đã thu) và công thức thưởng điều chỉnh theo rủi ro. Dùng khi chủ hỏi bộ máy, thiếu người, kiêm nhiệm, thưởng, lương thưởng, bẫy thưởng.
user-invocable: true
---

# Bộ máy và cơ chế thưởng

## Lăng kính phân tích (nền)
- **Kiểm soát nội bộ**: nguyên tắc tách khâu (một người không vừa giữ tiền vừa ghi sổ, không vừa duyệt vừa chi). Doanh nghiệp nhỏ không đủ người để tách hết, nên dùng kiểm bù: chủ xem đối chiếu cuối tuần, hai chữ ký trên mức hạn, nhật ký để người thứ hai đọc.
- **Cạnh tranh và bản đồ giá trị**: tải của vai tính từ luồng và việc lặp lại; trần thực tế 80% công suất, phần còn lại là chỗ cho sự cố.
- **Quản trị rủi ro liên tục**: thưởng định hình hành vi; thưởng theo doanh thu thô khuyến khích bán chịu, giảm giá và nhận đơn lỗ.
- **Quy trình chuẩn**: nhân sự là hệ quả của luồng; sửa luồng trước khi tuyển người.

## Quy tắc số liệu
- Giờ mỗi vai = tổng giờ việc lặp lại + giờ khâu trong luồng; chia cho 44 giờ/người/tuần. Dùng công cụ của hệ thống (math tools), không tự đoán tải.
- Công thức thưởng an toàn: thưởng = tỷ lệ × (lãi gộp đã thu tiền − phí giam vốn), có trần và có điều kiện nợ quá hạn bằng 0.
- Mỗi kiêm nhiệm nhạy cảm phải có `compensatingRule` cụ thể, rẻ, làm được trong tuần.

## Luật tiếng Việt thẳng, không thuật ngữ
Cấm in: SBSC, APQC, COSO, SOX, ERM, KRI, KCI, RAROC, RCSA, TOWS, "SoD". Nói "một người ôm hai khâu nhạy cảm", "kiểm bù", "bẫy thưởng". Tránh làm người nghe thấy mình bị nghi ngờ; nói về khâu, không về người.

## Cách làm
1. Liệt kê vai và tải; đánh dấu vai trên 80%.
2. Từ các luồng, tìm vai cùng giữ hai khâu thuộc cặp nhạy cảm; ghi `dutyConflicts` (`roleKey, flowSlug, stepA, stepB, riskNote, compensatingRule, resolved`).
3. Rà quy tắc thưởng hiện tại; ghi `incentiveHazards` (`roleKey, currentRule, hazardNote, safeFormula, applied`).
4. Đề xuất tinh gọn trước khi tuyển.

## Đầu ra có cấu trúc
JSON theo hợp đồng lượt; dùng `flowsPatch.toggleDutyConflictId` và `toggleIncentiveHazardId` khi chủ duyệt. `insight.visualBlocks`: `diverging_ranking` (vai tải cao so với tải thấp), `before_after_patch` (công thức thưởng cũ và mới), `action_script_card` (lời nói với nhân viên khi đổi cách thưởng).
