# CEO OS: run it locally

CEO OS is a workspace inside this LibreChat fork. A business owner chats with **Quân sư**, gets a
**Kế hoạch năm** for 5 functions, picks **Việc tuần này**, reviews **Bộ máy** (lean org), and finds
everything in **Tủ hồ sơ**. Two screens: `/chat` and `/plan` (views `/plan/week`, `/plan/org`,
`/plan/library`).

## Requirements

- Node 24 (`node -v`). On this machine: `export PATH=/c/Users/Lenovo/nvm/v24.21.0:$PATH`.
- `npm ci` done at the repo root.
- No MongoDB install is needed. `npm run ceo:mongo` starts a portable `mongod` from
  `~/.cache/mongodb-binaries` (the binary `mongodb-memory-server` downloads), or `MONGOD_BINARY`.
- Google Chrome, for the end-to-end flow only.

## First run

```bash
npm run build:data-provider
npm run build:data-schemas
npm run build:api
npm run build:client-package
npm run build:chat

# local speech-to-text for the mic button (~77 MB, once): downloads the Vietnamese Whisper
# model into client/public/ceo-stt/ (gitignored). Without it the mic button stays hidden.
npm run ceo:stt-setup
```

## Start (two terminals)

```bash
# 1. backend: writes .env if missing, starts mongod on :27018, seeds the demo owner, API on :3380
npm run ceo:backend

# 2. frontend: Vite on :3390, proxying /api to :3380. CROSS_ORIGIN_ISOLATION lets voice input use
#    4 CPU threads (about 2x faster); without it voice still works on one thread.
cd client && CROSS_ORIGIN_ISOLATION=true BACKEND_PORT=3380 PORT=3390 npx vite
```

Open **http://localhost:3390/chat** and sign in:

| Email               | Password     |
| ------------------- | ------------ |
| `demo@ceo-os.local` | `CeoOs!2026` |

The demo company is **Bao Bì Phú An** (manufacturing, Bình Dương, 46 people). A fresh seed has
no plan: ask “Lập giúp tôi kế hoạch năm …” in chat, or use the starter card.

To show the full story instead, reset the demo owner to a clean seed with the backend running:

```bash
npm run ceo:demo
```

It clears the demo owner's conversations, docs and files and rebuilds three conversations through
the API: plan v1 (locked), the sample workbook revising it to v2 (locked, with this week's tasks),
and a proposed v3 waiting for “Chốt bản này”. Run it again any time the demo gets messy.

The backend supervises itself: if the API process exits it restarts after 1 s (doubling to 15 s on
repeated crashes), and `mongod` is restarted the same way, so the web app sees a few seconds of 502
rather than a dead backend. Refreshing any route (F5) keeps you signed in on the same screen.

## The `.env`

`npm run ceo:env` (also run by `ceo:backend`) copies `.env.example` to `.env` once and fills it with
local values: `MONGO_URI=mongodb://127.0.0.1:27018/CeoOS`, `PORT=3380`,
`DOMAIN_CLIENT=http://localhost:3390`, `CONFIG_PATH=config/ceo-os/librechat.local.yaml`, and random
`CREDS_KEY`, `CREDS_IV`, `JWT_SECRET` and `JWT_REFRESH_SECRET`. It never overwrites an existing
`.env`, never prints secrets, and `.env` is gitignored. Data lives in `.ceo-data/` (also gitignored);
delete that folder to start from a clean database.

## Demo mode vs AI mode

Without model keys the advisor runs in **demo mode**: a deterministic advisor with templates for
3 industries (retail/F&B, manufacturing, services). Every screen then shows the chip
**“Chế độ mẫu - chưa nối AI”**. All numbers (budgets, burn, runway, workload, overlaps, savings)
are computed in code in both modes; the model only proposes structured JSON that is validated
against the zod schema in `packages/data-provider/src/ceo.ts` before anything is saved.

To use a real model, set these in `.env` and restart the backend:

```
AIXING_API_KEY=...
AIXING_BASE_URL=...      # OpenAI-compatible base URL
CEO_OS_MODEL=...         # optional model id override
CEO_OS_TIMEOUT_MS=...    # optional request timeout
```

`CEO_OS_ADVISOR=demo` forces demo mode even when keys are set.

## Uploads

Excel (`.xlsx`, `.xls`, `.csv`), PDF and images (`.png`, `.jpg`, `.webp`) can be attached in chat.
Numbers read from a file show up under **Xem căn cứ** with the sheet/page they came from. Files are
stored under `uploads/ceo/` (gitignored). A sample is in
`docs/ux-chat-artifact/sample/bao-cao-kinh-doanh-2026.xlsx`.

## Checks

```bash
# unit tests
cd packages/data-provider && npx jest src/ceo.spec.ts
cd packages/data-schemas && npx jest src/methods/ceo.spec.ts
cd packages/api && npx jest src/ceo

# typecheck (each touched workspace)
cd packages/data-provider && npx tsc --noEmit
cd packages/data-schemas && npx tsc --noEmit
cd packages/api && NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit
cd client && NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit

# full flow in real Chrome at 1440 and 390, with an F5 check on every route (stack must be
# running); PNGs go to docs/ux-chat-artifact/png. It signs in as its own throwaway owner
# (e2e@ceo-os.local), emptied before each viewport, so the demo owner is never touched.
npm run ceo:e2e
```

## Stop

Ctrl-C in the backend terminal stops the API and the `mongod` it started. Ctrl-C stops Vite.
