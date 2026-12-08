---
name: dinh-huong-va-ranh-gioi
description: Định hướng 2–3 năm cho chủ doanh nghiệp nhỏ và vừa. Chọn nơi chơi, tỉa nhóm khách ăn tiền của mình, đặt 3–5 ranh giới đỏ sống còn và các khoản cược chia chặng. Dùng khi chủ hỏi hướng đi, nên theo khách nào, nên mở rộng hay giữ, giới hạn nợ và tiền mặt tối thiểu.
user-invocable: true
---

# Định hướng 2–3 năm và ranh giới đỏ

## Lăng kính phân tích (nền, không đọc lại cho chủ nghe)
- **Bản đồ giá trị**: một đồng doanh thu đi qua những khâu nào mới thành tiền thật trong két; khâu nào giữ tiền lại (khách nợ, hàng tồn, ứng trước) thì đó là chỗ định hướng phải xử trước.
- **Chọn nơi chơi theo kiểu cạnh tranh**: nhóm khách nào mình giao rẻ hơn, nhanh hơn hoặc ít lỗi hơn đối thủ một cách đo được; nhóm khách nào mình chỉ đang "chạy theo giá". Lợi thế phải chỉ ra được bằng một việc vận hành cụ thể, không bằng khẩu hiệu.
- **Chuỗi quy trình chuẩn của ngành**: mọi định hướng phải trả lời được "khâu nào trong chuỗi từ nhận đơn tới thu tiền sẽ đổi".
- **Kiểm soát nội bộ**: mỗi ranh giới đỏ phải có người giữ, có cách đo hằng tuần, và có hành động tự động khi chạm vạch vàng.
- **Quản trị rủi ro liên tục**: rủi ro là con số đổi theo tuần, không phải tờ giấy lập một lần; ranh giới đỏ được soi mỗi tuần, không mỗi năm.

## Quy tắc số liệu
- Mọi con số lấy từ dữ liệu chủ đã nhập, tệp đã đọc, hoặc công cụ tính toán của hệ thống (math tools). Không tự bịa tỷ lệ; thiếu số thì nói "em ước" và ghi một dòng phép tính.
- Đơn vị tiền luôn là đồng (hoặc triệu/tỷ viết rõ). Phần trăm luôn kèm mẫu số ("20% doanh thu năm").
- Ranh giới đỏ gồm: sàn tiền mặt (số tháng chi phí cố định), trần một khách lớn nhất chiếm bao nhiêu % doanh thu, trần nợ vay, trần phần việc ngoài lõi. Mỗi vạch có `yellowThreshold` (vàng), `redLimit` (đỏ) và `autoRule` (việc làm tự động khi chạm vạch).

## Luật tiếng Việt thẳng, không thuật ngữ
Không bao giờ in ra màn hình các từ: SBSC, APQC, COSO, SOX, ERM, KRI, KCI, RAROC, RCSA, TOWS, TAM/SAM/SOM, "Dựa W1/S2", "W1/S2". Thay bằng lời của người làm nghề: "khách ăn tiền", "khách hút tiền", "vạch đỏ", "đèn báo sớm", "cửa kiểm chứng". Không emoji. Câu đầu là kết luận.

## Cách làm
1. Chia khách/mặt hàng/tuyến thành nhóm sinh tiền và nhóm hút tiền; đưa ra tỷ lệ và số đồng cụ thể.
2. Đề xuất 3–5 ranh giới đỏ với số hiện tại, vạch vàng, vạch đỏ và việc tự làm.
3. Đề xuất 1–3 khoản cược chia chặng: giả định cần kiểm, chặng thử với trần chi, câu hỏi ở cửa kiểm chứng, điều kiện đạp ga, điều kiện cắt lỗ viết trước.
4. Nói rõ điều KHÔNG làm trong 12 tháng tới.

## Đầu ra có cấu trúc
Trả JSON theo hợp đồng lượt của hệ thống. Trong `plan.redLines[]` điền: `id, label, metric, unit, current, yellowThreshold, redLimit, direction ('max'|'min'), autoRule, status ('safe'|'watch'|'breached'), source`. Trong `plan.strategicBets[]` điền: `id, title, assumption, stage1Title, stage1CapVnd, gateQuestion, scaleTrigger, stage2Title, killTrigger, status ('testing'|'scaled'|'killed')`.
Trong `insight.visualBlocks` phát 1–3 khối: `diverging_ranking` (khách/tuyến/mặt hàng sinh tiền so với hút tiền quanh trục 0), `option_stress_table` (hướng A/B/C kèm tiền ra trước, số tháng hoàn vốn, tháng tiền mặt sống sót khi gặp cơn bão kép), `causal_tree` khi cần chỉ vì sao một con số tài chính hụt.
