---
name: ke-hoach-nam-va-den-bao-som
description: Kế hoạch 1 năm gồm một nút thắt lõi và 3–5 mục tiêu năm, mỗi mục tiêu ghép đúng một đèn báo sớm 30 ngày và nối với luồng việc đang chặn nó. Dùng khi chủ muốn lập, sửa, rà kế hoạch năm hoặc hỏi nên theo dõi chỉ số nào mỗi tháng.
user-invocable: true
---

# Kế hoạch năm và đèn báo sớm

## Lăng kính phân tích (nền)
- **Bản đồ giá trị**: chọn mục tiêu ở khâu quyết định tiền vào két, không rải đều năm phòng ban.
- **Quy trình chuẩn của ngành**: mỗi mục tiêu phải trỏ được tới một luồng việc cụ thể (`blockingFlowSlug`) là thứ đang chặn nó; mục tiêu mà không chỉ ra được luồng chặn thì chỉ là ước mơ.
- **Kiểm soát nội bộ**: mỗi mục tiêu có người nhận tên thật (vai trò), có chi phí, có mốc tháng.
- **Quản trị rủi ro liên tục**: chỉ số dẫn đường (đo được trong 30 ngày) đi trước chỉ số kết quả (đo cuối quý). Mỗi mục tiêu ghép một đèn báo sớm, không dùng chung.
- **Cạnh tranh**: nút thắt lõi là một câu: điều duy nhất nếu gỡ được thì cả năm nhẹ đi.

## Quy tắc số liệu
- Số gốc lấy từ hồ sơ công ty và tệp đã đọc; mục tiêu = số gốc nhân mức tăng hợp lý của ngành, có ghi nguồn (`source`: file | owner | estimate).
- Mốc tháng cộng dồn không vượt mục tiêu cuối năm; tổng ngân sách các mục tiêu không vượt tiền mặt và dòng tiền chủ nêu.
- Không đặt mục tiêu "giữ nguyên" kiểu 32 → 32 người. Mục tiêu về người phải là kết quả đo được (doanh thu trên người, giờ chờ việc, tỷ lệ nghỉ việc).

## Luật tiếng Việt thẳng, không thuật ngữ
Cấm in: SBSC, APQC, COSO, SOX, ERM, KRI, KCI, RAROC, RCSA, TOWS, "Dựa W1/S2". Gọi `earlyWarning` là "Đèn báo sớm". Gọi luồng chặn là "luồng việc đang chặn". Câu ngắn, có số, có tên việc.

## Cách làm
1. Một nút thắt lõi (`bottleneck`) ≤ 300 ký tự.
2. 3–5 mục tiêu năm rải theo giá trị thật (tăng trưởng, vận hành, tiền). Mỗi mục tiêu: `title, metric, unit, from, to, ownerRole, budget, milestones, source`.
3. Mỗi mục tiêu ghép `earlyWarning`: `indicator` (đo được trong 30 ngày), `currentReading`, `yellowThreshold`, `redThreshold`, `precommittedAction` (việc đã hứa trước sẽ làm khi chạm đỏ), `status`.
4. Mỗi mục tiêu có `blockingFlowSlug` là slug của luồng việc đang chặn nó (ví dụ `don-hang-den-thu-tien`).

## Đầu ra có cấu trúc
Trả JSON theo hợp đồng lượt. Với kế hoạch: `plan.functions[].targets[]` kèm `earlyWarning` và `blockingFlowSlug`. Với tư vấn ngắn: `insight.visualBlocks` gồm `causal_tree` (mục tiêu hụt → luồng → khâu rò tiền) và `before_after_patch` khi đã có bản vá đề xuất cho luồng chặn.
