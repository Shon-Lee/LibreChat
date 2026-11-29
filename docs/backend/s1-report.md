# S1 — Bao Bì Phú An demo showcase

The seed reconstructs the five-session simulated case through the existing Strategy repository,
Zod schemas and owner transitions. It creates a verified local USER with the existing
`hashSecret` / `createUser` primitives used by `registerUser` in `config/create-user.js`, and
selects the demo company. Registration may remain disabled. It never prints or replaces a password.

## Files

- `packages/api/src/strategy/demo/phuAn.ts`: company introduction, all transcript URLs,
  notebook material, original owner claims, heads, rules, verbatim questions and answers.
- `packages/api/src/strategy/demo/seedDemo.ts`: validated seed, reference ordering, relative
  business dates, decisions, market, goals, rounds, summary, Today and idempotent detection.
- `packages/api/src/strategy/demo/main.ts`: production Mongo/user assembly and scoped reset.
- `packages/api/src/strategy/demo/seedDemo.spec.ts`: date-boundary and generated-payload validation.
- `packages/api/src/strategy/demo/seedDemo.integration.spec.ts`: in-memory Mongo tests for
  validation/references, local credentials, REST reads, zero-write reruns and reset isolation.
- `packages/api/src/strategy/index.ts`: production exports.
- `config/ceo-os/seed-demo.js`: thin built-package CJS entry; nonzero failure, safe summary.
- `deploy/ceo-os/.env.example`: required `CEO_OS_DEMO_EMAIL` / `CEO_OS_DEMO_PASSWORD` names.
- `deploy/ceo-os/RUNBOOK.md`: “Demo showcase” section.
- `docs/backend/s1-report.md`: this report.

No client, data-provider or locale files were edited. No commit, stash or Git reset was made.

## Entity counts

Expected counts for a fresh seed (the Mongo-backed count assertions await WSL):

| Entity                |                        Documents / embedded items |
| --------------------- | ------------------------------------------------: |
| Company               |                                                 1 |
| Sources               |                                                17 |
| Notebook              |                                                38 |
| Claims                |           5: false 2, insufficient 2, unchecked 1 |
| Market                |          1: 3 tiers, 3 target customers, 2 losses |
| Goals                 |                          1 set containing 3 goals |
| One-page strategy     |                                                 1 |
| A/B/C comparison      |                      1, recommended and decided A |
| If-then rules         |                                                 8 |
| Heads                 |                                      4, no tokens |
| Rounds                |           2: 1 closed historical, 1 current draft |
| Questions             |                            16 per round, 32 total |
| Answers               |                4 documents, 16 verbatim responses |
| Summary               | 1: 3 per-goal entries, 3 flags, 2 owner decisions |
| Today                 |      1: 3 items with sourced costs, 3 key numbers |
| Conversation bindings |                                                 0 |

There are 85 Strategy documents, plus a new local user when absent and the owner's Strategy
selection state. CLI `counts.goals` counts the goal-set document; `counts.goalItems` is three.

## Mapping decisions and unavailable data

- Only URLs actually present in sessions one through five are seeded: a static audit found an
  exact set match of **17 unique URLs**. Complete publication dates exist for three sources;
  month/year-only dates stay in snippets, without invented days. `accessedAt` reconstructs the
  relative case-session date. No network fetch or current factual verification is performed.
- Session one is **21 days before** the Vietnam seed day. Sessions two/three normally follow
  by two/four days, capped at Sunday to keep both in the same business week, even on late-week
  seeds. Session four follows session three by seven days, and session five is today. Calendar
  weekday labels from the simulation are descriptive; round `weekOf` is
  always the actual Monday. Promises with a stated deadline use an absolute deadline in their
  notebook `date`; exact quotes remain available separately. Unstated deadlines are not invented.
- The material does **not** finalize three annual numeric goals. Revenue **165 tỷ in 2027**
  remains explicitly provisional. The capacity **85% by Q1/2027** goal is labeled an early advisor
  proposal, and the **five named food prospects** goal uses the six-week review horizon. The
  latter is an operating milestone, not an invented owner-approved 2027 annual commitment.
  The one-page goal group remains proposed. The historical summary also preserves the three
  operational concerns from session four: winning customers, retaining furniture without loss,
  and calculating real incremental profit.
- The profile's original five claims differ from the final notebook's five-row claim table.
  The seed preserves the original five. Growth and the combined revenue/machine claim are
  false under the case's stated assumptions; offset margin is insufficient. FDI loyalty has
  warning evidence but no definitive all-customer conclusion, so it is insufficient. Chinese
  competitor exclusion was never checked, so it stays unchecked; Thai SCGP is not substituted
  as proof about China. The revised 2026 revenue expectation stays in the notebook.
- Reachable market is the explicitly uncertain regional estimate, with its calculation.
  Winnable market displays the midpoint of the withdrawn 20–30 tỷ proposal, with the method
  and withdrawal clearly stated. Neither is presented as an approved target.
- Actual customer-loss dates are missing. `lostAt` uses the case observation date, and loss
  reasons explicitly say it is the recording date. Three remaining lost customers have no
  names and are not fabricated. Bếp Việt's supplier remains unknown.
- Cash on hand, confirmed receipts, loan headroom, a confirmed furniture repayment date,
  October margin, subcontractor prices and the final costing-table result remain open.
  There is no blanket price increase, delivery stop, assumed supplier cutoff, or advisor-imposed
  repayment condition. The owner negotiates price and repayment together.
