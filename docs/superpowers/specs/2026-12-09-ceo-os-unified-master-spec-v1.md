# CEO OS: Đặc tả Kiến trúc Thống nhất v1 (Master Spec)

Ngày: 09/12/2026
Trạng thái: bản duy nhất để code. Thay thế mọi spec tháng 12 trong bảng khai tử (mục 10).
Căn cứ: `docs/ux-chat-artifact/audits/2026-12-09-independent-multi-business-and-fragmentation-audit-v10.md` (gọi tắt "audit v10"; mã F1 đến F20 trích từ đó).
Ngôn ngữ giao diện: tiếng Việt, không thuật ngữ tư vấn (ADR, RTO, SHA-256, ABB, SBB, KRI, VaR).

## 0. Nguyên tắc

1. **Một đồ thị, một con số.** Mỗi chỉ tiêu có đúng một nút tính. Màn hình, sheet, biểu đồ, câu giải thích chỉ đọc nút đó. Không ô nào chứa số gõ cứng của doanh nghiệp.
2. **Lõi bất biến, ngành là cấu hình.** Mã lõi không biết "thùng", "học viên" hay "MRR". Ngành chỉ cung cấp tên, đơn vị, công thức công suất, giá vốn, 5 ngưỡng. Cấu hình ngành là JSON kiểm bằng Zod.
3. **Tiền một lần tách khỏi tiền hằng năm** ở tầng kiểu dữ liệu, không ở tầng trình bày.
4. **Kịch bản là bộ giả định thật** (số khách, giá, tỷ lệ chuyển đổi, trần năng lực), không phải hệ số nhân chọn ngược.
5. **Tiền lưu bằng đồng nguyên (integer VND).** Hiển thị đổi sang tỷ ở tầng định dạng. Khớp `CEO_INDUSTRY_REVENUE_PER_PERSON` hiện có.
6. **Mọi thứ CEO sửa là đầu vào của đồ thị** (ghi đè, bật tắt rủi ro, giả định), được lưu, có người sửa và thời điểm.
7. **Không có số "thực" của tương lai.** Có đồng hồ `asOf`. Dữ liệu mẫu có nhãn "Dữ liệu mẫu".

## 1. Hai góc nhìn trên một dữ liệu

Mỗi không gian làm việc có công tắc 2 chế độ. Dữ liệu và đồ thị giống hệt nhau, chỉ khác cách trình bày:

- **Góc nhìn Quyết định CEO**: một câu hỏi, một con số lớn, một đề xuất, nút "Chốt" và "Giao việc".
- **Sổ Số liệu Chi tiết**: bảng đầy đủ theo cấu trúc sheet, ô nào cũng bấm xem nguồn, xuất file.

## 2. Kiến trúc thông tin (IA) thống nhất

Năm không gian, thay cho "Màn 01 đến 07 + 7 Sheet + hai thanh nav" của v10 (xử lý F14).

| # | Không gian | Câu hỏi CEO | Góc nhìn Quyết định | Sổ Số liệu |
|---|---|---|---|---|
| 1 | **Hôm nay** (`/plan/today`) | "Tuần này tiền và lãi ra sao, cái gì cần tôi quyết?" | Thẻ tiền mặt đủ chi (tháng), lãi tiền mặt thêm, 3 việc cần chốt | Sheet Lãi lỗ và Tiền mặt 12 tháng |
| 2 | **Thị trường và Tăng trưởng** (`/plan/growth`) | "Tăng trưởng đến từ đâu, khách nào đáng theo?" | Chân dung khách (ICP, khách không nên nhận), phễu, giữ chân | Sheet Danh mục (Catalog) và Cầu nối tăng trưởng |
| 3 | **Rò rỉ lợi nhuận** (`/plan/leaks`) | "Tiền mất ở đâu?" | Top 3 rò rỉ có giá, đề xuất | Bảng kinh tế đơn vị chi tiết |
| 4 | **Kế hoạch Năm (AOP)** (`/plan/aop`) | "Năm tới làm gì, ngân sách bao nhiêu, khi nào dừng?" | Mục tiêu, lộ trình nhiều năm, 5 ngưỡng sống còn | 7 Sheet AOP (mục 7) |
| 5 | **Trò chuyện và Dữ liệu** (`/chat`) | "Hỏi quân sư, đưa số liệu vào" | Khung chat, kéo thả file, nhập 8 số | Lịch sử nạp và nguồn của từng con số |

Ba thành phần có mặt trên mọi không gian:

- **Thanh Kịch bản** (trên cùng): chọn Thận trọng, Chuẩn, Bứt phá, hoặc "Của tôi". Đổi là chạy lại toàn đồ thị (xử lý F3).
- **Hộp Thách thức và Việc giao**: gõ một câu hỏi vào đồ thị ("nếu mất khách lớn nhất thì sao"), hoặc giao việc kèm người nhận và hạn. Xuất `.md` (theo quyết định bỏ Zalo ngày 19/10/2026).
- **Lớp CEO Memory**: ghi đè số, ghi chú, quyết định đã chốt. Hiện chip "Số của anh/chị" cạnh số bị ghi đè, có nút khôi phục.

Điều hướng: thanh bên trái 5 mục. Không lặp trên thanh trên. Số `7` chỉ còn là số Sheet bên trong không gian 4.

## 3. Lõi dữ liệu: `Universal Core Domain Schema`

Đặt tại `packages/data-provider/src/ceo/aop.ts` (file mới, export lại trong `ceo.ts`), dùng Zod 3.22 như phần còn lại. Mọi tiền là `z.number().int()` đơn vị đồng. Mọi tỷ lệ là số thực 0 đến 1.

### 3.1 Năm bất biến (invariant)

| # | Bất biến | Ý nghĩa | Kiểm bằng |
|---|---|---|---|
| I1 | Tiền một lần khác tiền hằng năm, và có đúng 12 tháng tiền mặt | Mọi dòng tiền là `CashEvent` có `kind` | Test: tổng 12 tháng bằng dòng tiền năm; không `CashEvent` nào thiếu `kind` |
| I2 | Kinh tế đơn vị và chẩn đoán rò rỉ | Mỗi đơn vị bán ra có giá, giá vốn, biên, chi phí phục vụ | Test: biên = giá - giá vốn - phục vụ |
| I3 | Tăng trưởng thị trường | ICP và anti-persona, đề nghị giá trị, phễu, giữ chân | Test: phễu nhân đúng tỷ lệ; giữ chân trong [0,1] |
| I4 | Chuỗi động cơ AOP | Catalog, cầu nối tăng trưởng, đường nhiều năm dưới trần năng lực 3 kịch bản, bài học 6P và lịch 12 tháng, ngân sách hoạt động và nhân sự, P&L và tiền mặt, AOP đóng băng so với thực tế và dự báo cuốn chiếu, cặp R&O và 5 ngưỡng | Test: cầu nối khớp tổng; P&L khớp tiền mặt |
| I5 | CEO ghi đè, giao việc, trí nhớ | Mọi sửa đổi có dấu vết | Test: ghi đè rồi tải lại vẫn còn; hủy ghi đè trả về số gốc |

