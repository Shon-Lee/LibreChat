# Hợp đồng lớp AI ở rìa (website, hiểu câu gõ, trả lời có căn cứ)

Kiểu và schema: `packages/data-provider/src/ceo/aop/ai.ts` (xuất qua `aop.*`). Đường dẫn khai báo giống nhau ở
`api/server/routes/ceo.js` và `deploy/cloudflare/src/index.ts`. Mọi gọi cần đăng nhập như các đường `aop` khác.

Nguyên tắc: **động cơ tính giữ mọi con số**. Mô hình chỉ đọc chữ và viết lời. Mọi con số mô hình nêu phải có
mặt trong chữ nguồn; không thì bị bỏ. Mô hình lỗi, quá giờ hay trả sai dạng thì rơi về bộ đọc theo luật cũ,
nên máy khách luôn nhận được kết quả hợp lệ và không cần xử lý riêng.

**Độ trễ: luật trước, mô hình sau.** Mô hình chính là `gpt-6.2-astra` (AIXING), mỗi lần gọi mất 15 đến 50 giây; Workers AI chỉ là
dự phòng. Máy chủ giữ các đường này đồng bộ: ingest website chờ mô hình tối đa 75 giây rồi rơi về luật; `/understand` và `/advise`
chờ tối đa 60 giây rồi rơi về luật/câu mẫu. Giao diện nên tự chạy mã luật tại chỗ (`parseCorrection`, `answerQuestion`,
`inferIntakeFromFreeText`) để trả lời ngay, gọi endpoint song song, và khi kết quả `source: 'ai'` về thì thay hoặc bổ sung bản vừa hiện.

## 1. Đọc website (đường cũ, thêm trường tùy chọn)

`POST /api/ceo/companies/:id/aop/ingest` với `{ kind: 'website', url }`

Phản hồi giữ nguyên `{ ok?, profile, facts, strippedCategories }` và **có thể** thêm:

```ts
ai?: {
  model: string;                 // 'rules' khi mô hình lỗi, bộ đọc luật cũ được dùng
  evidence: { field: string; quote: string }[]; // quote là chuỗi con nguyên văn của trang
  pagesRead: string[];           // trang chủ + tối đa 2 trang giới thiệu/sản phẩm cùng tên miền
  sectorId?: SectorId | null;    // một trong 17 ngành, hoặc null
  products?: string[];
  scaleHints?: { kind: 'staff'|'branches'|'factories'|'stores'|'years'; value: number; floor: boolean; quote: string }[];
  cached?: boolean;              // lấy từ bộ nhớ đệm 7 ngày theo tên miền
}
```

- `profile.name / industry / products / channels / customers / location / archetype` được điền từ trang.
  `profile.products` vẫn là một chuỗi (các sản phẩm nối bằng dấu phẩy).
- `facts.staff` chỉ có khi trang nêu số người. `floor: true` ("130+", "hơn 50") nghĩa là con số là mức sàn:
  giữ 130, `facts.staff.source` ghi rõ "Từ website công khai, trang nêu 130+ (mức tối thiểu)"; **không làm tròn lên**.
- Không bao giờ có doanh thu, tiền mặt hay chi phí từ website; các ô đó vẫn `null`.
- Giao diện: hiện các `evidence.quote` làm "căn cứ trên trang" nếu muốn; thiếu `ai` vẫn chạy như cũ.

## 2. Hiểu câu gõ

`POST /api/ceo/companies/:id/aop/understand` (cũng `POST /api/ceo/company/:id/understand`)

```ts
// yêu cầu
{ text: string;                         // tối đa 2000 ký tự
  profile: IntakeCompanyProfile; facts: Record<FactKey, FactEntry>;
  lastQuestion?: { factKey?: FactKey; text: string } }
// phản hồi
{ intent: 'answer'|'correction'|'story'|'question'|'other';
  updates: { key: FactKey | 'name'|'industry'|'products'|'channels'|'customers'|'location'|'sectorId';
             value: number | string; unit?: string; quote: string }[];
  question?: string;                    // khi intent = 'question'
  reply?: string;                       // một câu xác nhận đã đổi gì
  source: 'ai' | 'rules'; model?: string }
```

- `value` của khóa số **đã quy về đơn vị của ô trong `facts`**: tiền theo tỷ đồng ("28 tỷ" → 28, "450 triệu" → 0.45),
  `grossMargin` theo %, `staff` là số người. Máy khách áp thẳng vào `facts[key]` với `source: 'Anh/chị sửa'`
  (correction) hoặc `'Từ lời kể'` (answer, story), như `parseCorrection` đang làm.
- `quote` là đoạn nguyên văn trong câu đã gõ. Máy chủ bỏ mọi `update` có số không đọc ra được từ câu gõ,
  hoặc có khóa lạ.
- `intent: 'question'` không có `updates`; hỏi tiếp bằng mục 3.
- `source: 'rules'` là kết quả của `parseCorrection`/`inferIntakeFromFreeText` khi mô hình lỗi.

## 3. Trả lời có căn cứ

`POST /api/ceo/companies/:id/aop/advise` (cũng `POST /api/ceo/company/:id/advise`)

```ts
// yêu cầu: máy khách gửi các số do động cơ đã tính, đúng như đang hiện trên màn hình
{ question: string;
  context: { numbers: { label: string; text: string }[];   // text: "3,2 tháng", "28 tỷ", "40%"
             trace: string[]; sources: string[] } }
// phản hồi
{ answer: string; source: 'ai' | 'template'; model?: string }
```

Câu trả lời có mục đích, 2-3 hướng, và việc nên xem tiếp, bằng tiếng Việt thường. Mọi con số trong `answer`
phải khớp một con số trong `context`; không khớp thì thử lại một lần, rồi trả câu mẫu (`source: 'template'`,
`chatAnswers.answerQuestion` trên bộ số đã lưu). Giao diện hiện `answer` như một lượt của quân sư.

## Lỗi

Mã HTTP và mã CEO_* như các đường `aop` khác (400 `CEO_INVALID` khi sai dạng, 404 `CEO_NOT_FOUND`). Mô hình
lỗi **không** thành lỗi HTTP: kết quả rơi về `source: 'rules'` / `'template'` với mã 200.

## Cấu hình

`CEO_OS_WORKERS_AI_MODEL` đổi mô hình Workers AI. Đường AIXING/`CEO_OS_API_KEY` của quân sư giữ nguyên.
