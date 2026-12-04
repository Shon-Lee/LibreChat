#!/usr/bin/env node
/**
 * Standalone Fast-Boot Stdio MCP Server for CEO OS Quân Sư v12.0 (`ceo-os-advisor-mcp`).
 * Loads the dedicated lightweight bundle (`dist/ceo/mcp/mcp-worker.cjs`, <50ms cold start)
 * so stdout stays 100% pure JSON-RPC with zero Winston/OTel startup overhead.
 */
'use strict';

const { startCeoMcpStdioServer } = require('../../packages/api/dist/ceo/mcp/mcp-worker.cjs');

startCeoMcpStdioServer({
  defaultUserId: process.env.CEO_OS_MCP_USER_ID,
}).catch((err) => {
  process.stderr.write(
    `[ceo-os-advisor-mcp] fatal: ${err && err.message ? err.message : String(err)}\n`,
  );
  process.exit(1);
});