### 3.2 Schema (TypeScript và Zod)

```ts
import { z } from 'zod';

export const Dong = z.number().int();            // tiền, đồng nguyên
export const Ratio = z.number().min(0).max(1);   // tỷ lệ
export const NodeId = z.string().regex(/^[a-z][a-z0-9_.]*$/);

export const ARCHETYPES = [
  'manufacturing_b2b',   // sản xuất B2B
  'trade_retail',        // thương mại, bán lẻ, phân phối, e-com
  'service_education',   // dịch vụ, giáo dục, phòng khám, chuỗi cơ sở
  'project_agency',      // dự án, agency, xây lắp
  'saas',                // thuê bao, phần mềm
] as const;
export const Archetype = z.enum(ARCHETYPES);

/** Tiền mặt: một lần hay hằng năm (I1). */
export const CashEvent = z.object({
  id: z.string(),
  month: z.number().int().min(1).max(12),
  amount: Dong,                                   // + vào, - ra
  kind: z.enum(['one_off', 'recurring']),
  category: z.enum([
    'operating', 'working_capital', 'capex', 'financing', 'tax', 'deferred_revenue_in',
  ]),
  label: z.string(),
  sourceNode: NodeId,
});

/** Đơn vị bán ra: tên và công thức do ngành quyết định (I2). */
export const SellableItem = z.object({
  id: z.string(),                                 // 'M01'
  name: z.string(),
  group: z.string(),                              // nhóm hàng, gói, dòng dịch vụ
  unitLabel: z.string(),                          // 'triệu thùng' | 'học viên' | 'dự án' | 'thuê bao'
  isNew: z.boolean(),                             // thuộc cầu nối "Ngách mới"
  base:  z.object({ volume: z.number(), price: Dong, unitCost: Dong }),
  plan:  z.object({ volume: z.number(), price: Dong, unitCost: Dong }),
  seasonShare: z.array(Ratio).length(4),          // tỷ lệ theo quý, tổng 1
  serviceCostPerUnit: Dong.default(0),
});

/** Tăng trưởng thị trường (I3). */
export const MarketModel = z.object({
  icp: z.array(z.object({ id: z.string(), name: z.string(), size: z.number(), fit: Ratio })),
  antiPersona: z.array(z.object({ id: z.string(), name: z.string(), reason: z.string() })),
  offer: z.array(z.object({ id: z.string(), name: z.string(), itemIds: z.array(z.string()) })),
  funnel: z.array(z.object({ stage: z.string(), count: z.number(), conv: Ratio })),
  retention: z.object({ periodMonths: z.number().int(), rate: Ratio }),
});

/** Ràng buộc năng lực: tên và đơn vị do ngành định (I4, xử lý F8). */
export const CapacityModel = z.object({
  resourceName: z.string(),                       // 'giờ máy' | 'ghế lớp' | 'giờ billable' | 'lượt gọi API'
  unitLabel: z.string(),
  ceilingPerPeriod: z.number(),                   // trần mỗi tháng
  usagePerUnit: z.record(z.string(), z.number()), // itemId -> tài nguyên tiêu tốn mỗi đơn vị
  expandOptions: z.array(z.object({
    id: z.string(), name: z.string(), addCeiling: z.number(),
    capex: Dong, leadMonths: z.number().int(),
  })),
});

/** Giả định có tên: thay mọi hằng số gõ cứng (F13). */
export const Assumption = z.object({
  id: NodeId,                                     // 'dso_days'
  label: z.string(),
  unit: z.string(),
  value: z.number(),
  min: z.number().optional(), max: z.number().optional(),
  source: z.enum(['import', 'ceo', 'preset', 'derived']),
  note: z.string().optional(),
});

export const Scenario = z.object({
  id: z.enum(['conservative', 'base', 'stretch', 'custom']),
  label: z.string(),
  overrides: z.record(NodeId, z.number()),        // chỉ ghi đè giả định, không hệ số doanh thu
});

export const RiskOpp = z.object({
  id: z.string(),
  kind: z.enum(['risk', 'opportunity']),
  title: z.string(),
  pairId: z.string().optional(),                  // cặp R&O
  probability: Ratio,
  effect: z.object({ nodeId: NodeId, delta: z.number(), mode: z.enum(['add', 'mul']) }),
  on: z.boolean(),                                // bật tắt là đầu vào đồ thị (F1)
});

export const Threshold = z.object({
  id: z.string(), label: z.string(),
  nodeId: NodeId, op: z.enum(['>=', '<=']), limit: z.number(), unit: z.string(),
});

export const CeoOverride = z.object({
  nodeId: NodeId, value: z.number(),
  by: z.string(), at: z.string().datetime(), reason: z.string().optional(),
});

export const CeoTask = z.object({
  id: z.string(), title: z.string(),
  assignee: z.string(), due: z.string(),
  fromNode: NodeId.optional(),
  status: z.enum(['open', 'accepted', 'done']),   // CEO đánh dấu "đã nhận" thay Zalo
});

export const CeoMemory = z.object({
  overrides: z.array(CeoOverride),
  decisions: z.array(z.object({ id: z.string(), at: z.string().datetime(), text: z.string(), snapshotHash: z.string() })),
  notes: z.array(z.object({ id: z.string(), nodeId: NodeId.optional(), text: z.string() })),
  tasks: z.array(CeoTask),
});

export const Company = z.object({
  id: z.string(), name: z.string(),
  archetype: Archetype,
  asOf: z.string().date(),                        // đồng hồ mô phỏng (F12)
  isDemo: z.boolean(),
  fiscalYear: z.number().int(),
  items: z.array(SellableItem),
  market: MarketModel,
  capacity: CapacityModel,
  assumptions: z.array(Assumption),
  scenarios: z.array(Scenario),
  riskOpps: z.array(RiskOpp),
  thresholds: z.array(Threshold).length(5),
  memory: CeoMemory,
});
```

