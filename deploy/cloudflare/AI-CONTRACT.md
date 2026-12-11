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
  size?: { listed?: boolean; group?: boolean; quote?: string }; // dấu hiệu quy mô lớn đọc bằng luật, xem §1b
  code?: 'CEO_AI_QUOTA'; notice?: string; // dịch vụ AI tạm dừng, xem §1b
  cached?: boolean;              // lấy từ bộ nhớ đệm 7 ngày theo tên miền
}
```

- `profile.name / industry / products / channels / customers / location / archetype` được điền từ trang.
  `profile.products` vẫn là một chuỗi (các sản phẩm nối bằng dấu phẩy).
- `facts.staff` chỉ có khi trang nêu số người. `floor: true` ("130+", "hơn 50") nghĩa là con số là mức sàn:
  giữ 130, `facts.staff.source` ghi rõ "Từ website công khai, trang nêu 130+ (mức tối thiểu)"; **không làm tròn lên**.
- Tiền mặt và chi phí không bao giờ có từ website. Doanh thu chỉ có khi trang nêu đúng con số (§1b); các ô khác vẫn `null`.
- Giao diện: hiện các `evidence.quote` làm "căn cứ trên trang" nếu muốn; thiếu `ai` vẫn chạy như cũ.

## 1b. Quy mô, dịch vụ AI tạm dừng và hạn giờ (ingest website, /understand, /advise)

**Dấu hiệu quy mô (`ai.size`, `ai.scaleHints`).** Đọc bằng luật, không gọi mô hình, không nêu tên công ty nào (`packages/api/src/ceo/ai/size.ts`). Dấu hiệu: sàn giao dịch hoặc mã chứng khoán (HOSE, HNX, UPCoM, "mã CK"), mục quan hệ cổ đông hoặc nhà đầu tư, "tập đoàn" (không tính khi là loại khách hàng), số cửa hàng, chi nhánh, nhà máy hoặc nhân sự trang nêu rõ, và doanh thu năm trang nêu. `size = { listed?, group?, quote? }` chỉ có khi trang niêm yết hoặc là tập đoàn; số đếm đi vào `scaleHints` kèm câu nguyên văn. Có dấu hiệu mà trang không nêu con số thì `facts.staff` và `facts.revenue` vẫn `null` và máy khách **không ước theo ngành**: hai mục đó, và mọi mục ước theo doanh thu (chi cố định, tiền mặt, vốn lưu động, sản lượng), để trống và được hỏi (`aop.leavesForAsk`). Trang nêu số người thì `facts.staff` lấy số đó, trang nêu doanh thu thì `facts.revenue` lấy số đó (tỷ đồng), nguồn ghi "trang nêu …"; các mục còn lại ước theo số vừa có. Dấu hiệu được tìm trên trang chủ ở cả chữ hiển thị lẫn tiêu đề, mô tả, thẻ mạng xã hội, JSON-LD (`numberOfEmployees`, `tickerSymbol`), chữ trong thuộc tính `alt`/`title`/`aria-label`, chân trang ("Công ty Cổ phần", "mã chứng khoán", "Stock code") và địa chỉ của mọi liên kết. Khi trang chủ chưa cho dấu hiệu nào, máy chủ mở thêm tối đa 3 trang cùng tên miền chọn theo chữ hoặc đường dẫn của liên kết (quan hệ cổ đông và công bố thông tin, hệ thống cửa hàng và đại lý, giới thiệu), chạy song song trong cùng hạn 8 giây tải trang, không vượt hạn đó (`fetchAll`); một trang không kịp trả lời thì bỏ qua và kết quả của trang chủ vẫn được trả. Con số hoặc dấu hiệu lấy từ trang liên kết mang địa chỉ trang đó (`scaleHints[].url`, `size.url`, và trong `facts.*.source`: "tại <địa chỉ>"). Trang chỉ là khung do script dựng, không có chữ và không có liên kết nào trong HTML, thì không có dấu hiệu nào và vẫn ước theo ngành, ghi rõ là ước; không chạy trình duyệt ẩn. Trang không có dấu hiệu nào (tiệm nhỏ) vẫn được ước theo ngành như cũ, ghi rõ là ước. Bộ nhớ đệm 7 ngày gắn `readingVersion` (`SITE_READING_VERSION`); bản đệm không có số phiên bản hiện hành (làm trước khi đọc dấu hiệu quy mô) coi như hết hạn và trang được đọc lại.

**Dịch vụ AI tạm dừng (`CEO_AI_QUOTA`) khi có dự phòng.** Chuỗi mô hình thử AIXING rồi Workers AI trong một hạn giờ chung. Nếu một mô hình đứng trước từ chối vì tài khoản (hết số dư), mô hình sau vẫn được thử, và kết quả của nó mang `afterRefusal: true` (`AiResult`). Khi kết quả đó không dùng được (không bám trang, không có cập nhật nào qua được kiểm tra, hết giờ), ingest website, `/understand` và `/advise` trả mã `CEO_AI_QUOTA` với câu `aop.AI_QUOTA_REASON` thay vì rơi về luật không kèm mã, để giao diện nói đúng "dịch vụ AI đang tạm dừng", không nói "mô hình chưa trả lời kịp". Từ chối rồi hết giờ cũng ra mã này. Mô hình sau trả lời dùng được thì kết quả bình thường, không có mã. Không có từ chối nào thì không có mã.

**Hạn giờ đã đo trong mã.** Máy chủ (`packages/api`): ingest website tải trang tối đa 8 giây (`FETCH_BUDGET_MS`) rồi chờ mô hình 75 giây (`WEBSITE_AI_TIMEOUT_MS`); `/understand` 60 giây (`UNDERSTAND_AI_TIMEOUT_MS`); `/advise` 60 giây (`ADVISE_AI_TIMEOUT_MS`). Máy khách: website 90 giây, `/understand` 75 giây, `/advise` 75 giây. Không có hạn ngắn hơn ở rìa. Chat tự do dùng chuỗi nghiên cứu riêng (`DOSSIER_AI_MS` 90 giây, `WEB_AI_MS` 170 giây). Mô hình mất 16 đến 48 giây là vừa hạn; rủi ro là đuôi chậm, vì AIXING và Workers AI chia chung một hạn giờ, AIXING chậm thì dự phòng còn quá ít (chuỗi bỏ qua mô hình khi còn dưới 1,5 giây).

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

### 3b. Chat tự do: hồ sơ trước, web sau (`stream: true`)

Cùng đường `POST .../aop/advise`, chế độ mới bật bằng `stream: true`; yêu cầu không có `stream` chạy đúng như mục 3 (không đổi).
Phản hồi là luồng SSE `text/event-stream` (cùng dạng và cùng dòng `: keepalive` mỗi 15 giây như mục 5).

```ts
// yêu cầu
{ question: string;                 // 1..1000 ký tự
  stream: true;
  host?: string; jobId?: string;    // chọn hồ sơ: jobId, không thì việc đã xong gần nhất của tên miền; không có thì chỉ tìm web
  history?: { role: 'owner' | 'adviser'; text: string }[];   // tối đa 8 lượt gần nhất
  facts?: string[] }                // tối đa 20 câu: `ownerFacts` của các lượt trước, gửi lại nguyên văn
