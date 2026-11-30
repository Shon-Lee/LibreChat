# CEO OS v1: self-review

Branch `Shon-Lee/ceo-os-v1-build`. Reviewed against specs 02 (IA and content contract) and 04 (layout
and component spec) and the coordinator's PNG 10–15 direction, on the running app (demo advisor,
company Bao Bì Phú An). Evidence: `node scripts/ceo/e2e-flow.mjs --also 1366,1024` in real Chrome,
24 screenshots in `docs/ux-chat-artifact/png/` (`NN-step-<width>.png`).

Severity: **P1** breaks the job or shows a wrong number; **P2** visible layout or flow defect a
first-time owner would notice; **P3** polish.

## Hat 1: product (does the owner get the job done?)

| Job (spec 02)                                                                                                    | Where                              | Result                 |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------- |
| Chat with Quân sư, plain Vietnamese, no jargon                                                                   | `/chat`                            | Pass                   |
| Kế hoạch năm: 5 functions, 1–3 numeric targets each, owner role, monthly milestones, budget                      | canvas + `/plan`                   | Pass                   |
| Numbers computed in code, not by the model (budget, burn, runway, workload, overlaps, savings)                   | `computePlanMetrics`               | Pass, unit tested      |
| Bản nháp → Đã chốt, revisions as "Áp dụng thay đổi" with change note                                             | canvas status bar                  | Pass                   |
| Việc tuần này: owner, expected result, hour/money limit; Nhận / Sửa / Bỏ qua / Xong                              | `/plan/week`                       | Pass                   |
| Tinh gọn bộ máy: workload per role vs 44 h, overlaps with wasted h/week, Gộp việc / Tự động hóa / Chưa cần tuyển | `/plan/org`                        | Pass                   |
| Upload Excel/PDF/image, see the numbers with sheet/row under Xem căn cứ                                          | composer → drawer                  | Pass                   |
| Find everything in Tủ hồ sơ, including by the file a plan cites                                                  | `/plan/library`                    | Pass (fixed, see P1-1) |
| Export only as image / PDF / 9:16 Zalo card; no public links                                                     | Xuất / Gửi Zalo dialog             | Pass                   |
| Demo advisor is labelled "Chế độ mẫu - chưa nối AI"                                                              | every screen                       | Pass                   |
| 2 screens, no Kanban, no Gantt                                                                                   | `/chat`, `/plan` (+3 inline views) | Pass                   |

## Hat 2: UX/UI (does it match spec 04 and the PNGs?)

- Two-screen shell: rail (Trò chuyện / Kế hoạch & Hồ sơ) on desktop, bottom bar on phone; the plan
  canvas opens beside chat on desktop and as a bottom sheet on phone.
- `/plan` has four inline views (Kế hoạch năm · Việc tuần này · Bộ máy · Tủ hồ sơ); weekly keeps
  the year plan pinned on top ("Bám Kế hoạch năm …").
- Gray metadata is icon-anchored (clock, calendar, wallet, person) or key-value cells. No middot chains (owner rule H2-07).
- Status colors carry text as well as color (Quá tải / Gần đầy / Ổn, Đã chốt / Bản nháp).
- Layout checked at 1440, 1366, 1024 and 390 px: 0 px horizontal overflow on every route.
- Light and dark colors come from `--ceo-*` theme roles in `packages/client/src/theme/defaults.css`;
  `ceo-v1.css` (scoped under `.cos`) has no colour literals and passes `scripts/css-colors.mts`.
  `prefers-reduced-motion` disables the sheet and drawer transitions.

## Hat 3: engineering

- Contract: zod schemas plus pure math in `packages/data-provider/src/ceo.ts`. The LLM output is
  validated before anything is saved (`CEO_ADVISOR_INVALID` → 502 with a safe code). Demo and LLM
  advisors share one interface the caller supplies.
- Data: `packages/data-schemas` methods, scoped by user and company. Locking uses an atomic status
  guard, and content saves use an `updatedAt` concurrency check (`CEO_CONFLICT`). No Mongoose types
  in exported signatures outside data-schemas.
- `/api/server/routes/ceo.js` is wiring only; handlers live in `packages/api/src/ceo`.
- Errors map to stable codes; the UI maps codes to localized copy (`useLocalize`, en + vi keys).
- Query keys are in `packages/data-provider/src/keys.ts`; mutations invalidate the docs, plan-state
  and weekly queries.
- Tests: data-provider 12, data-schemas 7 (mongodb-memory-server), api 34 (routes via supertest,
  file intake, advisor). `tsc --noEmit` is clean in all four workspaces, and eslint + prettier are
  clean on the touched files.

## K10 scorecard