### 3.3 Cầu nối tăng trưởng: ba kiểu, chọn theo archetype (F16)

| Kiểu | Dùng cho | Công thức, đều khép kín tổng |
|---|---|---|
| `pvm` | sản xuất, thương mại, dịch vụ theo gói | ΔDT = ΔGiá + ΔSản lượng + ΔCơ cấu + ΔNgách mới. Công thức đúng như v10 và đã kiểm: `dPrice=(p1-p0)*v1s`, `dVol=(V1-V0)*s0*p0` cộng với `dMix=(s1-s0)*V1*(p0-pbar0)`, `dNpd` = doanh thu dòng mới |
| `mrr` | SaaS | ΔMRR = Mới + Mở rộng - Giảm gói - Rời |
| `milestone` | dự án, agency | ΔDT = Hợp đồng mới + Thay đổi phạm vi + Trượt tiến độ + Giờ billable thêm |

## 4. Đồ thị tính toán nhân quả duy nhất (`Single Causal Calculation DAG`)

Xử lý F1, F2, F3, F4, F11, F13.

### 4.1 Mô hình

- Mỗi nút: `{ id, deps[], compute(inputs) => number, unit, label, explain(inputs) => string }`.
- Đồ thị là DAG. Tính theo thứ tự topo, nhớ kết quả, chỉ tính lại nút bẩn.
- Phần tử bẩn khi: giả định đổi, kịch bản đổi, CEO ghi đè, R&O bật tắt, dữ liệu nạp mới.
- Mọi component UI lấy số bằng `useNode(id)`. Không component nào tự tính.
- Số hiển thị là kết quả `fmt(node)`. Câu giải thích là `node.explain()` (mẫu chuỗi lấy số từ các nút, không nhúng số gõ cứng).

### 4.2 Tầng nút (thứ tự phụ thuộc)

```
T0 giả định (assumptions) + kịch bản + ghi đè CEO + R&O on/off
 └─ T1 sản lượng và giá theo mặt hàng: item.<id>.volume, .price, .unitCost
     └─ T2 cầu nối tăng trưởng: bridge.price, .volume, .mix, .newItem, .total, bridge.revenue
         └─ T3 năng lực: capacity.used.<month>, capacity.util, capacity.breach
             │   (nếu breach: sản lượng bị chặn ở trần, phần dư thành nút "cần mở rộng")
             └─ T4 ngân sách hoạt động và nhân sự: budget.<activity>, headcount.<dept>
                 └─ T5 P&L: pl.revenue, pl.cogs, pl.gross, pl.opex, pl.ebit, pl.interest, pl.tax, pl.net
                     └─ T6 tiền mặt 12 tháng: cash.month.<1..12>, cash.min, cash.runwayMonths,
                     │      cash.oneOff, cash.recurring, cash.netAnnual
                     └─ T7 ngưỡng và R&O: thr.<id>.value, thr.<id>.ok, risk.net
                         └─ T8 quyết định: decision.<id> (đề xuất đã tính lại)
```

### 4.3 Quy tắc tính lại hai chiều

Hai chiều nghĩa là CEO nhập ở chỗ nào cũng dội về đúng nút:

1. **Xuôi**: đổi giả định, kịch bản, ghi đè, R&O. Mọi nút phía sau đổi.
2. **Ngược (goal seek)**: CEO nhập mục tiêu ở nút kết quả (ví dụ "lãi ròng 20 tỷ", "tiền mặt thấp nhất 3 tháng"). Hệ thống tìm giá trị giả định thỏa mục tiêu (bisection trên giả định có `min` `max`), hiển thị "cần kéo X từ a lên b". Ghi lại là `CeoOverride` kiểu `goal`. Nếu vô nghiệm thì báo rõ ràng, không tự bịa.
3. **Ghi đè nút trung gian**: CEO sửa trực tiếp một ô (ví dụ sản lượng M03). Nút bị khóa ở giá trị đó, các nút phụ thuộc phía sau tính lại. Các nút phía trước không đổi. Hiển thị chip "Số của anh/chị".
4. **Cấm**: không nút nào đọc ngang hàng từ nút cùng tầng có vòng. Bắt vòng khi dựng đồ thị (test `no-cycle`).
5. **Thông báo thay đổi**: mỗi lần tính lại ghi `delta` các nút chính vào panel "Điều gì vừa đổi" (xem mục 6.4).

### 4.4 Quy ước đảm bảo "một con số"

| Chỉ tiêu | Nút duy nhất | Nơi hiển thị (tất cả đọc nút này) |
|---|---|---|
| Doanh thu năm | `pl.revenue` | Hôm nay, AOP Sheet 1, 2, 6, huy hiệu kịch bản |
| Lãi tiền mặt thêm mỗi năm | `cash.netAnnualDelta` | Hôm nay, AOP Sheet 6, mọi caption |
| Tiền mặt đủ chi thấp nhất | `cash.runwayMonths` | Hôm nay, Sheet 6B, ngưỡng 1 |
| Doanh thu theo quý | `bridge.revenue.q` | Sheet 1, 6A, 6B |
| Rủi ro ròng | `risk.net` | Sheet 7, Hôm nay, ngưỡng |
| Sản lượng | `item.<id>.volume` | Sheet 1, 3, 4, 6A |

CI có test `single-source`: quét thư mục `client/src/components/Ceo` và fail nếu thấy literal số liệu doanh nghiệp (mục 11.3).

### 4.5 Công thức tiền mặt chuẩn

```
cash.netAnnual = pl.net
               + khấu_hao
               - Δvốn_lưu_động          (phải thu + tồn kho + WIP - phải trả - doanh thu hoãn ghi nhận)
               - capex.one_off
cash.oneOff    = Σ CashEvent(kind='one_off')
cash.recurring = Σ CashEvent(kind='recurring')
```

Doanh thu hoãn ghi nhận (học phí thu trước, thuê bao năm) là `CashEvent(category='deferred_revenue_in')`: tiền vào tháng thu, doanh thu ghi nhận theo kỳ phục vụ. Cùng cơ chế cho tồn kho (bán lẻ) và WIP (dự án). Đây là nút lõi, không phải riêng một ngành (xử lý F7).

