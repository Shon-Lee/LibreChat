# CEO OS v1 — fix pass 2 (Gemini audit) and fix pass 1

Source: `review/chunk-1-tro-chuyen.md`, `chunk-2-ke-hoach-viec-tuan.md`,
`chunk-3-bo-may-tu-ho-so.md` (17 P1, 18 P2, 3 P3). Evidence PNGs are in
`docs/ux-chat-artifact/png/` (copied to `E:\CEO OS\docs\ux-chat-artifact\png-build\`), from
`npm run ceo:e2e` at 1440 and 390, plus overflow sweeps at 1366 and 1024.

**e2e result at this commit:** every step passes at 1440 and 390, including an F5 reload on
`/chat`, `/chat/:id?artifact`, `/plan`, `/plan/week`, `/plan/org`, `/plan/library` and the library
reader (8 reloads per viewport, never redirected to `/login`). There were 0 console errors and
0 horizontal overflow at 1440, 390, 1366 and 1024. e2e signs in as `e2e@ceo-os.local`, so the demo
owner stays clean.

## Root causes fixed first

| # | Root cause | Fix |
| - | ---------- | --- |
| R1 | The primary `#046296` button inherited the dark text colour from the `button` reset (2.7:1). | The `.cos` button reset is now `:where(button)`, so variant colours win. Primary text is white (AA). Disabled primary uses tokens, not opacity. |
| R2 | The demo advisor ignored the uploaded workbook's money and late-order lines. | `readFileFacts` reads cash, fixed cost (yearly ÷ 12), late-order % and gross profit ÷ revenue. These feed the company profile and `buildPlanDraft(facts)`, which drive runway, bottleneck, the on-time target and margin. |
| R3 | The revision banner said "Lập lại kế hoạch" with no numbers. | `planChangeNote(previous, next)` lists up to 3 target deltas, plus "và N đích khác" and "nút thắt tính lại". |
| R4 | Board, Bộ máy and the lean sidebar each computed load differently. | One `usePlanState` gives one `metrics`, loaded from the same plan series. Lean no longer double-counts routines already in weekly tasks. |
| R5 | Every e2e run wrote into the demo owner. | e2e uses its own owner (reset per viewport). `npm run ceo:demo` resets the demo owner to 3 conversations and plan v1/v2/v3. |
| R6 | The library listed every version and week copy as a separate card. | Plans group by series and weeks by week. Older versions sit under "Các bản trước (n)". Files are their own searchable kind. |
| R7 | An API crash left the dev backend dead, so refreshes got 502, then the auth refresh failed and sent users to `/login`. | `scripts/ceo/dev.mjs` supervises the API and mongod (restart with 1 s → 15 s backoff). With the API up, F5 holds on every route (e2e reload checks). |

## Fix pass 1

| Item | Fix | Evidence |
| ---- | --- | -------- |
| Demo polluted by e2e (~30 threads, plan v32) | Separate e2e owner. `npm run ceo:demo` rebuilds 3 conversations, plans v1 (old) / v2 (locked) / v3 (draft) and 10 tasks. It was run on the live app. | demo account at :3390 |
| "Chế độ mẫu" shown 2–3× | Only the header shows it. The plan toolbar shows a demo badge only on demo docs once AI is connected. The phone header uses the short "Bản mẫu". | `05-plan-year-1440`, `03-chat-plan-locked-390` |
| Function tiles truncated in the side panel | Tiles wrap (3 + 2) at panel widths and scroll sideways on phone. Numbers never get an ellipsis. | `02-chat-plan-draft-1440`, `09-evidence-file-1440` |

## Chunk 1 — Trò chuyện

| ID | Sev | Fix | Evidence |
| -- | --- | --- | -------- |
| C1-01 | P1 | R1: white text on primary, AA everywhere. | `01-chat-start-1440`, `07-plan-org-1440` |
| C1-02 | P1 | R2 + R3: the workbook moves cash (2.300 tr), fixed cost (420 tr/tháng), late rate 7,5% → runway ≈5 months, bottleneck and on-time target recalculated. Xem căn cứ lists only `doc.sourceFileIds` of that version. | `09-evidence-file-1440/390` |
| C1-03 | P1 | The runway banner says "Xem lại chi tiêu trước khi chốt" only on drafts; locked plans get the watch line "Theo dõi thu công nợ hằng tuần…". The lock toast clears after 4 s. | `03-chat-plan-locked-390`, `05-plan-year-1440` |
| C1-04 | P1 | One verb, "Chốt bản này", on every lock button, banner and advisor message. "Áp dụng thay đổi" is removed. | `02-chat-plan-draft-1440` |
| C1-05 | P1 | At ≥1201 px the history auto-collapses while the canvas is open. A toggle opens it as an overlay drawer. | `02-chat-plan-draft-1440`, `09-evidence-file-1440` |
| C1-06 | P2 | **Not done.** Voice input needs a speech service and a privacy decision (audio leaving the device). It is out of v1 scope; flagged for the owner. | — |
| C1-07 | P2 | The phone header keeps the full company name. The demo chip is short ("Bản mẫu"). The canvas duplicate is removed. There is no company switcher (single-company accounts in v1). | `01-chat-start-390`, `03-chat-plan-locked-390` |
| C1-08 | P2 | Toasts last 4 s. On phone they sit above the bottom bar and sticky footer (`bottom: 132px`). | `03-chat-plan-locked-390` |
| C1-09 | P2 | "Bản n" everywhere. "Đã có bản mới hơn" appears only when the doc is old. The week label reads "Tuần 30/11 – 06/12". The diff banner is numeric (R3). | `02-chat-plan-draft-1440`, `06-plan-week-1440` |
| C1-10 | P2 | The phone plan sheet starts with "← Quay lại chat". Export is a labelled "Gửi Zalo" with a send icon, not the network-share icon. | `02-chat-plan-draft-390`, `03-chat-plan-locked-390` |
| C1-11 | P2 | Monthly rows collapse into one row ("12 dòng theo tháng · tổng 18.500 triệu", expandable). The unit suffix is stripped from labels. The badge shows the real extension (XLSX). | `09-evidence-file-1440/390` |
| C1-12 | P2 | The duplicate "+ Mới" in the history header is removed. History has a search box (accent-insensitive) and a no-match row. | `01-chat-start-1440` |
| C1-13 | P3 | "Ước tính" is a neutral dashed chip and violet is gone. **Left stripes kept** on Nút thắt / Hướng đi / Không làm: they are the three-band header that colour-codes the bands, not alert styling (P3, owner call). | `05-plan-year-1440` |
| C1-14 | P3 | The file chip max width is `min(380px, 100%)`. | `08-chat-file-attached-1440` |

## Chunk 2 — Kế hoạch năm & Việc tuần này

| ID | Sev | Fix | Evidence |
| -- | --- | --- | -------- |
| C2-01 | P1 | R1. Duplicate accessible labels removed (new-chat and ask-advisor buttons have one name each). | `05-plan-year-1440` |
| C2-02 | P1 | The collapsed chip shows the lead target's milestone at the chip's last month: "Tháng 4-12 · Cả năm 20,9 tỷ". | `05-plan-year-1440` |
| C2-03 | P1 | Weekly tasks map to the matching function target (Finance #6–#8 → cash, margin, receivables). Each task shows "Kết quả nộp". | `06-plan-week-1440` |
| C2-04 | P1 | Phone `/plan/*` keeps the bottom nav (`.cos-main { min-height: 0 }`) and shows the company name in the top bar. | `05-plan-year-390`, `06-plan-week-390`, `07-plan-org-390` |
| C2-05 | P1 | Stale warning cleared after lock (C1-03). The overload count comes from one source (R4), so the summary and the tiles agree. | `05-plan-year-1440` |
| C2-06 | P1 | Sửa parses "600 nghìn"/"600k"/"0,6" and saves the exact value (no rounding to 1). "Xuất thẻ Zalo theo người" closes on Esc, the backdrop and a visible "Đóng". | `06-plan-week-1440` |
| C2-07 | P2 | Status sits inline after the role name, with a hairline divider between roles. Multi-person roles show per-person hours ("40g / 44g mỗi người", rounded to 0,5 g). | `05-plan-year-1440`, `07-plan-org-1440` |
| C2-08 | P2 | Tiles carry the target's noun under the number ("5 khách · Khách mới có đơn đầu tiên"). The disabled "Chốt tuần" has a visible inline reason, "Còn 9 việc đề xuất chưa chọn" (also its `aria-describedby`). **Week switcher not added:** v1 keeps only the current week. | `05-plan-year-1440`, `06-plan-week-1440` |
| C2-09 | P2 | Violet replaced by teal/terra tokens. | `05-plan-year-1440`, `06-plan-week-1440` |
| C2-10 | P2 | Phone filter pills form one horizontal scroll strip. The "Đã có việc tuần này" toast fires only after the explicit "Gợi ý việc tuần này" click. | `06-plan-week-390` |
| C2-11 | P2 | The NGƯỜI LÀM column is 185 px, and full role names fit. | `06-plan-week-1440` |
| C2-12 | P2 | Single demo badge (fix pass 1), "Bản n", and a send icon with "Gửi Zalo" for local export. | `05-plan-year-1440`, `06-plan-week-1440` |

## Chunk 3 — Bộ máy & Tủ hồ sơ

| ID | Sev | Fix | Evidence |
| -- | --- | --- | -------- |
| C3-01 | P1 | R1. | `07-plan-org-1440`, `10-library-390`, `12-library-reader-390` |
| C3-02 | P1 | R4: one metrics source for Kế hoạch năm, the lean sidebar and Bộ máy. Repetitive hours no longer double-count. The reader shows that version's own file facts. | `05-plan-year-1440`, `07-plan-org-1440`, `12-library-reader-390` |
| C3-03 | P1 | R6: one card per plan series and per week. Older versions sit under "Các bản trước (n)". | `10-library-390` |
| C3-04 | P1 | New `GET /companies/:id/files?q=` with accent- and separator-insensitive search. "bao cao kinh doanh" finds `bao-cao-kinh-doanh-2026.xlsx` (file card with "Dùng cho" and "Mở kế hoạch") plus the plan that cites it. | `11-library-search-file-390` |
| C3-05 | P1 | Same as C2-04 on every `/plan/*` tab, search and reader. | `07-plan-org-390`, `10-library-390`, `12-library-reader-390` |
| C3-06 | P1 | R7: the backend is supervised. F5/direct URL is verified on every route in e2e at both widths. | e2e log (8 reloads/viewport) |
| C3-07 | P2 | Fixed grid tracks (name · functions · 160 px meter · 150 px hours), so the 100% ticks align. "46 người" has its unit. Per-person hours for multi-person roles. | `07-plan-org-1440` |
| C3-08 | P2 | Roles within capacity collapse into "N vai trò trong sức chứa". The overlap list now starts above the fold at 1440. | `07-plan-org-1440` |
| C3-09 | P2 | Violet replaced by tokens on TỰ ĐỘNG HÓA and "Ước tính". | `07-plan-org-1440` |
| C3-10 | P2 | Added the "Tệp số liệu" type filter. A hairline divider separates the type pills from the status pills. Status pills hide for files. | `10-library-390`, `11-library-search-file-390` |
| C3-11 | P2 | Numeric diff (R3), "Bản n", week label, single demo badge, inline status in the right panel, and a labelled "Gửi Zalo" on phone. | `12-library-reader-390` |
| C3-12 | P3 | Inline status on phone Bộ máy. Library cards show "Căn cứ: N tệp" and drop the "Nguồn: Chế độ mẫu" line in demo mode. | `07-plan-org-390`, `10-library-390` |

## Not done, with reasons

- **C1-06 voice input:** this needs a speech-to-text provider and an owner decision on sending
  audio off the device.
- **C2-08 week switcher:** v1 stores only the current week's tasks. A switcher would only ever show
  one option.
- **C1-07 company switcher:** v1 accounts have one company.
- **C1-13 left stripes:** kept as the three-band header colour code (P3, owner call).

## Checks run

- `packages/api`: `npx jest src/ceo` (37 pass, including the 2 new demo.spec cases for file facts
  and revised targets); `tsc --noEmit` clean.
- `packages/data-schemas`: `npx jest src/methods/ceo.spec.ts` (8 pass, file search case added);
  `tsc --noEmit` clean.
- `packages/data-provider` and `client`: `tsc --noEmit` clean.
- `npm run ceo:e2e`: green at 1440/390, with sweeps at 1366/1024 (0 console errors, 0 overflow).
