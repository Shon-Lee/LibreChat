# CEO OS v1: Full Context, 7-Stage EA Decision System & Archify Graph Engine Handoff for Claude

**Updated:** `2026-12-08`
**Primary Implementation Worktree:** `C:/Users/Lenovo/orca/workspaces/LibreChat/ceo-os-v1-build` (branch `Shon-Lee/ceo-os-v1-build`, Orca selector `identity:wt2:local:75ac340e-3797-4c12-8d81-a7e5ee6c10f2`)
**Specs & Skills Workspace:** `E:/CEO OS`
**Live 24/7 Cloudflare Edge URL:** `https://ceo-os.lebuibaoson-work.workers.dev`

---

## 1. Non-Negotiable Safety, Model & Language Rules

1. **Model & Tooling Guardrails (`AGENTS.md` + `pstack-models.md`):**
   - **HARD BAN ON FABLE:** Never pass `claude-fable-*` (`claude-fable-5-2`, `claude-fable-5-1`, `fable`).
   - Use **`claude-opus-5-5`** strictly for UX/UI design, Archify interactive consoles, responsive layout, and CSS craft.
   - Use **`claude-sonnet-5-5`** for lead coordination, backend/API, schemas, test suites, build scripts, and Cloudflare deployment.
   - Never invoke unofficial OAuth wrappers/proxies (`1devtool-*`, `openclaw`, `opencode`, `CLIProxy`, `Antigravity2API`).
2. **Plain Vietnamese Business Language (Zero Jargon & Zero Viz Emojis):**
   - **Banned acronyms** anywhere in UI copy, generated advisor/EA strings, `aria-label`, or `title`: `TOGAF`, `ADM`, `ABB`, `SBB`, `ARB`, `ADR`, `CAPEX`, `OPEX`, `TCO`, `ROI`, `SLA`, `POC`, `SBSC`, `APQC`, `COSO`, `SOX`, `ERM`, `KRI`, `KCI`, `RAROC`, `RCSA`, `TOWS`, `SWOT`, `TAM`, `SAM`, `SOM`, `OKR`, `KPI`.
   - **Banned Unicode emojis** inside visualization components (`client/src/components/Ceo/viz/**` and `client/src/components/Ceo/archify/**`): enforced by Jest regex `/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u`. Use Lucide icons or inline SVG sigils only.
   - **Zero placeholder numbers:** Never display `"Chưa tính"` or `"0 giờ/tuần"` (when `hoursSavedPerWeek === 0`, display the cash leak prevented or control gate locked instead).

---

## 2. Architecture & Module Map

### 2.1 Shared Contracts (`packages/data-provider/src/ceo.ts`)
- `ceoOperationalFlowSchema` (`CeoOperationalFlow`): steps, gaps, patches, incidents.
- `ceoStrategyDossierSchema` (`CeoStrategyDossier`): 6 Chapters + Appendices A-B-C + `ceoDossierShareActionSchema` (`get | enable | rotate | revoke`).
- `ceoEaSystemSchema` (`CeoEaSystem`): 7-Stage Enterprise Architecture Decision System:
  - `optimizationPriority`: `'cash_safety' | 'unit_cost' | 'delivery_speed' | 'stability' | 'customer_retention'`
  - `capabilities` (`CeoEaCapability[]`): Differentiating vs Commodity vs Exiting + Healthy/Friction/Leaking + `currentTools` -> `targetStandard` rationalization + `linkedFlowSlug`.
  - `principles` (`CeoEaPrinciple[]`): 5-10 actionable, testable guardrail rules (`name`, `rule`, `rationale`, `startDoing`, `stopDoing`).
  - `decisionRecords` (`CeoEaDecisionRecord[]`): 1-page executive trade-off records comparing `doNothing` (quantified annual loss) vs `optionA` vs `optionB` + `viewpoints: { ceo, finance, ops }` + `revisitTrigger`.
  - `roadmapMoves` (`CeoEaRoadmapMove[]`): 4 parallel lanes (`business`, `data`, `apps`, `people`) × 3 horizons (`now`, `next`, `later`) with dependency edges (`technical`, `operational`, `legal_vendor`).
  - `exceptions` (`CeoEaException[]`): Time-boxed exception registry (`ruleName`, `businessReason`, `exposureVnd`, `compensatingControl`, `ownerRole`, `expiresAt`, `repeatCount`, `status: 'active' | 'expired' | 'promoted' | 'closed'`).
- `ceoFlowsPatchSchema` (`CeoFlowsPatch`): handles both flow actions (`approvePatchId`, `advanceHabitPatchId`, `toggleDutyConflictId`, `toggleIncentiveHazardId`, `addIncident`, `upsertFlow`) and EA actions (`selectDecisionOption`, `toggleRoadmapMoveId`, `addException`, `resolveException`).