Thuế và lãi vay là hàm của lợi nhuận: `pl.tax = max(0, ebit - interest) * taxRate`, `pl.interest = debt * rate`. Không còn số điền tay (xử lý F11).

## 5. Bộ chuyển đổi loại hình: `BusinessArchetypeAdapter`

### 5.1 Hợp đồng

```ts
export const ArchetypeAdapter = z.object({
  archetype: Archetype,
  vocabulary: z.object({                    // ≤ 8 từ ngành, không thuật ngữ tư vấn (F20)
    outputUnit: z.string(), customer: z.string(), order: z.string(),
    capacityName: z.string(), costOfSales: z.string(),
  }),
  bridgeKind: z.enum(['pvm', 'mrr', 'milestone']),
  capacityTemplate: CapacityModel.omit({ expandOptions: true }),
  cogsLines: z.array(z.object({ id: z.string(), label: z.string(), driver: z.string() })),
  workingCapitalTrap: z.enum(['receivable', 'inventory', 'deferred_revenue_in', 'wip', 'prepaid_subscription']),
  growthVariables: z.array(NodeId),         // thanh trượt mặc định của "Ngách mới" và tăng trưởng
  defaultThresholds: z.array(Threshold).length(5),
  departments: z.array(z.string()),
  activityCatalog: z.array(z.object({ id: z.string(), label: z.string(), capex: z.boolean() })),
});
```

Adapter chỉ chứa dữ liệu. Không có hàm. Mọi công thức nằm ở lõi (mục 4), adapter chỉ chọn nhánh và đặt tên.

### 5.2 Bảng ánh xạ 5 archetype

| | Sản xuất B2B | Thương mại, bán lẻ | Dịch vụ, giáo dục | Dự án, agency | SaaS |
|---|---|---|---|---|---|
| Đơn vị đầu ra | thùng, lô | đơn, giỏ hàng | học viên, lượt khám, gói | dự án, mốc nghiệm thu | thuê bao, tài khoản |
| Nút thắt năng lực | giờ máy | sức chứa kho, giờ cửa hàng | ghế lớp, giờ giảng viên | giờ billable | hạ tầng, ca hỗ trợ |
| Giá vốn chính | nguyên liệu (giấy cuộn 65 đến 70% DT) | giá vốn hàng, phí sàn, vận chuyển | lương giảng viên, thuê cơ sở | nhân sự dự án, thầu phụ | hạ tầng, API AI, hỗ trợ |
| Bẫy vốn lưu động | phải thu đại lý | tồn kho chết (DIO) | học phí thu trước chưa ghi nhận | tiền kẹt ở mốc nghiệm thu, WIP | doanh thu hoãn từ gói năm |
| Cầu nối tăng trưởng | `pvm` | `pvm` + kênh | `pvm` + học tiếp | `milestone` | `mrr` |
| Biến tăng trưởng mặc định | ngách mới, giá, giỏ hàng | số điểm bán, giỏ hàng, tỷ lệ hoàn | lớp mới, tỷ lệ lấp đầy, tỷ lệ học tiếp | tỷ lệ thắng thầu, giá trị hợp đồng | thuê bao mới, churn, mở rộng |
| 5 ngưỡng mặc định | tiền mặt ≥ 2 tháng; nợ quá hạn ≤ 8%; tỷ lệ đổi khuôn ≤ 12%; 1 khách ≤ 25% DT; dòng tiền ròng > 0 | tiền mặt ≥ 2 tháng; tồn kho chết ≤ 8%; hoàn đơn ≤ 6%; 1 kênh ≤ 40% DT; dòng tiền ròng > 0 | tiền mặt ≥ 3 tháng; lấp đầy lớp ≥ 70%; học tiếp ≥ 60%; doanh thu hoãn ≤ 40% tiền mặt; dòng tiền ròng > 0 | tiền mặt ≥ 3 tháng; sử dụng giờ billable ≥ 70%; trượt phạm vi ≤ 10%; 1 khách ≤ 30% DT; dòng tiền ròng > 0 | tiền mặt ≥ 6 tháng; churn tháng ≤ 3%; hoàn vốn CAC ≤ 14 tháng; NRR ≥ 100%; dòng tiền ròng > 0 |
| Phòng ban mặc định | Kinh doanh, Kỹ thuật mẫu, Sản xuất, Mua hàng và Kho, Tài chính | Mua hàng, Kho, Vận hành cửa hàng, Marketing, Tài chính | Tuyển sinh, Học thuật, Vận hành cơ sở, Marketing, Tài chính | Bán hàng, Thực hiện dự án, Thiết kế, Điều phối, Tài chính | Sản phẩm, Kỹ thuật, Bán hàng, Thành công khách hàng, Tài chính |

### 5.3 JSON mẫu cho 3 archetype tiêu biểu

Dịch vụ, giáo dục (trung tâm Anh ngữ, học phí thu trước):

```json
{
  "archetype": "service_education",
  "vocabulary": { "outputUnit": "học viên", "customer": "phụ huynh", "order": "ghi danh",
                  "capacityName": "ghế lớp", "costOfSales": "chi phí giảng dạy" },
  "bridgeKind": "pvm",
  "capacityTemplate": { "resourceName": "ghế lớp", "unitLabel": "ghế", "ceilingPerPeriod": 480,
                        "usagePerUnit": { "course_basic": 1, "course_ielts": 1 } },
  "cogsLines": [ { "id": "teacher", "label": "Lương giảng viên", "driver": "giờ dạy" },
                 { "id": "rent", "label": "Thuê cơ sở", "driver": "tháng" } ],
  "workingCapitalTrap": "deferred_revenue_in",
  "growthVariables": ["market.newClasses", "capacity.fillRate", "retention.renewRate"],
  "defaultThresholds": [
    { "id": "t1", "label": "Tiền mặt đủ chi", "nodeId": "cash.runwayMonths", "op": ">=", "limit": 3, "unit": "tháng" },
    { "id": "t2", "label": "Lấp đầy lớp", "nodeId": "capacity.fillRate", "op": ">=", "limit": 0.7, "unit": "%" },
    { "id": "t3", "label": "Học tiếp", "nodeId": "retention.renewRate", "op": ">=", "limit": 0.6, "unit": "%" },
    { "id": "t4", "label": "Doanh thu hoãn trên tiền mặt", "nodeId": "wc.deferredShareOfCash", "op": "<=", "limit": 0.4, "unit": "%" },
    { "id": "t5", "label": "Dòng tiền ròng năm", "nodeId": "cash.netAnnual", "op": ">=", "limit": 1, "unit": "đồng" }
  ],
  "departments": ["Tuyển sinh", "Học thuật", "Vận hành cơ sở", "Marketing", "Tài chính"],
  "activityCatalog": [ { "id": "open_class", "label": "Mở lớp mới", "capex": false },
                       { "id": "new_branch", "label": "Cơ sở mới", "capex": true } ]
}
```