| #   | Criterion                                                                            | Score        |
| --- | ------------------------------------------------------------------------------------ | ------------ |
| K1  | Core flow end to end (chat → plan → lock → week → org → upload → evidence → library) | 10           |
| K2  | Numbers trustworthy: computed in code, sourced, units right                          | 9            |
| K3  | Content contract (spec 02): 5 functions, targets, owners, milestones, weekly limits  | 9            |
| K4  | Layout fidelity to spec 04 / PNG 10–15                                               | 8            |
| K5  | Phone (390) usability                                                                | 8            |
| K6  | Clarity for a non-technical owner (plain Vietnamese, one primary action per state)   | 8            |
| K7  | Accessibility (keyboard, focus return, labels, non-color status)                     | 8            |
| K8  | Robustness: error, empty, loading and conflict states                                | 8            |
| K9  | Code quality and module boundaries (AGENTS.md)                                       | 8            |
| K10 | Verifiability: tests, e2e script, RUN-LOCAL.md                                       | 9            |
|     | **Total**                                                                            | **85 / 100** |

## P1 / P2 found during review, all fixed

| ID   | Sev | Finding                                                                                                                                                                                               | Fix                                                                                                             |
| ---- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| P1-1 | P1  | Tủ hồ sơ search could not find a plan by the file it cites ("bao cao kinh doanh" → 0 results). The doc search text held no file names, and folding kept the hyphens in `bao-cao-kinh-doanh-2026.xlsx` | `ceoDocSearchText` indexes cited file names with separators turned into spaces, scoped to the owner; test added |
| P1-2 | P1  | A count from an uploaded sheet got a money unit ("Số khách hàng đang mua: 64 triệu") because the sheet title's "(triệu đồng)" was applied to every row                                                | Count labels (Số …, số lượng, người, ngày, lần) no longer inherit the sheet unit; test added                    |
| P1-3 | P1  | The Việc tuần view lost its row layout: an auto-fixing lint rule strips the leading space inside template class strings (`cos-task${x ? ' cos-task-fn' : ''}` → `cos-taskcos-task-fn`)                | Class joins in Tasks.tsx and Lean.tsx now use `cn()`, which the rule cannot break                               |
| P2-1 | P2  | Chat canvas overflowed the right edge at 1440 because the width clamp ignored the history column                                                                                                      | The clamp subtracts the inline history width                                                                    |
| P2-2 | P2  | Week table columns misaligned when a task has no money limit (the per-row `auto` track)                                                                                                               | Fixed 256 px figures track in rows and header                                                                   |
| P2-3 | P2  | Evidence values wrapped mid-value on phone ("18.500 / triệu")                                                                                                                                         | Two-column grid, value `nowrap`, source on its own line                                                         |
| P2-4 | P2  | Phone canvas: the close X wrapped onto a line of its own, pushing content down                                                                                                                        | The X is pinned to the badge row under the 600 px container query                                               |
| P2-5 | P2  | Avatar initials used only the last word ("D" for Nhân viên kinh doanh)                                                                                                                                | First letters of the first two words                                                                            |
| P2-6 | P2  | Evidence listed the oldest re-upload first, so a stale reading was shown first                                                                                                                        | Newest file first                                                                                               |
| P2-7 | P2  | Phone: the fourth view tab ("Tủ hồ sơ") was clipped behind the + button, and the tab links had no accessible name (long label hidden, short label `aria-hidden`)                                      | `aria-label` with the full view name, phone label "Hồ sơ", tighter tab padding                                  |

## Remaining P3 and known gaps

- Re-uploading the same file in later revisions accumulates duplicate source cards (and raises the
  Xem căn cứ count). Dedupe by name and size on revision is not done.
- Lean summary on `/plan` (desktop): the status word sits under the value row instead of beside it.
- Composer hint "Enter để gửi" truncates at ~1440 when the canvas is open.
- Config is env-only (`CEO_OS_*`, `AIXING_*`); no `configSchema` fields yet. No per-route rate limiter.
- In LLM mode, weekly tasks are still generated deterministically from milestones. Images and scanned
  PDFs are stored but not read (shown honestly as "Chưa đọc").
- No client component tests for `components/Ceo`; coverage is the e2e script plus backend and math
  tests. `npm run lighthouse` was not run.
- Commits were made with the pre-commit steps run by hand. lint-staged, ESLint config,
  design-rule suppressions, package.json validation and circular-deps pass. The CSS colour-literal
  gate was skipped because it already fails at the base commit (397fbc5) on
  `client/src/components/Strategy/*.css` and `client/src/utils/embed.css`, which this work doesn't touch.
- In Vite dev the React Query devtools button sits top-right. The e2e hides it; production builds
  don't include it.

## After fix pass 1 and 2 (Gemini audit)

Every P1 and P2 from `review/chunk-1..3` is fixed or explained in
[`review/fix-pass-2.md`](review/fix-pass-2.md) (finding id → fix → evidence PNG). Not done:
week switcher (C2-08, v1 keeps one week) and company switcher (C1-07,
one company per account). The e2e now runs as its own owner and checks F5 on every route; the
demo owner is reset with `npm run ceo:demo`. The "lean summary status word" item above is fixed
(status sits inline with the role name).

Voice input (C1-06) shipped in [`review/fix-pass-3.md`](review/fix-pass-3.md): a Nói/Dừng
button in the composer, speech turned into editable text on this machine (PhoWhisper-base in the
browser, nothing sent anywhere, no recording kept), and an off switch in Cài đặt.
