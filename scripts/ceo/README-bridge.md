Claude bridge and the local app on top of it
=============================================

What this is
------------
scripts/ceo/claude-bridge.mjs is a small local server that speaks the OpenAI-style routes the CEO OS code already
calls (POST /responses for research and web search, POST /chat/completions for chat) and answers them with
`claude -p` on Sonnet, using the Claude Code login on this machine. It listens on 127.0.0.1:8799 only, needs no key
and ignores the Authorization header. It is a dev tool: it is never bundled into the Worker or the client, and the
deployed Worker keeps using AIXING.

scripts/ceo/claude-pagereader-mcp.mjs is the page reader the bridge hands to Claude as a tool (`read_page`): it
returns the exact text of a public HTML or PDF page in chunks, with no model in between.

Requirements: Node 22, the `claude` CLI logged in (subscription login; ANTHROPIC_* variables are removed from the
child process), and a repo install (the reader uses @modelcontextprotocol/sdk and pdfjs-dist from node_modules).
Only Sonnet is used. Every call spends subscription quota; a 429 from the bridge means the session limit is hit.

1. Start the bridge
-------------------
    node scripts/ceo/claude-bridge.mjs

Check it:  curl http://127.0.0.1:8799/health   ->   {"ok":true,"running":0,"queued":0,"max":8}

Settings (environment variables, all optional):
    BRIDGE_PORT=8799            port
    BRIDGE_MAX=8                parallel claude processes; the rest wait in a queue
    BRIDGE_TIMEOUT_MS=900000    hard limit for one call
    BRIDGE_RAW_KEEP=200         raw replies kept per kind (see below)

Files it writes (all under .audit/bridge/, not committed):
    calls-<date>.log    one JSON line per call: endpoint, status, time, queue time, tokens, searches, pages read,
                        Haiku tokens used by WebSearch, list-price cost, reply check (`verdict`), how the run ended
    raw/ok-*.json       raw text of the last 200 replies that parse the way the engine parses them
    raw/bad-*.json      raw text of the last 200 replies that do not (no JSON object, broken JSON, no `items` list)
Reply check and repair: for research and JSON chat calls the bridge checks the reply the way the engine does. Sometimes
the model leaks tool-call tags (</parameter></invoke>) into its final message; the engine would then see broken JSON.
The bridge then sends the engine the last complete JSON object in the reply, or the reply with the stray tags removed
and the missing commas put back, and marks the call `repaired(...)` in the log. The raw reply is always kept in
raw/bad-* so the original text can be read. The system prompt for research also asks for the JSON object and nothing
else as the final message. Chat web-search calls use /responses too and may answer in prose; they are not repaired.
The prompt text is never logged. A short head of the prompt is kept inside raw files to tell sections apart.

2. Run the live research test through the bridge
------------------------------------------------
    cd packages/api
    LIVE_BASE_URL=http://127.0.0.1:8799 LIVE_MODEL=sonnet LIVE_CALL_MS=600000 LIVE_SYNTH_MS=420000 \
    LIVE_TOTAL_MS=1800000 LIVE_RESEARCH_URL=https://www.example.com.vn LIVE_REFRESH=1 \
    npx jest src/ceo/research/__tests__/live.spec.ts --testTimeout=2000000

With LIVE_BASE_URL set, the test does not read deploy/cloudflare/.dev.vars at all. One company costs roughly 3 to 8
USD at list price and takes 5 to 10 minutes.

3. Start the local app (wrangler dev) pointed at the bridge
-----------------------------------------------------------
The local Worker uses deploy/cloudflare/local/wrangler.local.jsonc. It sits in its own folder on purpose: wrangler
reads `.dev.vars` from the folder of the config file, so this config never loads deploy/cloudflare/.dev.vars. It
sets AIXING_BASE_URL=http://127.0.0.1:8799, a dummy key (`bridge-local`) and CEO_OS_MODEL=sonnet, uses a local D1
database kept in deploy/cloudflare/local/.wrangler/ (git-ignored), and has no Workers AI binding.

One-time and after code changes (from deploy/cloudflare):
    node sync-vendor.mjs                      # copy the CEO OS logic from packages/api into vendor/
    node local/patch-vendor.mjs               # local-only fix, see the note below
    node sync-assets.mjs                      # copy client/dist into public/ (build the client first when it changed)
    npx wrangler d1 migrations apply DB --local --config local/wrangler.local.jsonc

Run (from deploy/cloudflare, with the bridge already running):
    npx wrangler dev --config local/wrangler.local.jsonc --port 8787 --ip 127.0.0.1

Open http://127.0.0.1:8787, start the demo session, give a website, then chat and start research. Calls to the
model all go through the bridge; watch .audit/bridge/calls-<date>.log to see them arrive.

Note on patch-vendor: since the job-masker commit, vendor/ceo/research/pipeline.ts starts a setInterval when the
module loads, and workerd refuses timers in global scope, so the Worker would not start. The script removes that
one timer from the generated vendor copy (the sweep also runs inside setJobMasker). The source is not changed.

Limits to expect in the local app
---------------------------------
    - Research calls through the bridge take 1 to 5 minutes each; the Worker uses the engine defaults (170 s per
      section call, 300 s for synthesis, 900 s in total), so a slow call can time out where the live test, which
      raises those limits, would not. The research card still streams steps and sources.
    - Chat answers that need web search take about 1 to 2 minutes.
    - Never commit anything from .audit/, deploy/cloudflare/local/.wrangler/ or any .dev.vars file.