Điểm của ví dụ này: nút `wc.deferredShareOfCash` cho biết phần tiền mặt trong két thực ra là học phí chưa ghi nhận. P&L báo lãi nhỏ nhưng két dày, nút này cảnh báo "đừng tiêu phần tiền thu trước".

SaaS:

```json
{
  "archetype": "saas",
  "vocabulary": { "outputUnit": "thuê bao", "customer": "khách", "order": "đăng ký",
                  "capacityName": "hạ tầng", "costOfSales": "chi phí vận hành dịch vụ" },
  "bridgeKind": "mrr",
  "capacityTemplate": { "resourceName": "hạ tầng", "unitLabel": "đơn vị tải", "ceilingPerPeriod": 100000,
                        "usagePerUnit": { "plan_pro": 3, "plan_team": 12 } },
  "cogsLines": [ { "id": "infra", "label": "Hạ tầng", "driver": "đơn vị tải" },
                 { "id": "ai", "label": "Chi phí AI", "driver": "lượt gọi" },
                 { "id": "support", "label": "Hỗ trợ khách", "driver": "ca" } ],
  "workingCapitalTrap": "prepaid_subscription",
  "growthVariables": ["funnel.trialToPaid", "retention.monthlyChurn", "expansion.upsellRate"],
  "defaultThresholds": [
    { "id": "t1", "label": "Tiền mặt đủ chi", "nodeId": "cash.runwayMonths", "op": ">=", "limit": 6, "unit": "tháng" },
    { "id": "t2", "label": "Rời bỏ hằng tháng", "nodeId": "retention.monthlyChurn", "op": "<=", "limit": 0.03, "unit": "%" },
    { "id": "t3", "label": "Hoàn vốn chi phí mua khách", "nodeId": "unit.cacPaybackMonths", "op": "<=", "limit": 14, "unit": "tháng" },
    { "id": "t4", "label": "Doanh thu giữ lại sau mở rộng", "nodeId": "unit.nrr", "op": ">=", "limit": 1.0, "unit": "x" },
    { "id": "t5", "label": "Dòng tiền ròng năm", "nodeId": "cash.netAnnual", "op": ">=", "limit": 1, "unit": "đồng" }
  ],
  "departments": ["Sản phẩm", "Kỹ thuật", "Bán hàng", "Thành công khách hàng", "Tài chính"],
  "activityCatalog": [ { "id": "paid_ads", "label": "Quảng cáo trả tiền", "capex": false } ]
}
```

Dự án, agency:

```json
{
  "archetype": "project_agency",
  "vocabulary": { "outputUnit": "dự án", "customer": "khách hàng", "order": "hợp đồng",
                  "capacityName": "giờ billable", "costOfSales": "chi phí thực hiện" },
  "bridgeKind": "milestone",
  "capacityTemplate": { "resourceName": "giờ billable", "unitLabel": "giờ", "ceilingPerPeriod": 3200,
                        "usagePerUnit": { "project_std": 400 } },
  "cogsLines": [ { "id": "staff", "label": "Nhân sự dự án", "driver": "giờ" },
                 { "id": "sub", "label": "Thầu phụ", "driver": "hợp đồng" } ],
  "workingCapitalTrap": "wip",
  "growthVariables": ["funnel.winRate", "project.avgValue", "project.scopeCreepPct"],
  "defaultThresholds": [
    { "id": "t1", "label": "Tiền mặt đủ chi", "nodeId": "cash.runwayMonths", "op": ">=", "limit": 3, "unit": "tháng" },
    { "id": "t2", "label": "Sử dụng giờ billable", "nodeId": "capacity.util", "op": ">=", "limit": 0.7, "unit": "%" },
    { "id": "t3", "label": "Trượt phạm vi", "nodeId": "project.scopeCreepPct", "op": "<=", "limit": 0.1, "unit": "%" },
    { "id": "t4", "label": "Một khách trên doanh thu", "nodeId": "conc.topClient", "op": "<=", "limit": 0.3, "unit": "%" },
    { "id": "t5", "label": "Dòng tiền ròng năm", "nodeId": "cash.netAnnual", "op": ">=", "limit": 1, "unit": "đồng" }
  ],
  "departments": ["Bán hàng", "Thực hiện dự án", "Thiết kế", "Điều phối", "Tài chính"],
  "activityCatalog": [ { "id": "pitch", "label": "Đấu thầu và đề xuất", "capex": false } ]
}
```

Sản xuất B2B (Phú An) và bán lẻ có cùng khung. Bản đầy đủ của hai cấu hình này nằm trong Preset Pack (mục 7).

### 5.4 Ánh xạ vào mã hiện có

| Hiện có | Việc cần làm |
|---|---|
| `CEO_INDUSTRIES` (3 giá trị) trong `packages/data-provider/src/ceo.ts` | Giữ để tương thích. Thêm `ARCHETYPES` (5). Hàm `industryToArchetype()`: `manufacturing` → `manufacturing_b2b`, `retail_fnb` → `trade_retail`, `services` → `service_education` hoặc `project_agency` (hỏi thêm một câu ở onboarding) |
| `CeoDomainKey` (8 giá trị) trong `packages/api/src/ceo/advisor/domain.ts` | Giữ làm lớp lời khuyên (từ vựng, bẫy ngành). Thêm bảng `domainToArchetype`: logistics, wholesale → `trade_retail`; b2b_services, construction → `project_agency`; education, healthcare → `service_education` |
| `inferOnboardIndustry` trong `onboard.ts` | Mở rộng để trả về `Archetype`; giữ trả về `industry` cũ cho tương thích |

## 6. Hành vi giao diện

### 6.1 Chỉ một bộ định dạng

Một hàm `fmtMoney(dong, {unit:'ty'|'trieu'|'dong'})`, một hàm `fmtMonths`, một hàm `fmtPct`. Cấm `toFixed` rải rác. Một đơn vị tiền ở lõi (đồng), hiển thị tỷ khi ≥ 10^9 (F19).