// sự kiện (event: <type>, data: JSON)
{ type: 'step'; label: string; phase?: 'dossier'|'compute'|'search'|'read'|'check'; query?: string; source?: { title?: string; host: string } }
{ type: 'done'; answer: string; source: 'ai' | 'template'; model?: string;
  route: 'dossier' | 'web' | 'owner';
  citations: { kind: 'dossier' | 'web'; elementId?: string; title: string; url?: string; publishedAt?: string }[];
  asks: { question: string; unit?: string }[];          // số còn thiếu mà chỉ chủ biết, mỗi số một câu hỏi
  computed: { label: string; text: string }[];          // phép tính do code làm (trần tiền dùng được, số cửa hàng x chi phí, chênh lệch)
  ownerFacts: string[];                                 // câu chủ nói trong lượt này (có số, về chính công ty): máy khách giữ và gửi lại ở `facts`
  checks: string[];                                     // mã kiểm làm rơi hay đổi câu: sourced_or_asked, latest, own_scale, scope, unit, style, web_urls, page_unread, web_failed, debt_beside, no_implication
  usage?: { input: number; output: number; calls: number } }
{ type: 'error'; code: string }                         // chỉ mã ổn định (`CEO_CHAT_FAILED`); không bao giờ có nội dung lỗi
```

Mỗi luồng kết thúc bằng đúng một `done` (mô hình hay web lỗi thì rơi về `source: 'template'`, 200), hoặc một `error`. Thứ tự: `step` "đối chiếu hồ sơ" và các yếu tố tìm thấy
(`phase: 'dossier'`), `step` tính (`compute`), rồi nếu cần web thì `Đang tìm: ...` (`search`) và `Đang đọc: ...` (`read`) theo từng lần mô hình tìm hay mở trang, rồi `check`, rồi `done`.

Hình dạng câu trả lời (code giữ, không chỉ lời nhắc): câu đầu là câu trả lời (câu mở đầu chỉ nói việc sắp làm bị bỏ); câu hỏi về đối thủ, giá, thị trường có số của họ đặt cạnh số của chính công ty (B10 với C6, chỉ so thẳng khi cùng kỳ và cùng phạm vi hợp nhất); câu hỏi về tiền có vay ngắn hạn đặt cạnh tiền dùng được, kèm ngày đến hạn khi hồ sơ có; dòng cuối luôn là "Với <công ty>, điều này nghĩa là ..., nên <bước tiếp theo>" (thiếu thì code gọi mô hình một lần nữa để viết đúng dòng đó, vẫn thiếu thì mã `no_implication`). Trích dẫn web trong chữ chỉ có một dạng "(tên miền, ngày)"; đường dẫn đầy đủ chỉ nằm ở `citations`. Các lần `Đang đọc` cùng một tên miền gộp thành một bước có số trang, tiêu đề lấy từ thẻ title của trang (không có thì đoạn cuối của đường dẫn viết lại cho dễ đọc).

Cách chọn đường: câu hỏi cần tin mới ("hôm nay", "tháng này", "mới nhất", "đang làm gì") hay hồ sơ không có yếu tố nào liên quan thì đi thẳng ra web; còn lại mô hình đọc các yếu tố liên quan (khoảng 8 trong 87)
và trả lời, hay nói `CẦN WEB: <câu tìm>`. `route: 'owner'` là câu hỏi về số của chính công ty mà hồ sơ chưa có và chủ chưa nói: không gọi mô hình, chỉ có `asks`.
Web dùng đúng bộ tìm và bộ đọc trang của mục 5 (cùng nhà cung cấp, `observedUrls`); số có trên trang đã trích mới được giữ, địa chỉ chưa hề mở bị bỏ.

Quy tắc số (code, không phải lời nhắc): mọi con số trong `answer` phải có trong hồ sơ (kỳ mới nhất của mỗi nhãn), phép tính của code, lời chủ nói, hay trang web đã đọc;
câu có số lạ, sai đơn vị, cũ hơn kỳ mới nhất, hay là số của cả nước, ngành hay công ty khác dùng như số của công ty đều bị bỏ (mã trong `checks`). Hết câu thì `answer` là bản dựng từ hồ sơ.
Số cho phép tính mà chưa có (tiền mặt, chi phí mỗi cửa hàng) thì nằm ở `asks`, và `answer` mời chủ trả lời đúng câu đó; trả lời xong, máy khách gửi lại câu hỏi cùng câu trả lời của chủ trong `history` (lượt `owner`).
Tên, số điện thoại, email, số định danh trong `question`, `history` và `facts` bị lọc ngay khi đọc yêu cầu, trước mô hình và trước mọi câu tìm web.

Máy khách cần: gửi `host` hay `jobId` của hồ sơ đang xem; đọc luồng SSE (`step` hiện tiến độ); sau mỗi `done` giữ `ownerFacts` (gộp với các lượt trước, tối đa 20) và gửi lại ở `facts`, cùng 8 lượt gần nhất ở `history`;
hiện `citations` (mã yếu tố, hay đường dẫn kèm ngày), `computed` và ô trả lời cho từng `asks`.

## 4. Hồ sơ nghiên cứu (87 yếu tố)

Kiểu và schema: `packages/data-provider/src/ceo/aop/dossier.ts` (xuất qua `aop.*`). Khung nguồn:
`docs/superpowers/specs/2026-12-10-ceo-os-khung-chien-luoc-87-yeu-to.md`. Mã yếu tố `A1` đến `G7` (87 mã, `aop.ELEMENT_IDS`)
là mã chuẩn trong kiểu, dữ liệu và kiểm thử.

```ts
Dossier = {
  id; host; companyName; createdAt /* ISO */;
  industry: { label; archetype /* 1 trong 5 loại hình có sẵn */; vsic? };
  items: DossierItem[];            // tối đa mỗi mã một dòng; mã vắng nghĩa là chưa tìm
  openQuestions: OpenQuestion[];   // tối đa 24, đã xếp theo thứ tự kế hoạch cần; năm câu đầu priority 1 (màn hình hỏi vài câu một lần)
  failures: { group: 'site'|'macro'|'industry'|'company'|'regulation'|'synthesis'; message }[];
  cached?: { macro?; industry?; company? };
}
DossierItem = {
  elementId; status: 'sourced'|'inferred'|'owner'|'missing';
  summary;                         // tiếng Việt thường, 1 đến 3 câu
  figures?: { label; value?; low?; high?; unit; period /* '2024' | 'Q3/2025' | '11/2025' */; consolidated?; key?: 'cash'|'term_deposits' }[];
  sources?: { title; url; page?; publishedAt? }[];
  basis?: string[];                // mã yếu tố hoặc đường dẫn nguồn, bắt buộc khi inferred
  affects?: AffectsLine[];         // yếu tố chạm vào công ty qua dòng nào
  entries?: DossierEntry[];        // yếu tố dạng danh sách, xem dưới
  asOf?: string; suggested?: boolean;  // suggested: gợi ý của AI chưa được chủ xác nhận
}
OpenQuestion = { elementId; question /* một việc */; acceptsRange; unit?; why /* một dòng */; priority: 1|2|3 }
```

Luật mà `DossierItemSchema` ép:
- `sourced` có ít nhất một `sources[].url`; `inferred` có `basis`; `missing` không mang số liệu hay nguồn.
- Số liệu (`figures`) không nguồn chỉ có khi `status = 'owner'`.
- Khoảng số giữ ở `low` và `high` (cả hai, `low <= high`), không bao giờ gộp thành `value`; `value` và khoảng không đi chung.
- Công ty niêm yết thuộc tập đoàn: số hợp nhất mang `consolidated: true`.

`AffectsLine` là danh sách cố định mà động cơ ánh xạ sang các dòng của 7 bảng:
`revenue.volume`, `revenue.price`, `cost.input`, `cost.wage`, `cost.energy`, `cost.rent`, `finance.interest`, `finance.fx`,
`finance.tax`, `capacity`, `calendar`, `risk`. Ví dụ A3 (lãi suất) chạm `finance.interest`.

`entries` có 5 dạng, phân theo `kind`:
`competitor` (B10: name, website, revenue, share, difference), `regulation` (B14, B15, B18: number là số hiệu, year, effect),
`risk` (G4: title, why, likelihood, impact, polarity, sources bắt buộc có url), `option` (F4: direction, option `0`/`A`/`B`,
gains, giveUps, constraintChecks theo mã nhóm E), `segment` (C5: name, revenue, share).

Các trường tùy chọn thêm sau (chỉ thêm, không đổi tên hay bỏ trường nào):
- `figures[].key`: `'cash'` (tiền và tương đương tiền) hoặc `'term_deposits'` (tiền gửi có kỳ hạn và đầu tư ngắn hạn giữ đến đáo hạn) ở C6 và E1. Hai số này đi riêng, không gộp;
  cầu nối vào động cơ cộng cả hai thành tiền công ty có (`opening_cash`, gợi ý D3 và vốn dùng được ở E1). Thiếu `key` thì nhận theo nhãn.
- `risk.mitigation` (G4): một câu gợi ý cách giảm rủi ro hay nắm cơ hội; mỗi dòng G4 có. Người giữ rủi ro không có trong hồ sơ: chủ tự chọn.
- `option.directionKind` và `option.basis` (F4): loại hướng đi theo khung (`product`, `region`, `export`, `direct`, `alliance`, `acquire`, `streamline`, `green`, `defend`)
  và mã các yếu tố trong hồ sơ mà hướng đi dựa vào. Mỗi hướng đi đủ ba phương án 0, A, B; 2 đến 3 hướng, mỗi loại một lần. Việc vận hành (mua nguyên liệu, báo giá) thuộc G5.
- `DossierItem.kindsConsidered` (chỉ F4, tùy chọn; kiểu `KindReview`, schema `aop.KindReviewSchema`): `{ directionKind, kept, line, basis? }[]`, tối đa 9, mỗi loại của khung một dòng (hồ sơ cũ có 8 dòng vẫn hợp lệ). Mô hình xét cả 9 loại,
  xếp theo quy mô lợi ích (thị trường hay doanh thu đang bàn, chênh lệch thị phần với đầu ngành, tiền có thể dùng), lấy tối đa 3 loại đầu. Loại giữ (`kept: true`): `line` là "vì sao chọn", nói bằng số có trong hồ sơ; không có số
  thì hướng đó bị loại (`no_stake`). Loại bỏ (`kept: false`): `line` là lý do bỏ (hồ sơ không có dữ kiện, hay lợi ích quá nhỏ kèm số). Thứ tự của mảng là hàng xếp; các hướng trong `entries` đi theo hàng đó. `summary` của F4 do code ghép từ các dòng này.
  Kiểm tra ràng buộc (`constraintChecks`) với E1 và E2 dùng số của hồ sơ khi có: để "unknown" lúc E1 hay E2 đã có số thì code sửa chứ không hỏi lại: phương án 0 (giữ nguyên, không thêm cam kết nào) thành `ok` kèm số hiện có; phương án A, B ở E1 giữ `unknown` kèm trần cộng tiền; ở E2 giữ `unknown` và code nối "Số hiện có: <nhãn số đơn vị (kỳ)>" vào ghi chú; ràng buộc có số mà mô hình bỏ sót thì code thêm một dòng kiểm (phương án 0 `ok`, A và B `unknown` kèm số). Vì vậy `unknown_with_figure` chỉ còn ghi lại khi một yếu tố E chỉ có số rỗng, thực tế không xảy ra. Phương án A và B cam kết một khoản lớn (thiết bị, nhà máy mới, kho mới, mua lại) được kiểm E1 ở mức cam kết đầy đủ, không phải bước đầu: giá có nguồn thì so với số E1 và ghi `ok` hay `exceeds`, nêu cả hai số;
  giá không có nguồn thì `unknown` và ghi chú nêu trần tiền dùng được của E1 ("Chưa có giá mua; trần tiền dùng được khoảng X tỷ (E1), ..."). `ok` mà ghi chú không có ít nhất hai số có thật thì code đổi thành `unknown` kèm ghi chú trần đó (ghi nhật ký `ok_on_first_step`, không hỏi lại); `unknown` không nêu số nào cũng được code thêm ghi chú trần. Phương án 0 giữ nguyên có thể `ok`.
  Trần tiền dùng được trong ghi chú E1 do code tính: tiền cộng tiền gửi có kỳ hạn (`figures[].key` `cash` và `term_deposits`) của kỳ mới nhất ở E1, không phải số mô hình chọn. Khoản bị hạn chế chỉ được trừ khi có số cùng kỳ (nhãn nói hạn chế, phong tỏa, ký quỹ...); số ở kỳ cũ hơn thì ghi bằng lời "chưa trừ khoản bị hạn chế (kỳ: số)". Ghi chú `unknown` của phương án A, B nặng vốn giữ lý do chưa có giá của mô hình rồi nối "Trần tiền dùng được khoảng X tỷ đồng (E1: tiền a + tiền gửi có kỳ hạn b, kỳ), chưa trừ vốn vận hành."; ghi chú `ok` của phương án 0 so với cùng tổng đó.
  Lợi ích (stake) của một hướng là phần của công ty mà hướng đó làm dịch chuyển, bằng số có trong hồ sơ: Tinh gọn là khoản chi phí mà nó cắt (giá vốn = doanh thu - lãi gộp ở C6; mỗi 1% của nó là bao nhiêu); Mở rộng sản phẩm là thị trường của sản phẩm đó (sản lượng ngành nhân phần nhu cầu của sản phẩm, ví dụ B1 và B13) hay doanh thu mảng; Vùng mới là chênh lệch thị phần hay thị trường vùng; Mua lại là thứ sẽ mua (doanh thu, công suất, thị trường của mục tiêu), tiền chỉ là phương tiện. Tổng doanh thu và tổng tiền của cả công ty không phải lợi ích vì hướng nào cũng chạm vào chúng: chúng chỉ làm cơ sở cho một phép tính. Một con số suy ra được phép dùng khi dòng viết sẵn phép tính (a - b, a x b, một phần trăm của a) từ các số có trong hồ sơ; code kiểm từng đầu vào có trong hồ sơ, số hạng nào không có thì hướng bị loại (`no_stake`).
  Dòng "vì sao chọn" bị loại theo ba mã: mọi con số chỉ có ở yếu tố nhóm A (tổng vốn đầu tư công cả nước, GDP, tín dụng cả nước) thì `macro_stake`; chỉ có tổng doanh thu hay tổng tiền của cả công ty (kể cả số suy ra chỉ từ chúng, và tổng hai khoản tiền cùng kỳ, trần E1) thì `total_stake`; không có số, hoặc có số không nằm trong hồ sơ và không suy ra được, thì `no_stake`. Quy tắc đối xứng giữa các loại: một dòng giữ mà số của công ty chỉ là tổng doanh thu hay tổng tiền bị loại như `macro_stake`. Số vĩ mô, tổng doanh thu và tổng tiền vẫn được nêu làm bối cảnh bên cạnh một số của phần hướng đó chạm tới. Lời nhắc buộc hai bước: viết lợi ích của cả 9 loại trước, rồi mới giữ 2 đến 3 loại lớn nhất.
  Chỗ thiếu phương án được code sửa khi không phải bịa nội dung: các dòng của cùng một loại mà tên hướng lệch nhau được gộp dưới tên đầu tiên; mảnh còn lại của một loại đã có hướng đủ 0, A, B thì bỏ; thiếu đúng phương án 0 thì code thêm dòng "Giữ nguyên như hiện nay, chưa làm gì thêm." (không có lợi ích hay cái giá riêng) cùng các dòng kiểm do code ghi. Thiếu A hay B vẫn hỏi lại (`missing_option`).
  Độ ổn định giữa các lần chạy: nhà cung cấp (AIXING, `gpt-6.2-astra`, Responses API) nhận `temperature` nhưng phản hồi vẫn báo `temperature: 1` nên không có tác dụng, và từ chối `seed` (400 `Unsupported parameter: seed`); vì vậy không đặt hai tham số này, độ ổn định đến từ thứ tự lập luận trong lời nhắc và các luật kiểm bằng code.
  `summary` của F4 liệt kê hướng giữ kèm đầy đủ dòng "vì sao chọn", rồi các loại bỏ chỉ bằng tên ("Đã xét và bỏ: ... (lý do ở từng dòng)"); tên không bao giờ bị cắt, dòng giữ được rút gọn khi chật; lý do đầy đủ nằm ở `kindsConsidered`. Hướng đi là một trong 9 loại; việc xưởng hay bán hàng (giảm hao hụt, báo giá, lịch giao, tồn kho) không phải hướng đi (`tactic`) và vào G5.
  **Loại thứ chín `defend` (nhãn "Xử lý rủi ro lớn nhất").** `aop.DIRECTION_KINDS` có thêm `defend`, `aop.DIRECTION_KIND_LABELS.defend` = "Xử lý rủi ro lớn nhất": sửa mối đe dọa lớn nhất, có nguồn, với tiền hay sự sống còn của công ty
  (khoản dự phòng mua lại hay đổi hàng đã bán, kế hoạch lỗ, nợ đến hạn, mất khách lớn, giấy phép có nguy cơ, tiền nằm trong tồn kho). Lợi ích (stake) là độ lớn có nguồn của mối đe dọa, ở tầm công ty, theo cùng các luật `macro_stake`, `total_stake`, `no_stake`.
  Phương án 0 giữ chính sách hiện nay; A và B là hai cách gỡ hay thu nhỏ mối đe dọa, kiểm ràng buộc ở mức cam kết đầy đủ so với trần E1. Khi kế hoạch hay năm gần nhất của công ty lỗ, hoặc D1 là giữ tiền, hoặc một rủi ro ở G4 có nguồn lớn hơn 10% doanh thu hay lợi nhuận,
  lời nhắc buộc xét `defend` trước và giữ nó trừ khi dòng nói vì sao mối đe dọa đã được xử lý. Nó tính vào 2 đến 3 loại được giữ và có mặt trong `kindsConsidered` như các loại khác.

  **F4 phục vụ D1 (W7b, lượt 6).** Lượt tổng hợp chạy hai bước: lát có D1 (`G5, G7, D1, B11`) chạy trước, rồi lát có F4 (`F4, F1`) nhận D1 vừa có vào dữ liệu đầu vào và vào bước kiểm (khi tuning gộp một lát thì chạy một lượt như cũ). Mỗi lượt tổng hợp có hạn riêng 300 giây (`ResearchDeps.synthesisTimeoutMs`, mặc định `DEFAULT_SYNTHESIS_MS`; chủ chấp nhận chờ lâu để có chất lượng); lượt tìm giữ hạn 170 giây (`callTimeoutMs`). Tổng ngân sách cả việc vẫn 15 phút, và lượt tổng hợp luôn được chừa 620 giây (hai bước nối nhau) kể cả khi các lượt tìm trước dùng hết.
  Mỗi hướng giữ nêu trong dòng "vì sao chọn" cách nó phục vụ D1: câu cuối bắt đầu "Phục vụ mục tiêu số 1" (thiếu thì `no_d1_link`, chỉ khi D1 đọc ra được một trong năm mục tiêu). Khi kế hoạch (C12) hay năm/quý mới nhất của C6 lỗ, hoặc D1 là giữ tiền, thì
  hướng cần vốn mới mà không có phương án A/B nào vừa dưới trần E1 (E1 `ok` kèm giá có nguồn; không có trần thì không chứng minh được) bị loại với `needs_capital`; "Tinh gọn" và `defend` mà không cam kết khoản lớn (đổi điều khoản, giảm tồn kho) được miễn. Trần E1 lấy từ C6
  (`figures[].key` `cash`, `term_deposits`) khi E1 không có số. "Tinh gọn" lúc đó phải xét trên khoản gây lỗ và số ngày tồn kho (C8), không chỉ giá vốn: dòng chỉ có giá vốn thì `streamline_cost_only`. Dòng dựa vào số của năm cũ trong khi C6 có năm đầy đủ mới hơn thì `old_year`.
  Phép tính của "Tinh gọn" do code viết: "Giá vốn <năm mới nhất> = <doanh thu> − <lãi gộp> ≈ <giá vốn> tỷ đồng (C6, hợp nhất); mỗi 1% giảm được ≈ <...>", và khi chịu áp lực tiền thì thêm số ngày tồn kho, số tiền nằm trong hàng, tiền mặt mỗi 10 ngày. Mọi dòng, tóm tắt, ghi chú
  của F4, F1, D1, B11 được viết số theo cách Việt (dấu chấm hàng nghìn, dấu phẩy thập phân), không quá 2 chữ số thập phân; số từ 100 trở lên 1 chữ số thập phân, số lớn làm tròn khi là phép tính gần đúng. Mã quy tắc mới: `no_d1_link`, `needs_capital`, `streamline_cost_only`, `old_year`; cả bốn gây một lần hỏi lại.

  **Loại chờ số của chủ.** Loại bị bỏ chỉ vì thiếu một con số chỉ chủ biết (ví dụ thị phần của chính công ty ở một vùng) không bị bỏ cũng không được giữ: `KindReview.awaiting?: { question: string; unit?: string }` (chỉ khi `kept: false`, tối đa 3 loại),
  `question` là một câu hỏi duy nhất xin con số đó. `summary` của F4 thêm "Chờ số từ anh/chị: <tên loại> (câu hỏi ở phần câu hỏi còn mở)", loại đó không tính vào "Đã xét và bỏ" và không gây `kinds_skipped`. Câu hỏi cũng nằm trong `openQuestions` của hồ sơ:
  `OpenQuestion.directionKind?: DirectionKind` (cùng `elementId: 'F4'`, `priority` 2, `acceptsRange: true`, `unit` nếu có). Chủ trả lời qua `ResearchRequest.ownerAnswers?: { directionKind, answer }[]` (tối đa 9, `answer` tối đa 200 ký tự) khi chạy lại nhóm `synthesis`:
  câu trả lời vào dữ liệu đầu vào của lượt tổng hợp là số do chủ nói, dùng làm lợi ích của loại đó, và loại đó được xếp hạng lại. Giao diện hiện "Chờ số từ anh/chị" từ `awaiting`.
  Mã quy tắc trong nhật ký và lần hỏi lại: `tactic`, `no_stake`, `macro_stake`, `total_stake`, `no_d1_link`, `needs_capital`, `streamline_cost_only`, `old_year` (mới, lượt 6), `missing_option`, `unknown_with_figure`, `ok_on_first_step`, `kinds_skipped`; `too_few_directions`, `kinds_skipped` và `ok_on_first_step` chỉ ghi nhật ký, không gây lần hỏi lại. Các mã còn gây một lần hỏi lại khi hướng đi bị rơi hết hay chỉ còn một: `tactic`, `no_stake`, `macro_stake`, `total_stake`, `no_d1_link`, `needs_capital`, `streamline_cost_only`, `old_year`, `missing_option` (thiếu A hay B), `no_direction_kind`, `unknown_basis`; còn từ hai hướng trở lên thì hướng rơi không đáng một lượt gọi.
- Báo cáo tài chính của công ty niêm yết (C5, C6, E1, W7b lượt 6): mô hình hay đọc thẳng các tệp PDF báo cáo đã kiểm toán mà công cụ tìm không ghi lại trong `observedUrls`, nên trước đây nguồn bị loại (`no_source`) và dòng thành "chưa tìm được nguồn".
  Nay máy chủ mở thử (HEAD, rồi GET `Range: bytes=0-0`, 8 giây, tối đa 16 địa chỉ mỗi lượt) các địa chỉ mô hình trích mà chưa có trong tập đã quan sát, chỉ trên tên miền đã quan sát hay của chính công ty, `.pdf` phải trả đúng loại tệp; địa chỉ mở được thì vào tập nguồn hợp lệ
  (`ResearchDeps.verifyUrl`, mặc định `fetchProbe()` ở handler; nhật ký `research sources probed` ghi số đã thử và mở được, không có địa chỉ). Nếu C5, C6 hay E1 vẫn bị loại `no_source` thì coi là chưa đọc được: vào `failures` ("thử lại"), không ghi "công ty không công bố".
  C6 xin số hợp nhất của 3 năm gần nhất và quý gần nhất: doanh thu, lãi gộp, lãi sau thuế (âm khi lỗ), mỗi số một kỳ. Khi E1 không có tiền và tiền gửi thì trần tiền dùng được và tiền đầu kỳ (`aop.liquidNow`) lấy từ C6 (`key` `cash`, `term_deposits`).
  Trước lượt tổng hợp, nếu E1 chưa có số tiền theo khóa mà C6 có nguồn và có tiền, tiền gửi có kỳ hạn theo khóa, code dựng E1 từ C6 (`liquidityItem`): chỉ kỳ mới nhất, `status` `sourced`, `sources` của C6, cùng các số theo khóa, `summary` kiểu "Theo báo cáo hợp nhất quý III/2026: tiền 1.242,21 + tiền gửi có kỳ hạn 82,58 = 1.324,8 tỷ đồng."; E1 được bỏ khỏi `elementIds` của dòng lỗi. Nhờ vậy dòng kiểm E1 của mọi phương án A và B ở F4 mang "Trần tiền dùng được khoảng ... tỷ đồng" do code ghi.
- G5 có 5 đến 10 luật đánh số, mỗi luật kiểm được bằng một con số hay một văn bản.
- Dùng chung với giao diện (`librechat-data-provider`, `aop.*`): `ELEMENT_NAMES` (`Record<ElementId, string>`, tên 87 yếu tố cho người đọc) và `SECTION_ELEMENTS` (`Record<ResearchRetryGroup, readonly ElementId[]>`, mỗi lượt nghiên cứu tìm những yếu tố nào; A15 và A16 ở cả lượt vĩ mô lẫn lượt luật). Máy chủ lấy tên và danh sách lượt từ đây; giao diện dùng để đếm tiến độ, không giữ bản sao. Thêm `aop.headcountOf`, `aop.periodEnd`, `aop.liquidNow` cho cầu nối.
- Cầu nối hồ sơ vào động cơ (`aop.companyFromDossier`) chỉ nhận một con số khi nhãn đúng nghĩa: `tax_rate` chỉ lấy nhãn có "thuế suất" cùng "thu nhập doanh nghiệp" và không bao giờ lấy nhãn giảm, miễn, ưu đãi, hoàn, gia tăng, GTGT (không có thì giữ 0,2); `interest_rate` bỏ lãi suất trần, tối đa, ưu tiên, huy động, tiết kiệm; `payroll_delta` cần nhãn nói thay đổi lương hay thu nhập, không nhận số người hay tỷ lệ; tăng trưởng sản lượng chỉ lấy số của ngành (nhãn nói "ngành"), không lấy GDP, bán lẻ hay FDI. Tiền đầu kỳ lấy số mới nhất ở E1 (tiền cộng tiền gửi, ghép theo `key`) khi mới hơn năm cuối của C6, ghi rõ ngày của số dư. Số nhân viên lấy ở C3 theo nhãn có "toàn tập đoàn", "toàn công ty" hay "hợp nhất".
- G7 là danh sách số cần theo dõi: mỗi số kèm giá trị hiện tại có nguồn. Mức lệch chịu được là của chủ: hồ sơ chỉ có một câu hỏi `G7` (đơn vị %, `priority` 3), và
  khi chủ chưa đặt thì chữ hiện là "chưa đặt mức", không bao giờ "vượt mức hôm nay". Mức chủ trả lời nằm ở `posture.tolerances[<mã giả định>]` (phân số 0 đến 1), cùng chỗ với điểm xem lại của bộ động cơ.
- D8, E8, E3: ghi phần công khai, rồi một câu bắt đầu bằng "Còn lại cho chủ:" nói phần còn lại; có câu đó thì có câu hỏi cho chủ.
- Nguồn cũ hơn 2 năm không đứng làm thực hành hiện hành: dòng chuyển `inferred`, chữ ghi năm của nguồn (B14, B15, B18, C1, A16 được miễn). Nguồn xếp theo thứ tự: tên miền của công ty, sở giao dịch và cơ quan nhà nước, rồi trang sao chép lại.

**Mười một phép kiểm (W7b lượt 8).** Nhật ký `research item rejected` và lần hỏi lại dùng thêm 11 mã phép kiểm của tài liệu phương pháp (`docs/superpowers/specs/2026-12-11-ceo-os-phuong-phap-87-yeu-to.md`, phần 1): `page`, `source_period`, `latest`, `scope`, `unit`, `own_scale`, `consistent`, `after_period`, `sourced_or_asked`, `same_doc`, `owner_call` (đều nằm trong `REJECT_RULES`). Lượt 9 thêm hai mã: `undated`, `market_scale`.
Tên cũ giữ nguyên làm bí danh, không đổi: `macro_stake`, `total_stake`, `no_stake` là các trường hợp của `own_scale` ở F4; `no_source` là trường hợp của `sourced_or_asked`; `old_year` của `latest`. Mã chỉ ghi nhật ký (không gây hỏi lại) vẫn là mã cũ.
- `page`: số không nằm trên trang nào của nguồn dẫn. Nếu máy chủ đã đọc một nguồn khác mà trang cùng năm có đúng số đó (`ResearchDeps.readPages`, kiểu `PageReader`) thì số được dẫn lại sang nguồn đó và `summary` thêm một câu nói nguồn đã chuyển (`recited`); không thì số bị bỏ, `summary` ghi số nào bị bỏ. Không bao giờ ghi số là "bịa". Trang không có lớp chữ dùng được (bản quét, lớp chữ hỏng) thì số giữ nguyên và `summary` thêm `SCAN_NOTE` ("bản quét, chưa kiểm số trên trang"). Nguồn ở địa chỉ có mã truy cập tạm (`token`, `expires`, `signature`...; `expiringUrl`) bị loại với mã `page`, dòng thành `missing` kèm câu nói chưa có nguồn bền.
- `latest` ở nhóm A (A1 đến A8) theo nhịp của chính chuỗi: tháng 45 ngày, quý 100 ngày, năm 15 tháng tính từ ngày chạy (`cadenceFloors`, `lateSeries`, `lateNote` trong `cadence.ts`); số mịn nhất của dòng quyết định, dòng không có kỳ trên số thì xét `asOf` theo nhịp mặc định của yếu tố (A1 quý, còn lại tháng). Lời nhắc vĩ mô nêu mốc tối thiểu của ngày chạy. Dòng chậm hơn nhịp được hỏi lại một lần (`lateIdsOf`); vẫn chậm thì giữ số và `summary` ghi kỳ cũ cùng giới hạn.
- `after_period` (E1, nợ): khoản đã được duyệt sau ngày chốt báo cáo (cổ tức, mua lại cổ phiếu) phải trừ khỏi tiền và nêu tên cùng nguồn; trần tiền dùng được do code tính từ kỳ mới nhất (`cash.ts`), khoản bị hạn chế chưa có số cùng kỳ chỉ ghi bằng lời.
- `scope` (C5, C6, C12): mỗi số doanh thu mang phạm vi thuần (sau giảm trừ), gộp (trước giảm trừ) hoặc chưa rõ (`revenueScope`, `scope.ts`). Nhãn chưa rõ thì `summary` thêm `unstatedNote` và chưa so với số doanh thu khác. Lượt tổng hợp có thêm dòng `scopeMismatch` khi doanh thu kế hoạch ở C12 và thực hiện ở C6 khác phạm vi, F4 không so tiến độ kế hoạch trực tiếp; giá vốn của F4 chỉ tính từ doanh thu thuần.
- `consistent`: hai yếu tố nêu cùng một số đếm (số cửa hàng, số người...) ở cùng kỳ mà khác nhau thì mỗi yếu tố dính vào được ghi một câu nói rõ hai số và hai yếu tố (trừ khi một dòng đã nêu cả hai để giải thích). `sourced_or_asked` (`asked.ts`): số có đơn vị tiền hay đơn vị đếm trong lời của một dòng phải nằm trong `figures`, nhãn, nguồn hay `basis` của dòng đó, không thì bị bỏ khỏi lời; yếu tố mà code tự viết số (C8, C11, F4, G5, G7, D1, B11) được miễn.
- `same_doc` (công ty niêm yết): sau lượt công ty có một lần đọc lại báo cáo tài chính hợp nhất và thuyết minh đã mở, để điền C5, C6 (quý mới nhất, `latest`), E1, E6, E7, D4, D5, D6, D8 từ cùng tài liệu. Yếu tố vẫn vắng thì hoặc có câu "Đã đọc <mục> của <tài liệu>, không có" (hợp lệ), hoặc câu chung bị thay bằng `SAME_DOC_NOTE` và yếu tố vào `failures[].elementIds` của nhóm công ty để thử lại.
- `own_scale` ở F4 gồm cả loại `streamline` bắt buộc xét khoản gây lỗ và tồn kho, loại `defend` bắt buộc khi có rủi ro lớn, và loại không được xét thì ghi `UNEXAMINED` ("Chưa xét lần này: ...") ở `kindsConsidered` thay vì để trống.
- F4 tách hai lượt gọi (`reviewKinds` rồi lượt phương án có khối `KIND REVIEW`), mỗi lượt giữ hạn 300 giây. Đổi chi phí đầu vào: bản tóm tắt và luật chung gửi hai lần, nên đầu vào của phần tổng hợp tăng khoảng 47% (BMP 82.480 thành 121.317 ký tự, PNJ 79.598 thành 117.753), khoảng 38 nghìn ký tự mỗi lần chạy; mỗi lời nhắc lẻ nhỏ đi (khoảng 42 và 40 nghìn so với 44 nghìn). Tắt bằng `CEO_OS_RESEARCH_SPLIT_KINDS=0` hay `tuning.splitKinds: false` (mặc định bật; tắt thì chạy một lượt như cũ).
- Nhánh chưa niêm yết (khoảng hở 9): trước lượt tìm công ty và lượt luật, `listingHint` (`listing.ts`) đoán niêm yết hay chưa từ điều đã biết (`CompanyMeta.listed` hay mã chứng khoán), rồi chữ trên website và chữ chủ viết ("chưa niêm yết", sàn, quan hệ cổ đông, hình thức TNHH). Kết quả ba trạng thái truyền vào `companyPrompt` và `regulationPrompt` (tham số `listed?: boolean`): `true` giữ nhánh báo cáo thường niên; `false` dùng nguồn công ty tư nhân (đăng ký kinh doanh `dangkykinhdoanh.gov.vn`, công bố phát hành trái phiếu trên HNX, giấy phép môi trường và đánh giá tác động môi trường, trang riêng, phỏng vấn lãnh đạo ghi "theo báo <tên>, <ngày bài>", không bao giờ điền chỗ trống bằng ước đoán, chủ là nguồn cuối); `undefined` mang cả hai nhánh. Chỉ là gợi ý cho lời nhắc; công ty có niêm yết hay không vẫn do lượt tìm công ty kết luận.
- Câu hỏi mở cho chủ (khoảng hở 6, `buildOpenQuestions(items, skip, listed)`): thêm tiền dùng được ngay (E1), nợ đến hạn (D4), điều khoản vay (E7) và cam kết (E6); mẫu có cờ `public`: công ty niêm yết không bị hỏi các số đã công bố. Vẫn tối đa 8 câu, xếp theo `priority`.
- Lượt cập nhật vĩ mô và đơn vị (W7b lượt 9, §0, §1): `CEO_OS_RESEARCH_REFRESH_MACRO` = `1` (hay `tuning.refreshMacro: true`; mặc định tắt) làm mới số vĩ mô dùng chung của tuần: bỏ bản đã lưu, tìm lại và ghi đè; khóa tuần tính theo giờ Việt Nam. Dưới `latest`, số vĩ mô theo tháng phải đi cặp tháng và lũy kế từ đầu năm; dự báo của một tổ chức lấy bản mới nhất của tổ chức đó. Quy tắc `unit` giữ đơn vị tự nhiên của số ("triệu đồng/tháng", "đồng/chỉ"), không ép về tỷ đồng.
- Số của quý và lũy kế (§2, §3): `quarterGaps`, `thinNotes` (`notes.ts`) nhận ra dòng C6 thiếu số quý hay lũy kế và dòng thuyết minh còn mỏng để lượt đọc thuyết minh chạy lại. `days.ts` do code tính số ngày thu tiền, tồn kho, trả tiền (C8) của công ty và của đối thủ, kèm công thức trong `summary`; B10 xếp thứ tự đối thủ cố định giữa các lần chạy.
- Nhánh chưa niêm yết (W7b lượt 9, §4): mã loại mới `undated` (số lấy từ trang không có ngày bị bỏ hoặc ghi kỳ "không rõ ngày", không bao giờ đặt kỳ); số cũ giữ lại kèm năm và câu "cần anh/chị xác nhận còn đúng không"; `pressPass` là lượt tìm thứ hai cho công ty tư nhân khi hơn một phần ba trong 27 yếu tố của lượt công ty còn vắng (lời nhắc mở đầu "SECTION: second search for a private company."); `buildOpenQuestions(items, skip, listed, reserve)` giữ chỗ trong tám câu cho E1, D4, E6, E7 khi công ty chưa niêm yết.
- F4 của công ty tư nhân (§5): mã loại mới `market_scale` (hướng đi lấy số của thị trường làm quy mô của chính công ty bị loại); mỗi phương án phải có trần tiền gắn với E1 (`e1Ceiling`), hoặc ghi `AWAIT_CASH` ("Trần tiền dùng được: chờ số từ anh/chị (câu hỏi ở phần câu hỏi còn mở).") và `kindsConsidered[].awaiting` kèm câu hỏi; câu hỏi E1 kiểu `ask: 'figure'` được hỏi cả khi dòng E1 có chữ mà chưa có số tiền.
- Quy mô riêng ngoài F4 (W7b lượt 9, §6, mục 11): `own_scale` nay do `normalizeSection` áp cho C3, C7, E2, G4 (`scale.ts`, `OWN_SCALE_IDS`): số có nhãn nói cả nước, cả ngành, thị trường hay toàn cầu bị bỏ khỏi `figures` và `summary` thêm `OUTSIDE_NOTE`; số tiền ở bốn yếu tố đó lớn hơn `ASSET_MULTIPLE` = 3 lần tổng tài sản của kỳ mới nhất ở C6 (`totalAssets`, `applyAssets` chạy khi ráp hồ sơ, chỉ khi C6 có tổng tài sản) bị bỏ kèm `BEYOND_NOTE`.
- `owner_call` là luật cứng (§6, mục 13; `owner.ts`): các yếu tố hoàn toàn là lựa chọn của chủ (`OWNER_ONLY`: D2, D3, D7, D9, D10, E9, F3, F6, F8, G6) không bao giờ ở trạng thái `sourced`: mô hình trả `sourced` thì ghi mã `owner_call` vào nhật ký và dòng thành `inferred` kèm `suggested: true` khi có `basis`, không thì thành `missing` với `summary` thêm `OWNER_NOTE` ("Đây là lựa chọn của chủ, chưa có câu trả lời của chủ nên chưa ghi gì."); yếu tố nửa dữ kiện nửa lựa chọn (`OWNER_PART`: D1, D4, D5, F1, G5) vẫn có hiện trạng có nguồn, nhưng số mang nhãn ngưỡng, mức chấp nhận hay chịu được của chủ bị bỏ khỏi `figures` kèm `THRESHOLD_NOTE`.
- B4 theo mùa của chính công ty (§6, mục 14; `season.ts`): từ bốn quý liên tiếp mới nhất của doanh thu thuần theo quý ở C6 (lời nhắc C6 xin 8 quý, kỳ `Qn/yyyy`, là số của riêng quý, không lũy kế), code thêm vào `summary` của B4 một câu bắt đầu `SEASON_MARK` ("Với công ty này: doanh thu thuần theo quý ...") nêu quý cao nhất, quý thấp nhất và tỷ trọng mỗi quý (một chữ số thập phân), cùng các số `figures` nhãn "Tỷ trọng doanh thu thuần của quý trong bốn quý" (đơn vị %). Không đủ bốn quý liên tiếp thì không thêm; câu không thêm hai lần.
- Dịch vụ AI tạm dừng (§0): mã `CEO_AI_QUOTA` (`aop.AI_QUOTA_CODE`) với câu `aop.AI_QUOTA_REASON`. Đi qua `DossierFailure.code`, trường `code` của sự kiện `error`, `errorCode` của ảnh chụp việc, `AiChatDone.code` và `AiAdviseResponse.code`; giao diện chỉ hiện câu này một lần, không gọi là lỗi. Lượt gọi đầu của mỗi việc dò số dư trong `quotaProbeMs` (mặc định 3 giây); khi hết số dư, các phần chưa chạy dừng ngay, phần đã xong giữ nguyên.

Số gợi ý cho D2 đến D5 do động cơ tính, không do hồ sơ; các mã đó để `missing` trừ khi web có sẵn dữ kiện.

## 5. Chạy nghiên cứu (điền 87 yếu tố)

`POST /api/ceo/companies/:id/aop/research` với `{ url?, text?, refresh?, retry?, jobId? }` (cần `url` hoặc `text`, hoặc `jobId` cùng `retry`; `refresh: true` bỏ qua bộ nhớ đệm theo công ty).
Phản hồi là luồng `text/event-stream`, mỗi sự kiện dạng `event: <loại>` rồi `data: <json>`:

| loại | dữ liệu | ý nghĩa |
|---|---|---|
| `job` | `{ jobId }` | gửi đầu tiên; giữ để nối lại |
| `step` | `{ label, section?, phase?, query?, source?, count?, landed?, total? }` | một dòng tiến độ bằng tiếng Việt thường; `label` luôn là câu đầy đủ, các trường còn lại tùy chọn (xem dưới) |
| `item` | `{ item: DossierItem }` | một yếu tố vừa có; cùng mã gửi lại nghĩa là bản mới thay bản cũ |
| `done` | `{ dossier: Dossier }` | cuối cùng, đúng một lần |
| `error` | `{ message }` | cuối cùng khi không tìm được gì, thay cho `done` |

**Sự kiện `step`.** Màn hình chờ vẽ tiến độ từ các trường tùy chọn; máy khách cũ chỉ đọc `label`.

| trường | giá trị | ý nghĩa |
|---|---|---|
| `section` | `site`, `macro`, `industry`, `company`, `regulation`, `synthesis` | dòng thuộc phần nào |
| `phase` | `start`, `search`, `read`, `done`, `failed` | bắt đầu phần, một lần tìm, một lần mở trang, xong phần, phần chưa đọc được |
| `query` | chữ | câu đang tìm (`search`), đã bỏ địa chỉ web, tối đa 120 ký tự |
| `source` | `{ title?, host }` | trang đang đọc (`read`): chỉ tên miền và tên tệp, không bao giờ có tham số hay mã trong địa chỉ |
| `count` | số | số yếu tố tìm được ở phần đó (`done`) |
| `landed`, `total` | số | số dòng đã có trong hồ sơ lúc này, trên tổng 87 (`total` luôn 87) |

Mỗi phần có `start` trước các dòng `search` và `read` của nó, và `done` hoặc `failed` sau chúng. Phần dùng lại từ bộ nhớ đệm chỉ có một dòng `done`.
Dòng `search` và `read` đến từ các lần gọi công cụ tìm web của nhà cung cấp lúc lượt còn chạy, và bị hãm còn tối đa một dòng cho mỗi phần trong 2 giây;
một việc lưu tối đa 160 dòng loại này. Sau khi B10 bỏ chính công ty, nếu còn dưới ba đối thủ thì có thêm một lượt ngắn theo công ty (`section: 'industry'`, nhãn "Đang tìm thêm đối thủ trực tiếp của ...").

`GET /api/ceo/companies/:id/aop/research/:jobId` trả ảnh chụp JSON `{ id, status: 'running'|'done'|'error', steps, stepEvents?, items, failures, dossier?, errorMessage?, message? }` (`errorMessage` là lý do khi `status` là `error`; `message` cùng nội dung, giữ cho giao diện cũ, bản mới đọc `errorMessage`) (`stepEvents` cùng thứ tự và cùng số dòng với `steps`, mỗi dòng đủ các trường trên);
thêm `?stream=1` thì phát lại các sự kiện đã có (các dòng `step` đủ trường, đúng thứ tự như lúc chạy) rồi nối vào luồng đang chạy. Việc bị bỏ dở (hết hạn giữ chỗ 90 giây) được lần nối lại đầu tiên làm tiếp từ phần còn thiếu.

**Lượt tìm lỗi khác với "không công khai".** Mỗi dòng của `failures` là `{ group, message, elementIds? }`: `elementIds` là các yếu tố lượt đó
chưa đọc được (lượt tìm lỗi, hết giờ, hoặc trả về sai dạng). `dossier.items` **luôn đủ 87 dòng** (W7b lượt 7): yếu tố chưa đọc được và chưa có giá trị cũ là dòng `missing` mà `summary` chính là `message` của dòng lỗi
(ví dụ "Chưa đọc được báo cáo tài chính lần này, thử lại."; lượt tổng hợp: "Chưa kịp tổng hợp tầm nhìn và hướng đi lần này, bấm chạy lại phần này."), kèm nút thử lại gửi `retry: [group]`; chúng không bao giờ thành câu hỏi cho chủ
(phân biệt với "đã tìm mà không thấy" bằng `failures[].elementIds`). Khi chạy lại một nhóm mà lượt gọi lại hỏng và đã có giá trị cũ, dòng cũ giữ nguyên (kể cả F1 và F4) và `failures` vẫn ghi nhóm đó. Nhật ký `research item rejected` ghi mỗi yếu tố của một lượt gọi hỏng với quy tắc `call_failed`
(mã mới, chỉ ghi nhật ký). Yếu tố đã tìm mà không thấy mới là `missing` không có dòng lỗi (và mới được hỏi chủ). Công ty niêm yết (lượt công ty nêu `listed`/mã chứng khoán, hoặc dòng C2 nói niêm yết) không bị hỏi số người, cơ cấu doanh thu,
doanh thu, tiền, lãi gộp (C3, C5, C6); nếu không thấy thì dòng `missing` ghi rõ đã tìm ở báo cáo thường niên, báo cáo tài chính và trang sở giao dịch.

**Thử lại một phần.** `retry: ['macro'|'industry'|'company'|'regulation'|'synthesis', ...]` làm lại đúng các nhóm đó trên một việc mới (có `jobId` mới ở sự kiện `job`)
và giữ nguyên các dòng, hạt giống và lỗi của việc trước (`jobId` nêu việc nền; không nêu thì lấy việc đã kết thúc gần nhất của công ty và tên miền này).
Nhóm nào còn yếu tố vắng thì chỉ chạy lại các lát chứa chúng; không còn thì làm mới cả nhóm, bỏ bộ nhớ đệm. Không có việc trước thì chạy đầy đủ.
Luồng sự kiện, lưu từng lượt và nối lại sau khi tải trang giống mọi việc khác.

Thời gian: một việc được chạy tối đa 15 phút (`DEFAULT_TOTAL_MS` = 900000), chất lượng đặt trước tốc độ; mỗi lượt gọi vẫn có hạn riêng và được thử lại một lần; macro tuần này và ngành đã tìm trong 7 ngày được dùng lại nên lần sau nhanh hơn. Mỗi lượt tìm lỗi được thử lại một lần,
rồi ghi vào `failures`; mục đó không bao giờ được điền bằng ước đoán. Lượt tổng hợp (F1, F4) còn được hỏi lại một lần khi mô hình trả về nhưng bị loại
vì một quy tắc (loại hướng đi, căn cứ không có trong hồ sơ, thiếu phương án 0/A/B, trùng loại, thiếu căn cứ): lần hỏi lại nêu rõ quy tắc nào hỏng và chỉ xin lại mục đó; hỏng
lần hai thì F1/F4 vào `failures`, không ghi gì thay vào. Lượt tổng hợp luôn có thời gian riêng (không bị các lượt tìm trước dùng hết). Nhật ký của máy chủ ghi mỗi mục bị loại bằng
mã mục và mã quy tắc, không có nội dung. Mọi nguồn trong hồ sơ là địa chỉ mô hình thực sự đã mở khi tìm.

**Luồng sống đủ 15 phút.** Luồng SSE gửi một dòng chú thích `: keepalive` mỗi 15 giây (`KEEPALIVE_MS`) giữa các sự kiện; trình duyệt và `client/.../research/stream.ts` bỏ qua dòng này, nhưng biên và proxy (cắt luồng im lặng khoảng 100 giây) không coi luồng là chết.
Trên Cloudflare Worker việc chạy nằm trong `ctx.waitUntil`, lưu từng lượt vào D1 và giữ chỗ 90 giây (nhịp tim 20 giây); nếu người xem rớt kết nối, `GET .../research/:jobId?stream=1` nối lại và, khi chỗ giữ đã hết hạn, làm tiếp từ phần còn thiếu với hạn giờ mới cho lượt đó.
Bản `deploy/cloudflare/vendor` là bản chép của gói api: chạy `sync-vendor.mjs` trước khi triển khai để Worker nhận các thay đổi này.

### 5b. Lượt 10 của W7b: đọc trang riêng, luật sửa, câu hỏi cho chủ

**Đọc trang của chính công ty (không mô hình).** Công ty chưa niêm yết: động cơ tự mở trang giới thiệu hay tầm nhìn, cửa hàng và phân phối, danh sách tin và các bài mới nhất (mới trước, trong hạn mức trang), và tên miền khác cùng thương hiệu, bằng bộ đọc trang của động cơ (`research/site.ts`, `readOwn` trong `ResearchDeps`). Chữ đọc được đưa vào lượt công ty như dữ kiện kèm địa chỉ và ngày; trang không ngày giữ ngày "không rõ ngày". Số trang tối đa: `CEO_OS_RESEARCH_OWN_PAGES` (0 đến 30, mặc định 14; 0 tắt).

**Luật.** `undated`: dòng chỉ có một con số không ngày của một chỉ tiêu thì giữ, ghi "không rõ ngày"; chỉ bỏ khi có con số có ngày của cùng chỉ tiêu và con số có ngày thắng. Dòng nhật ký `rule: "undated"` chỉ ghi khi một con số thật sự thua. `sourced_or_asked`: số ghi theo đơn vị nhỏ hơn hay lớn hơn đơn vị của `figures` (15.000.000 đồng viết "15 triệu đồng", 750 triệu viết "0,75 tỷ") không còn bị bỏ nhầm. Không có mã luật mới.

**Đọc trả lời của mô hình.** `parseSectionReply` (`research/lenient.ts`) nhận thêm: dấu phẩy thừa, mảng ở ngoài cùng hay một mục lẻ, và cứu từng mục nguyên vẹn khi trả lời bị cắt hay lẫn chữ gọi công cụ; trả lời toàn chữ thường vẫn là `CEO_AI_INVALID`.

**G7.** Nguồn của số cần theo dõi (`sources`) lấy từ dòng của chủ sở hữu số đó khi mô hình để trống; chỉ khi không có dòng nào có số mới cắt bằng `no_watch_figure`.

**F4.** (a) Dòng "vì sao bỏ" có con số ngoài hồ sơ không còn làm loại đó "chưa xét": câu có số lạ bị bỏ, loại vẫn là đã xét và bỏ (nếu không còn câu nào thì ghi "Đã xét nhưng chưa chọn lần này..."); vì vậy `kinds_skipped` không còn do chuyện này. (b) Dòng "vì sao chọn" có một câu số ngoài hồ sơ: bỏ câu đó và xét lại phần còn lại thay vì loại cả hướng (`no_stake`). (c) Mọi phương án luôn có dòng trần tiền: chưa có số tiền nào thì dòng ở dạng "chờ số từ anh/chị", cho cả công ty niêm yết; câu hỏi tiền dùng được (E1) cũng được hỏi khi báo cáo chưa đọc ra số tiền nào. Lần hỏi lại vẫn chỉ mang gợi ý của quy tắc.

**Câu hỏi cho chủ.** Bảng yếu tố có cờ `ownerKnows` (`ELEMENT_BRIEFS[id].ownerKnows`, `OWNER_KNOWS` trong `research/elements.ts`): yếu tố mà chính công ty là nguồn tự nhiên (số của riêng công ty, tháng cao điểm, giá mua, giá bán, kênh, người, máy...). Yếu tố còn `missing` sau khi tìm mà `ownerKnows` thì hồ sơ thêm một câu hỏi, và dòng của nó nói thêm một câu "Anh/chị cho biết ..."; yếu tố vĩ mô, quy định, dữ kiện cả ngành giữ dòng "chưa tìm thấy dữ kiện công khai". Không thêm lượt gọi mô hình. Thứ tự: tiền và nợ (E1, tiền mặt, D4, E7, E6, hạn mức vay), rồi các loại hướng đi chờ số, rồi doanh thu và lãi (doanh thu, tiền hàng trên 100 đồng bán, khách nợ, hàng kho và nợ nhà cung cấp, nguyên liệu, giá bán), rồi phần còn lại. Năm câu đầu `priority: 1`, bảy câu sau 2, còn lại 3; `MAX_OPEN_QUESTIONS` = 24 (`buildOpenQuestions(..., limit)` đổi được).

**Trường mới của `OpenQuestion`** (đều là chữ thường tiếng Việt, không thuật ngữ; câu trả lời "chưa biết" luôn hợp lệ): `explain` (một câu giải thích, thuật ngữ buộc phải dùng thì giải thích ngay trong câu đó), `example` (một câu trả lời mẫu theo đơn vị đang hỏi), `computes` (việc app tính từ câu trả lời, "Em sẽ..."). Câu hỏi xin số của loại hướng đi (`directionKind`) cũng mang đủ ba trường. Hỏi số hằng ngày chứ không hỏi tỷ lệ: khách nợ tổng cộng bao nhiêu (tính ra số ngày thu tiền), bán 100 đồng thì tiền hàng bao nhiêu (tính ra lãi sau tiền hàng), hàng kho và nợ nhà cung cấp (tính ra tiền phải ứng), ngân hàng có ghi mức nợ tối đa trên vốn không (tính ra còn vay thêm được bao nhiêu).

**Phép tính của động cơ** (`research/ratio.ts`, mỗi hàm trả một câu thường, phép tính viết ra đúng một lần): `grossFromCost`, `receivableDays`, `workingMoney`, `loanRoom`, `runwayMonths`, `inputShock`, `perPerson`. Có sẵn từ trước: ngày thu tiền và ngày tồn kho từ báo cáo (`days.ts`), trần tiền (`cash.ts`), phép nhân số đơn vị với chi phí (`chat/calc.ts`). Chưa có phép tính nối câu trả lời của chủ vào các hàm này ngoài `chat/calc.ts` (đường trả lời của chủ vào hồ sơ do phía màn hình giữ); các `computes` còn lại (lịch tháng cao điểm B4, bảng rủi ro, ngưỡng lỗ D2, mức tiền tối thiểu D3, khách lớn nhất D5, lương người cần tuyển E3, nhắc hạn giấy phép E4, lịch tránh việc lớn E5, danh sách phần mềm C9, mục tiêu C12, ngày từ đơn đến tiền C11) là việc của chỗ dùng câu trả lời, động cơ chỉ nói việc đó sẽ làm.

### 5c. Lượt 11 của W7b: luật chính xác của con số, số ngày, phép tính từ lời chủ

Chỉ động cơ; không đổi giao diện, thẻ kế hoạch năm, lịch hay chia ngân sách.

**Trường mới của `DossierFigure`** (đều tùy chọn, bỏ trống thì như cũ): `how` (`'published'` khi nguồn tự in số đó, `'computed'` khi code hay mô hình tính từ số khác; số tính ra có công thức ở `basis`), `span` (`'point'` tại một ngày, `'ytd'` cộng dồn từ đầu năm, `'year'` cả năm, `'yoy'` so với cùng kỳ năm trước), `of` (số phần trăm là phần của cái gì, kèm kỳ, ví dụ "doanh thu thuần năm 2025"), `shown` (số đúng như nguồn viết, ví dụ "83,55%" hay "gần 84%"). Hằng số xuất ra: `FIGURE_HOWS`, `FIGURE_SPANS`.

**Mã luật mới** (nhật ký `rejected`, đều chỉ bỏ con số sai, không bỏ cả dòng): `rate_span` (tỷ lệ tăng, giảm, lạm phát mà không nói so với gì: cùng kỳ, từ đầu năm, cả năm hay tại một ngày; số có `span` hay có cách tính trong nhãn thì giữ, nhãn có ngày cụ thể thì `period` giữ đến ngày đó, nên hai ngày chốt khác nhau là hai thước đo khác nhau; tỷ lệ trần không bị bỏ ngay: lượt hỏi lại cùng lát hỏi một lần về kỳ, rồi nếu vẫn trần và là số duy nhất của thước đo thì giữ, nhãn thêm "(không rõ kỳ)", ghi chú vào dòng; cùng thước đo đã có số nói kỳ thì số trần thua và chỉ ghi nhật ký; số "không rõ kỳ" không được dùng để so mục tiêu với thị trường, cầu nối `dossierbridge.ts` bỏ qua nó, và `rate_span` thuộc `SOFT_RULES`), `share_base` (số phần trăm theo miền, vùng, kênh, tỷ trọng, thị phần mà không nói là phần của cái gì hay không có kỳ). Phân khúc C5 chỉ có "69,6%" cạnh doanh thu có năm thì chữ thành "69,6% doanh thu năm 2025". Hai mã không nằm trong `RETRY_ON_REJECT`: `share_base` bỏ số và ghi chú vào dòng, không hỏi lại mô hình; `rate_span` hỏi lại một lần như trên, ở mọi lát nghiên cứu trừ lát tổng hợp.

**Độ chính xác.** Số nguồn in giữ đủ chữ số: mô hình ghi `shown` đúng chữ nguồn, và nếu `value` bị làm tròn ("83,55%" mà value 84) thì lấy số đủ chữ số; số "gần 84%" đứng cạnh số in đủ của cùng thước đo và kỳ thì nhường số in đủ. Không số nào bị code làm tròn; làm tròn chỉ khi hiển thị.

**C8 (ngày tồn kho, ngày thu tiền).** Báo cáo tự in số ngày nào (mô hình ghi `how: 'published'` và nguồn có `page`) thì giữ đúng số đó với trang của nó, code không tính thay. Số ngày nào báo cáo không in thì code tính: số dư bình quân (trung bình đầu năm và cuối năm, lấy từ C6) chia giá vốn (tồn kho) hay doanh thu thuần (phải thu khách hàng), nhân 365; chưa có số đầu năm thì dùng số cuối năm và dòng căn cứ nói rõ "chỉ là số gần đúng". Số tính ra mang `how: 'computed'` và nhãn "Ngày tồn kho (tự tính)", "Ngày thu tiền (tự tính)", công thức và các số dùng nằm ở `basis[0]` và đầu `summary`; không bao giờ đứng cùng nhãn với số in. Số ngày của đối thủ (B10) cũng `how: 'computed'`. Số ngày giữ đủ chữ số.

**Phép tính từ lời chủ** (`chat/owner.ts`, `ownerRatios`, gọi từ `calcFor` ở mọi câu hỏi, không chỉ câu về tiền). Số hằng ngày chủ nói trong câu hỏi hay trong `facts`: khách nợ bao nhiêu, hàng trong kho, nợ nhà cung cấp, tiền mặt và tiền chi mỗi tháng, tiền hàng trên 100 đồng bán, doanh thu. Đủ số nào thì `research/ratio.ts` tính phép đó, viết bằng chính số của công ty, và kết quả vào `computed` của `done` (nơi tài liệu và bảng đọc số do code tính) cùng `texts` cho `sourced_or_asked`. Nhãn: "Số ngày thu tiền" (`receivableDays`), "Tiền phải ứng ra để chạy việc" (`workingMoney`), "Lãi gộp sau tiền hàng" (`grossFromCost`, kèm lãi gộp cả năm khi biết doanh thu), "Số tháng trụ được" (`runwayMonths`). Doanh thu lấy từ lời chủ trước, không có thì từ năm gần nhất của hồ sơ và dòng nói rõ lấy ở đâu. Thiếu số thì không tính và không đoán; số trần không có đơn vị tiền không đọc; lần nói sau thay lần nói trước. `loanRoom`, `inputShock`, `perPerson` chưa nối vì chưa có câu của chủ đọc được số đó một cách chắc chắn.

## Lỗi

Mã HTTP và mã CEO_* như các đường `aop` khác (400 `CEO_INVALID` khi sai dạng, 404 `CEO_NOT_FOUND`). Mô hình
lỗi **không** thành lỗi HTTP: kết quả rơi về `source: 'rules'` / `'template'` với mã 200.

## Cấu hình

Núm giảm token của bộ nghiên cứu (mặc định không đặt thì chạy như cũ): `CEO_OS_RESEARCH_CONTEXT` = `low|medium|high` (`search_context_size` của công cụ tìm web),
`CEO_OS_RESEARCH_MAX_TOOL_CALLS` = số lần gọi công cụ tối đa mỗi lượt, `CEO_OS_RESEARCH_SLICE` = số yếu tố tối đa mỗi lượt tìm (2 đến 16; lát to thì ít lượt hơn),
`CEO_OS_RESEARCH_LEAN` = `1` dùng luật chung ngắn hơn. `CEO_OS_RESEARCH_SPLIT_KINDS` = `0` (hay `false`, `no`, `off`) trả F4 về một lượt gọi như cũ (mặc định tách hai lượt).

`CEO_OS_WORKERS_AI_MODEL` đổi mô hình Workers AI. Đường AIXING/`CEO_OS_API_KEY` của quân sư giữ nguyên.