### 2.2 Backend & Cloudflare Edge (`packages/api/src/ceo/**` & `deploy/cloudflare/**`)
- `packages/api/src/ceo/advisor/dossier.ts` + `dossierSector.ts`: 18-page CBS Case-Competition Strategy Dossier generator & `ensurePlanDossier`.
- `packages/api/src/ceo/advisor/eaSystem.ts`: Sector-aware (`manufacturing`, `retail_fnb`, `services`, plus custom industry) 7-Stage EA generator, `ensurePlanEaSystem`, `carryEaSystem`, and `eaSystemDocs` vault chunk builder.
- `packages/api/src/ceo/flows.ts`: Pure `applyFlowsPatch` reducer handling flow patches + all 4 EA mutations (promoting an exception automatically appends a new guardrail principle `from-<excId>`).
- `packages/api/src/ceo/handlers.ts`: Hydrates both `dossier` and `eaSystem` on overview/doc reads and on first `patchFlows` call for older stored plans.
- `packages/api/src/ceo/knowledge/retriever.ts` & `deploy/cloudflare/src/edge-knowledge.ts`: Indexes uploaded files + 7 Dossier docs + EA principles/capabilities/decisions into hybrid BM25 + `@cf/baai/bge-m3` 1024-dim dense vector chunks in Mongo / Cloudflare D1.
- **IMPORTANT EDGE VENDOR RULE:** Whenever you edit `packages/api/src/ceo/**` or `skill/**`, run `node deploy/cloudflare/sync-vendor.mjs` before `wrangler deploy` so `deploy/cloudflare/vendor` picks up your backend changes!

### 2.3 Frontend Archify Graph Engine & Light/Dark Consoles (`client/src/components/Ceo/archify/**`)
- `engine/{shared,locales,workflow,architecture,tree,waterfall}/`: Browser-pure vendored `tt-a1i/archify` (`v3.3.5`, Apache-2.0, `APACHE-2.0-NOTICE.md` preserved) with Vietnamese locale `locales/vi.js`.
- Workspace Light ("Sáng / Thường") & Dark ("Tối / Dark") parity:
  - Controlled via `useCeo()` (`theme`, `setTheme`, `toggleTheme`), persisted in `localStorage` (`cos-theme`), overridable via `?theme=light|dark`, setting `data-cos-theme` on `.cos` (`ceo-v1.css` + `dossier.css` `[data-cos-theme='dark'] .dsr-shell` with `@media print` paper reset) and `data-theme` + `data-preset` (`signal-flow` | `blueprint` | `classic`) on all Archify consoles (`archify-console.css`, `ea-console.css`).
- Key Screens & Components:
  - `/plan/flows` (`FlowsView.tsx` -> `RoleSwimlaneFlow.tsx` -> `ArchifyWorkflowConsole.tsx` + `FlowsGovernancePanel.tsx`):
    - Measured v2 `workflow` swimlanes + `EX / Chỗ rò & Chốt kiểm soát` exception lane, `Live / Tĩnh` trace pulses, `Trước khi vá ↔ Sau khi vá` live recompilation, click-to-focus `Hồ sơ bước (Semantic Passport)` + `Đầu vào / Ảnh hưởng sau` BFS reachability, `DÒ ĐƯỜNG (Route Probe)`, `LỌC LOẠI (Semantic Lens)`, Node Finder, Zoom/Fit, standalone SVG export, plus 3-Lane Speed Governance (`Làn Nhanh 24h / Chuẩn 3 ngày / Sâu 7 ngày`), Guardrail Principles, and Time-Boxed Exception Registry.
  - `/plan/strategy` (`StrategyDossierView.tsx` -> `DossierChapters.tsx` + 3rd mode tab `EaArchitectureDecisionView.tsx` `[data-testid="dsr-mode-ea"]`):
    - Archify `architecture` Capability Heatmap & Tool Rationalization graph, 1-Page Decision Records (`Không làm gì` vs `Phương án A` vs `Phương án B`) with `Chủ DN / Tài chính / Vận hành` viewpoint lens switcher, and Archify 4-Lane `Ngay (0-3T) / Kế tiếp (3-9T) / Dài hạn (9-18T+)` Transition Roadmap.
  - `viz/WaterfallBridgeCard.tsx` & `viz/CausalTreeCard.tsx`: Upgraded with Archify `waterfall` and `tree` SVGs.

---

## 3. Exact Build, Test & Cloudflare Deploy Recipe

Run from `C:/Users/Lenovo/orca/workspaces/LibreChat/ceo-os-v1-build`:

```powershell
# 1. Build shared packages, API, and frontend SPA
npm run build:data-provider
npm run build:data-schemas
npm run build:api
npm run frontend

# 2. Run API & Client Jest suites (Note: run client Jest from client/ cwd so ~/data-provider resolves!)
npx jest --config packages/api/jest.config.mjs src/ceo
Push-Location client
npx jest --config jest.config.cjs src/components/Ceo
Pop-Location

# 3. Sync backend vendor + frontend static assets & deploy to Cloudflare Workers + D1
Push-Location deploy/cloudflare
node sync-vendor.mjs
npx tsc --noEmit
node sync-assets.mjs
npx wrangler deploy
$env:BASE_URL = 'https://ceo-os.lebuibaoson-work.workers.dev'
node --test test/edge.test.mjs
Pop-Location
```

### Installed Custom Skills for Claude & Antigravity
- `ea-decision-architecture`: `E:/CEO OS/.agents/skills/ea-decision-architecture/SKILL.md` (and global `C:/Users/Lenovo/.agents/skills/ea-decision-architecture/SKILL.md`)
- `sketched-interactive-studio`: `E:/CEO OS/.agents/skills/sketched-interactive-studio/SKILL.md`
- Reference Specs:
  - `E:/CEO OS/docs/superpowers/specs/2026-12-08-ea-bootcamp-4day-process-distillation.md`
  - `E:/CEO OS/docs/superpowers/specs/2026-12-08-ceo-os-ea-archify-integration-spec.md`
  - `E:/CEO OS/docs/superpowers/specs/2026-12-08-ceo-os-casecomp-strategy-dossier-outline.md`