### 6.2 Câu giải thích sinh từ nút

Mỗi thẻ và dòng chú giải gọi `node.explain()`. Ví dụ `bridge.volume.explain`: nếu giá trị âm ghi "Sản lượng hàng cũ giảm {x} tỷ vì {lý do từ nút}", nếu dương ghi "Sản lượng hàng cũ tăng {x} tỷ". Không có đoạn văn tĩnh chứa số (F4).

### 6.3 Mọi con số bấm xem được

Bấm số → ngăn bên phải hiện: công thức, các nút đầu vào (kèm giá trị), nguồn (import, CEO, mẫu), nút "Ghi đè", nút "Giao việc". Mỗi số trả lời được "số này từ đâu".

### 6.4 Điều gì vừa đổi

Mỗi thao tác (kéo giả định, đổi kịch bản, bật R&O) mở panel nhỏ: 3 chỉ tiêu đổi nhiều nhất, trước và sau, và việc có vi phạm ngưỡng nào không. Thay cho cảm giác "kéo thanh trượt mà chỗ khác không nhúc nhích" của v10.

### 6.5 Trạng thái dữ liệu

Ba nhãn: **Dữ liệu mẫu** (preset, chưa nạp thật), **Đã nạp** (có chứng từ), **Số của anh/chị** (ghi đè). Không hiện "Thực" cho kỳ chưa đến (F12). Thanh trên ghi `asOf`.

### 6.6 Xuất

Xuất từ dữ liệu có kiểu: TSV, CSV, và `.md` cho thẻ giao việc. Không đọc `innerText` (F17).

## 7. Sổ AOP: 7 Sheet là các lát cắt của đồ thị

Mỗi Sheet là một bảng đọc nút. Không chứa số riêng.

| Sheet | Nút nguồn | Ghi chú |
|---|---|---|
| 1 Danh mục | `item.*` | Cột và tên lấy từ `vocabulary` |
| 2 Cầu nối tăng trưởng | `bridge.*` | Tên "PVM" chỉ hiện cho `bridgeKind='pvm'`. Gọi tên theo từ điển: "Do giá", "Do số lượng", "Do cơ cấu", "Do ngách mới" |
| 3 Lộ trình nhiều năm | `path.*`, `capacity.*` | 3 kịch bản đều chạy thật qua đồ thị. Trần năng lực chặn sản lượng. Cột "Cần mở rộng" khi `capacity.breach` |
| 4 Lịch 12 tháng và bài học 6P | `calendar.*` | Mỗi hoạt động gắn tháng, người, nút ảnh hưởng |
| 5 Ngân sách và nhân sự | `budget.*`, `headcount.*` | CAPEX tách khỏi chi hoạt động hằng năm (F10). Hai tổng khác nhau, hai dòng khác nhau |
| 6 Lãi lỗ và Tiền mặt | `pl.*`, `cash.*` | 6A kế hoạch đóng băng (AOP đã ký), 6B dự báo cuốn chiếu (thực đến `asOf` cộng ước tính) |
| 7 Rủi ro và Cơ hội | `risk.*`, `thr.*` | Bật tắt đổi P&L, tiền mặt, ngưỡng (F1). Một danh sách duy nhất, số lượng đúng với dữ liệu |

Quy tắc đóng băng: sau khi CEO bấm "Ký AOP", Sheet 6A khóa. Chỉ 6B đổi. Mỗi lần tính lại ghi chênh với 6A (`aop.variance`).

## 8. Onboarding và nạp dữ liệu trong 5 phút

Nâng PRD 7.10 (3 ngành, 12 câu, 45 phút) thành 5 archetype và 5 phút.

### 8.1 Luồng

1. **Chọn loại hình** (một màn, 5 thẻ có ví dụ): hoặc gõ "tôi bán gì, cho ai" để `inferOnboardIndustry` đề xuất.
2. **Đưa số liệu vào, hai đường song song, chọn một:**
   - **Tải file**: Excel, CSV, xuất MISA. Hệ thống ánh xạ cột (có bước xem trước, sửa ánh xạ).
   - **Nhập 8 số cốt lõi** qua chat hoặc biểu mẫu: doanh thu năm trước, biên gộp, chi phí cố định hằng tháng, tiền mặt hiện có, phải thu, tồn kho hoặc doanh thu hoãn, số nhân sự, đơn vị sản lượng năm. Đây là lớp nạp của `advisor/numbers.ts` (đã có).
3. **Sinh hồ sơ và 7 Sheet**: lấy Preset Pack của archetype, điền 8 số vào giả định, tính toàn đồ thị, mở không gian Hôm nay với nhãn "Dữ liệu mẫu cộng số của anh/chị".
4. **Giá trị đầu tiên trong 5 phút**: màn hình đầu tiên phải có một con số cụ thể ("Với số bạn nhập, tiền mặt đủ chi khoảng X tháng, rủi ro lớn nhất là Y") và một câu hỏi tiếp theo.

### 8.2 Bước nạp dữ liệu

```
upload/entry → parse → map columns → validate (Zod) → preview with 3 diffs
→ commit as DataBatch → recompute DAG → show "Điều gì vừa đổi"
```

`DataBatch` giữ nguồn, người nạp, thời điểm, số dòng. Mỗi nút có `provenance` trỏ về `DataBatch` hoặc `preset` hoặc `ceo`.

### 8.3 Preset Pack

Một Preset Pack là một file JSON kiểm bằng Zod gồm: adapter, danh mục mẫu, giả định mặc định, 3 kịch bản, danh sách R&O mẫu, hồ sơ thị trường mẫu.

| Gói | Archetype | Nguồn |
|---|---|---|
| **#1 Phú An** | `manufacturing_b2b` | Chuyển từ `MASTER_SKUS`, `RISKS_DATA`, `OPPS_DATA` và các bảng trong v10. Đây là gói đối chứng: kết quả đồ thị phải trùng PVM của v10 (kiểm khép kín cho 3 kịch bản) |
| **#2 Trung tâm Anh ngữ** | `service_education` | Ví dụ AOP của chị Thùy Anh: học phí thu trước, tỷ lệ lấp đầy, tỷ lệ học tiếp |
| **#3 Chuỗi bán lẻ** | `trade_retail` | Tồn kho, phí kênh, hoàn đơn |

Gói #4 (agency) và #5 (SaaS) làm ở pha sau, dùng cùng khung. Số liệu trong gói mẫu là dữ liệu mẫu có nhãn, không phải số của doanh nghiệp thật.