- The answer contract stores raw responses, not a provenance property per answer. All derived
  company-data evidence uses the existing `company_data` contract with matching head name,
  head id, submitted time and answer id. Derived calculations are marked estimates.
- No raw inserts bypass validation. The repository lacks a company-wide deletion operation
  (individual deletes cover only notebook/rule/draft-round records). Reset therefore uses
  model `deleteMany` for the 14 explicit Strategy child models, filtered by exact owner id,
  company id and the unscoped tenant partition. It retains and updates the company via the
  repository, keeps the user and other companies, and selects the demo via `setStrategySelection`.
- A normal rerun is read-only, including on later days; refresh the snapshot with `--reset`.
  An incomplete snapshot fails rather than duplicating records. The current draft intentionally
  has no submitted answers or summary; inspect the closed round for the populated historical ones.

## Windows verification

Commands run from `E:/CEO OS/LibreChat` unless noted:

- `npm run build --workspace=@librechat/data-schemas`: passed (build prerequisite; no source edits).
- `npx jest --config jest.config.mjs --runInBand --coverage=false --runTestsByPath src/strategy/demo/seedDemo.spec.ts`
  from `packages/api`: passed, three tests, including every seed weekday and validation of
  every generated payload.
- `npx jest --config jest.config.mjs --runInBand --coverage=false --runTestsByPath src/strategy/demo/seedDemo.integration.spec.ts`
  from `packages/api` (also attempted alongside the unit suite):
  MongoMemoryServer could not launch `mongod` (`spawn EPERM`). The five Mongo integration
  tests did not execute their assertions. They require WSL verification.
- `node --max-old-space-size=6144 ../../node_modules/typescript/bin/tsc --noEmit --pretty false`
  from `packages/api`: passed. The default-heap `npx tsc --noEmit --pretty false` attempt
  exhausted memory; use the larger heap for this workspace.
- `npm run sort-imports -- <owned TS paths>`: Node 20 cannot load the repository's `.mts`
  script directly. Its existing sorter was run successfully against those exact files using
  the installed TypeScript transpiler in memory; no shared files were rewritten.
- `npm run build --workspace=@librechat/api`: passed, including CJS runtime, declarations and
  the hash worker. Explicit exported return types satisfy the declaration generator.
- `npx eslint --max-warnings=0 packages/api/src/strategy/demo/*.ts packages/api/src/strategy/index.ts config/ceo-os/seed-demo.js`:
  passed, zero warnings.
- `npx prettier --check --ignore-unknown packages/api/src/strategy/demo/*.ts packages/api/src/strategy/index.ts config/ceo-os/seed-demo.js deploy/ceo-os/RUNBOOK.md deploy/ceo-os/.env.example docs/backend/s1-report.md`:
  passed. Standard Prettier has no dotenv parser; `--ignore-unknown` skips the env template.
- Built-only smoke: `require('@librechat/api').runDemoSeed` exists in emitted `dist`, and
  invalid configuration rejects with `DEMO_CONFIGURATION` before connecting to Mongo.
  Running the thin CJS entry with deliberately invalid test-only environment values exited
  **1** and printed only the fixed diagnostic, without credentials. No live database was seeded.
  Artifact staging already copies the entire `config/ceo-os` directory and built API package.
- A Python read-only audit compared URL sets from the five transcripts with `phuAn.ts`:
  exact match, 17 URLs, no additions or omissions.

## WSL verification commands

Use the runbook's Node 24 environment in the WSL Linux checkout, after both sessions finish.
Do not copy Windows `node_modules`. From the Linux repository root:

```bash
npm run build:data-provider
npm run build --workspace=@librechat/data-schemas
npm run build --workspace=@librechat/api
node scripts/sort-imports.mts --check packages/api/src/strategy/demo/main.ts packages/api/src/strategy/demo/phuAn.ts packages/api/src/strategy/demo/seedDemo.ts packages/api/src/strategy/demo/seedDemo.spec.ts packages/api/src/strategy/demo/seedDemo.integration.spec.ts packages/api/src/strategy/index.ts
npx eslint --max-warnings=0 packages/api/src/strategy/demo/*.ts packages/api/src/strategy/index.ts config/ceo-os/seed-demo.js
npx prettier --check --ignore-unknown packages/api/src/strategy/demo/*.ts packages/api/src/strategy/index.ts config/ceo-os/seed-demo.js deploy/ceo-os/RUNBOOK.md deploy/ceo-os/.env.example docs/backend/s1-report.md
cd packages/api
NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit --pretty false
npx jest --config jest.config.mjs --runInBand --coverage=false --runTestsByPath src/strategy/demo/seedDemo.spec.ts src/strategy/demo/seedDemo.integration.spec.ts
npx jest --config jest.config.mjs --runInBand --coverage=false --runTestsByPath src/strategy/handlers.spec.ts
cd ../../api
npx jest --config jest.config.js --runInBand --coverage=false --runTestsByPath server/routes/__tests__/strategy.spec.js
```

After deployment, with the private demo credentials already in the API environment:

```bash
docker compose exec api node config/ceo-os/seed-demo.js
docker compose exec api node config/ceo-os/seed-demo.js
docker compose exec api node config/ceo-os/seed-demo.js --reset
```

The second command should report `seeded:false` with the same company id and counts.
The reset command should report `seeded:true`, retain that id, and date Today in Vietnam time.