Vị trí file: `config/ceo-os/presets/{phu-an,english-center,retail-chain}.json`. Chuyển `config/ceo-os/seed-demo.js` thành một bộ đọc preset.

## 9. Kiến trúc thực tế và kế hoạch theo pha

### 9.1 Bản đồ thư mục

| Lớp | Đường dẫn | Việc |
|---|---|---|
| Schema Zod | `packages/data-provider/src/ceo/aop.ts` (mới), export từ `ceo.ts` | Mục 3.2 |
| Động cơ đồ thị (thuần TS, không I/O) | `packages/api/src/ceo/aop/` mới: `graph.ts`, `nodes/*.ts`, `bridge.ts` (3 kiểu), `capacity.ts`, `cash.ts`, `thresholds.ts`, `goalSeek.ts`, `explain.ts` | Mục 4. Dùng lại mẫu của `math/index.ts` (hàm thuần, có test) |
| Adapter và preset | `packages/api/src/ceo/aop/adapters/*.json`, `config/ceo-os/presets/*.json` | Mục 5, 8.3 |
| Nạp dữ liệu | `packages/api/src/ceo/aop/ingest/` (parse, mapCols, validate) | Mục 8.2. Dùng lại `advisor/numbers.ts`, `onboard.ts` |
| Mongoose | `packages/data-schemas/src/schema/ceo.ts`, `types/ceo.ts`, `models/ceo.ts`: thêm `CeoCompanyModel` (company), `CeoDataBatch`, `CeoMemory` | Lưu `Company` và `memory` |
| Route | `api/server/routes/ceo.js`: `POST /ceo/company`, `POST /ceo/company/:id/ingest`, `POST /ceo/company/:id/override`, `GET /ceo/company/:id/graph` | Owner REST theo `backend/tech-spec.md` |
| Client | `client/src/components/Ceo/aop/` mới: `useNode`, `GraphProvider`, `ScenarioBar`, `ChallengeBox`, `SheetView`, `DecisionView`. Dùng lại `viz/WaterfallBridgeCard`, `PaceSparkbars12M`, `plan/PlanVsActual` | Mục 2, 6 |
| Route client | `client/src/components/Ceo/paths.ts` `parseRoute`: thêm `/plan/today`, `/plan/growth`, `/plan/leaks`, `/plan/aop` (giữ `/chat`). Các tuyến cũ (`strategy`, `flows`, `week`, `org`, `library`) chuyển hướng hoặc nằm trong "Lịch sử và chi tiết" | Mục 2 |
| Deploy | Worker plus D1 ở `deploy/cloudflare`: động cơ đồ thị chạy được ở client để tính kịch bản tức thì, server chỉ lưu | Đồ thị thuần TS nên dùng chung hai nơi |

Quyết định kiến trúc: động cơ đồ thị là thư viện thuần, chạy cùng một mã ở client (tính tức thì khi kéo thanh trượt) và server (lưu, kiểm). Không có hai bản.

### 9.2 Các pha và tiêu chí nghiệm thu tự động

| Pha | Nội dung | Tiêu chí nghiệm thu (tự động) |
|---|---|---|
| **P1 Lõi và đối chứng Phú An** (1 đến 2 tuần) | `aop.ts` schema; động cơ đồ thị cho `bridgeKind='pvm'`; Preset #1 | (a) `test:packages:api`: PVM khép kín cho 3 kịch bản, dung sai 0 đồng; (b) kết quả khớp số v10 đã kiểm (doanh thu 212,05 / 242,00 / 268,04 tỷ làm tham chiếu); (c) `no-cycle` xanh; (d) mỗi chỉ tiêu ở mục 4.4 chỉ có một nút |
| **P2 Tiền mặt, năng lực, ngưỡng** (1 đến 2 tuần) | `cash.ts` (12 tháng, one_off/recurring), `capacity.ts`, 5 ngưỡng, R&O vào đồ thị, thuế và lãi vay tính | (a) tổng 12 tháng = dòng tiền năm; (b) kịch bản Bứt phá vượt trần năng lực → `capacity.breach` đúng và sản lượng bị chặn; (c) bật tắt mỗi R&O đổi P&L và ngưỡng, có test mỗi cái; (d) stress (DSO 46, giấy +15%, 3 khách, chi tháng 1): runway và ngưỡng khớp tham chiếu |
| **P3 Giao diện hợp nhất** (2 tuần) | 5 không gian, thanh Kịch bản, Hộp Thách thức, 2 góc nhìn, 7 Sheet đọc nút, panel "Điều gì vừa đổi" | (a) `test:client`: mỗi Sheet render từ nút, không literal; (b) test `single-source`: quét `client/src/components/Ceo`, fail khi thấy literal doanh nghiệp (ví dụ chuỗi `242`, `186.4`, "Phú An" ngoài preset); (c) Playwright: kéo `dso_days` ở Hôm nay thì ô Sheet 6 đổi cùng giá trị; đổi kịch bản thì cả 7 Sheet đổi; (d) mọi caption đi qua `explain()` |
| **P4 Nạp dữ liệu và lưu** (1 đến 2 tuần) | Upload Excel/CSV/MISA, nhập 8 số, `DataBatch`, `CeoMemory`, ghi đè, giao việc `.md` | (a) tải lại vẫn còn ghi đè và quyết định; (b) nạp file mẫu sai định dạng báo lỗi rõ, không nạp dở; (c) `provenance` có ở mọi nút; (d) 8 số vào → sinh được 7 Sheet trong dưới 5 giây (đo bằng test) |
| **P5 Đa ngành** (2 tuần) | Cầu nối `mrr` và `milestone`; adapter 5 archetype; Preset #2 (Anh ngữ), #3 (bán lẻ); onboarding 5 phút | (a) mỗi archetype có test khép kín cầu nối; (b) Preset #2 có `deferred_revenue_in` làm tiền vào trước doanh thu: kiểm ở cuối năm, `wc.deferredShareOfCash` đúng; (c) test mô phỏng onboarding: chọn archetype + 8 số → màn đầu có một con số và một câu hỏi tiếp (kiểm bằng Playwright, dưới 5 phút theo thời gian bước) |
| **P6 Khai tử spec cũ** (nửa tuần) | Mục 10 | `docs` không còn tham chiếu sống đến spec đã khai tử; `grep` thuật ngữ cấm (`ADR`, `RTO`, `SHA-256`, `ABB`, `SBB`, `KRI`, `VaR`) trong `client/` và `config/ceo-os/` trả 0 |

Không pha nào phụ thuộc vào việc "người xem thấy ổn". Mọi pha có lệnh kiểm.

## 10. Danh mục spec: giữ, hợp nhất, khai tử

| File | Quyết định |
|---|---|
| `2026-12-09-ceo-os-unified-master-spec-v1.md` (file này) | **Nguồn duy nhất** |
| `2026-12-09-cask-aop-webinar-distillation-and-sheets.md` | **Hợp nhất**: lõi (4 tầng, 7 bước, PVM) đã nằm ở mục 3, 4, 7. Giữ làm tài liệu tham khảo nghiệp vụ. Đã lệch số R&O với mã v10: lấy bộ dữ liệu preset làm chuẩn |
| `2026-12-08-ceo-os-frappe-v16-erm-flows-viz-design.md` | **Giữ phần token và viz**. Bỏ khái niệm ERM tư vấn |
| `2026-12-08-ceo-os-all-screens-script-openui-design.md`, `2026-12-08-script-openui-generative-workspace-distillation.md` | **Hợp nhất** vào mục 2 |
| `2026-12-08-sketched-ai-vip-pro-ui-distillation.md`, `2026-12-06-ceo-os-sbsc-apqc-sketchd-vip-design.md` | **Giữ** ý "giá trị đầu tiên trước 5 phút". **Khai tử** khung SBSC 5 tầng và APQC (SBSC còn trong enum cũ, giữ để tương thích, không phát triển thêm) |
| `2026-12-08-ceo-os-intent1-composer-design.md` | **Giữ** cho khung chat và nhập số |
| `2026-12-08-ceo-os-casecomp-strategy-dossier-outline.md` | **Giữ** làm mẫu xuất PDF, ngoài lõi |
| `2026-12-05-ceo-os-cascade-liveplan-refine-design.md` | **Khai tử** |
| `2026-12-08-ceo-os-enterprise-architecture-deep-theory-design.md`, `2026-12-08-ceo-os-ea-archify-integration-spec.md`, `2026-12-08-ea-bootcamp-4day-process-distillation.md` | **Khai tử** (thuật ngữ bị cấm, ngoài phạm vi CEO) |
| `2026-12-08-ceo-os-claude-handoff.md` | **Khai tử** |
| `2026-12-07-ceo-os-v2-independent-audit.md`, `2026-12-07-ceo-os-customer-mystery-shop-report.md`, `2026-12-08-ceo-os-5steps-report.md` | **Lưu trữ** (báo cáo, không phải spec) |
| `docs/ux-chat-artifact/audits/2026-12-09-independent-ceo-audit-v8.md` | **Giữ** làm danh sách luật văn phong |
| `docs/ux-chat-artifact/01-proposal.md`, `02-ia-and-content-contract.md`, `04-layout-and-component-spec.md` | **Thay** bằng mục 2, 6 (chỉ giữ token và hợp đồng tải file) |
| `docs/_product/prd.md` | **Giữ**, cập nhật mục 7.10 từ 3 mẫu ngành sang 5 archetype và 5 phút |
| `docs/backend/tech-spec.md` | **Giữ**, thêm mô-đun mục 9.1 |
| `docs/ux-chat-artifact/designs/ceo-os-board-v10.html` | **Prototype tham chiếu thị giác**, không phải cơ sở logic. Mọi số trong đó chỉ dùng làm tham chiếu khép kín cho Preset #1 |

Khi pha P6 xong, các file "khai tử" chuyển vào `docs/_archive/` kèm một dòng đầu trỏ về spec này.

## 11. Việc cần chủ sản phẩm duyệt trước khi code

1. **Năm archetype** (mục 3.2) thay cho 3 ngành và 8 domain. Giữ hai danh sách cũ làm lớp tương thích. Đồng ý?
2. **Tiền lõi bằng đồng nguyên**, hiển thị tỷ. Có nghĩa là mọi số trong prototype v10 (đơn vị tỷ, số thực) phải đổi khi chuyển vào Preset.
3. **Bỏ khung "7 câu hỏi + 7 Sheet"** của v10, thay bằng 5 không gian (mục 2). Màn 01 đến 07 sẽ gộp. Đồng ý?
4. **Chấp nhận kịch bản là tập giả định**, không còn hệ số doanh thu cố định 268 và 212. Hai con số 268 và 212 sẽ là kết quả của đồ thị (có thể lệch đôi chút), hoặc cần đặt lại giả định để ra đúng. Chọn hướng nào?
5. **Thứ tự pha**: P1 và P2 làm trước (lõi và đối chứng Phú An). Chấp nhận ở P3 tạm thời giữ ngôn ngữ thiết kế v10.
6. **Ngưỡng mặc định của 4 archetype ngoài Phú An** (mục 5.2) là đề xuất của tôi. Cần chủ sản phẩm hoặc chuyên gia ngành xác nhận trước pha P5.
7. **Số bao nhiêu trong gói Preset #2 và #3** là số mẫu dựng từ ví dụ công khai. Cần người dùng thật hoặc dữ liệu thật để hiệu chỉnh trước khi gọi là "chuẩn ngành".
8. **Giữ prototype v10 làm tham chiếu**, không sửa thêm. Mọi thay đổi giao diện đi vào code thật.

## 12. Rủi ro của chính bản đặc tả này

- **Goal seek vô nghiệm hoặc nhiều nghiệm.** Giải pháp: chỉ cho goal seek trên giả định có `min` `max` và đơn điệu. Ngoài ra trả "không có nghiệm trong khoảng cho phép".
- **Cầu nối `mrr` và `milestone` chưa có số đối chứng như PVM.** PVM đã kiểm khép kín với v10, hai kiểu còn lại chỉ có kiểm khép kín về toán, chưa có số thật. Cần số thật từ một doanh nghiệp tương ứng trước khi tin cho quyết định.
- **Đồ thị chạy ở client nên số có thể lệch giữa client và server** nếu hai bản mã khác nhau. Giải pháp: một gói chung, và test so khớp bằng cùng đầu vào (golden test).
- **Điều chưa kiểm:** tôi chưa chạy mã thật của `ceo-os-v1-build` để xác nhận `math/index.ts` dùng lại được cho hàm tiền mặt và goal seek. Cần thử ở P1.
