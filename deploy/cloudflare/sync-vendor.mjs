#!/usr/bin/env node
// Snapshots the pure CEO OS logic (read-only) from the monorepo into ./vendor so the Worker bundle
// never races a parallel edit, and generates the 7 distilled SKILL.md bundle.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const ceo = path.join(root, 'packages/api/src/ceo');
const out = path.join(here, 'vendor');

const SKILLS = [
  'dinh-huong-va-ranh-gioi',
  'ke-hoach-nam-va-den-bao-som',
  'soi-luong-va-chot-chan',
  'dinh-gia-don-va-thu-no',
  'phan-bien-cuoc-lon',
  'ghi-su-co-va-vong-phan-hoi',
  'bo-may-va-co-che-thuong',
];

await rm(out, { recursive: true, force: true });
await mkdir(path.join(out, 'ceo'), { recursive: true });
const keep = (name) => !/\.(spec|test)\.ts$|fixtures\.helper|__tests__/.test(name);
for (const entry of ['advisor', 'ai', 'knowledge', 'math', 'skills', 'aop', 'research', 'chat']) {
  await cp(path.join(ceo, entry), path.join(out, 'ceo', entry), {
    recursive: true,
    filter: (src) => keep(src),
  });
}
for (const file of ['content.ts', 'flows.ts', 'handlers.ts', 'files.ts', 'onboard.ts', 'strategy.ts']) {
  await cp(path.join(ceo, file), path.join(out, 'ceo', file));
}
// The shared contract keeps its annual-plan core in ceo/aop; vendor/ceo is the API logic, so the
// core lands beside it as provider-aop and the one import line is repointed.
await cp(path.join(root, 'packages/data-provider/src/ceo.ts'), path.join(out, 'provider.ts'));
await cp(path.join(root, 'packages/data-provider/src/ceo/aop'), path.join(out, 'provider-aop'), {
  recursive: true,
  filter: (src) => keep(src) && !/__fixtures__/.test(src),
});
const providerText = await readFile(path.join(out, 'provider.ts'), 'utf8');
if (!providerText.includes("from './ceo/aop'")) throw new Error('data-provider ceo.ts no longer re-exports ./ceo/aop; update sync-vendor.mjs');
await writeFile(path.join(out, 'provider.ts'), providerText.replace("from './ceo/aop'", "from './provider-aop'"));
await rm(path.join(out, 'ceo/advisor/index.ts'));

async function eachTs(dir, fn) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await eachTs(p, fn);
    else if (p.endsWith('.ts')) await fn(p);
  }
}
await eachTs(out, async (p) => writeFile(p, (await readFile(p, 'utf8')).replaceAll(String.fromCharCode(13,10), String.fromCharCode(10))));

// Edge-only substitutions (no fs, no MCP SDK, no node:fs skills reader, no pdfjs).
const mcp = await readFile(path.join(ceo, 'mcp/index.ts'), 'utf8');
const cut = mcp.indexOf('export interface CeoMcpServerOptions');
const tail = mcp.indexOf('export function getSkillBadgeLabel');
if (cut < 0 || tail < 0) throw new Error('mcp/index.ts layout changed; update sync-vendor.mjs');
await mkdir(path.join(out, 'ceo/mcp'), { recursive: true });
await writeFile(
  path.join(out, 'ceo/mcp/index.ts'),
  mcp
    .slice(0, cut)
    .replace(/^import \{ McpServer \}.*\n/m, '')
    .replace(/^import \{ StdioServerTransport \}.*\n/m, '') + mcp.slice(tail),
);
await mkdir(path.join(out, 'auth'), { recursive: true });
await cp(path.join(here, 'overrides/auth-domain.ts'), path.join(out, 'auth/domain.ts'));
await cp(path.join(here, 'overrides/skills-loader.ts'), path.join(out, 'ceo/skills/loader.ts'));
const aopIngest = await readFile(path.join(out, 'ceo/aop/ingest.ts'), 'utf8');
if (!aopIngest.includes("'../../files/documents/zipSafety'")) throw new Error('aop/ingest.ts zip import changed; update sync-vendor.mjs');
await writeFile(
  path.join(out, 'ceo/aop/ingest.ts'),
  aopIngest.replace("'../../files/documents/zipSafety'", "'../../../src/zip'"),
);
const files = await readFile(path.join(out, 'ceo/files.ts'), 'utf8');
await writeFile(
  path.join(out, 'ceo/files.ts'),
  files
    .replace("import { mkdir, writeFile } from 'node:fs/promises';\n", '')
    .replace(
      "'.csv': { kind: 'sheet', maxBytes: CEO_LIMITS.fileBytes },",
      "'.csv': { kind: 'sheet', maxBytes: CEO_LIMITS.fileBytes },\n  '.txt': { kind: 'sheet', maxBytes: CEO_LIMITS.fileBytes },\n  '.md': { kind: 'sheet', maxBytes: CEO_LIMITS.fileBytes },",
    )
    .replace("    ext === '.csv'\n", "    ext === '.csv' || ext === '.txt' || ext === '.md'\n")
    .replace("'../files/documents/zipSafety'", "'../../src/zip'")
    .replace("import * as XLSX from 'xlsx';", "import * as XLSX from 'xlsx';\nimport { extractPdfPages } from '../../src/pdf';")
    .replace(
      /export async function storeCeoFile[\s\S]*$/,
      'export async function storeCeoFile(_target: string, _buffer: Buffer): Promise<void> {\n  // Bytes are not kept on the edge; parsed numbers and knowledge chunks live in D1.\n}\n',
    )
    .replace(
      /const defaultPdfExtractor: PdfTextExtractor = async[\s\S]*?\n};\n/,
      'const defaultPdfExtractor: PdfTextExtractor = (data, maxPages) => extractPdfPages(data, maxPages);\n',
    ),
);
const researchPages = await readFile(path.join(out, 'ceo/research/pages.ts'), 'utf8');
if (!researchPages.includes('const pdfjsPages: PdfPages = async')) {
  throw new Error('research/pages.ts pdfjsPages layout changed; update sync-vendor.mjs');
}
await writeFile(
  path.join(out, 'ceo/research/pages.ts'),
  researchPages
    .replace(
      "import type { PageReader, PageText } from './sources';",
      "import type { PageReader, PageText } from './sources';\nimport { extractPdfPages } from '../../../src/pdf';",
    )
    .replace(
      /let cachedFontUrl:[\s\S]*?const pdfjsPages: PdfPages = async[\s\S]*?\n};\n/,
      '/** Chữ từng trang của một tệp PDF; trên Cloudflare Workers dùng unpdf (extractPdfPages). */\nexport type PdfPages = (data: Uint8Array, maxPages: number) => Promise<string[]>;\n\nconst pdfjsPages: PdfPages = async (data, maxPages) => (await extractPdfPages(data, maxPages)).pages;\n',
    ),
);

// Distilled skills -> generated module.
const bundle = {};
for (const slug of SKILLS) {
  const dir = path.join(root, 'skill', slug);
  const entry = { skill: await readFile(path.join(dir, 'SKILL.md'), 'utf8'), references: {} };
  try {
    for (const f of await readdir(path.join(dir, 'references'))) {
      if (f.endsWith('.md')) entry.references[f] = await readFile(path.join(dir, 'references', f), 'utf8');
    }
  } catch {}
  bundle[slug] = entry;
}
await writeFile(
  path.join(out, 'skills.generated.ts'),
  `// Generated by sync-vendor.mjs from /skill/*/SKILL.md. Do not edit.\nexport const CEO_SKILL_BUNDLE: Record<string, { skill: string; references: Record<string, string> }> = ${JSON.stringify(bundle)};\n`,
);
const prompt = await readFile(path.join(root, 'config/ceo-os/quan-su-prompt.md'), 'utf8');
await writeFile(path.join(out, 'prompt.generated.ts'), `export const QUAN_SU_PROMPT = ${JSON.stringify(prompt)};\n`);
console.log('[sync-vendor] vendored CEO logic + 7 skills + prompt');

// CeoMethods contract (types) extracted from data-schemas so tsc never needs mongoose.
const schemas = (await readFile(path.join(root, 'packages/data-schemas/src/methods/ceo.ts'), 'utf8')).replaceAll(
  String.fromCharCode(13, 10),
  String.fromCharCode(10),
);
const a = schemas.indexOf('/** Owner identity');
const b = schemas.indexOf('const OBJECT_ID');
const head = `import type {
  CeoDoc, CeoMode, CeoFile, CeoThread, CeoCompany, CeoMessage, CeoDocKind, CeoDocStatus,
  CeoFileNumber, CeoPlanDoc, CeoPlanContent, CeoThreadSummary, CeoWeeklyContent, CeoDocListParams, CeoFileListParams,
} from 'librechat-data-provider';
import type { aop } from 'librechat-data-provider';\n\n`;
// Storage row shapes the AOP methods name; the schema file holds them next to the Mongoose models.
const storageSchema = (await readFile(path.join(root, 'packages/data-schemas/src/schema/ceo.ts'), 'utf8')).replaceAll(
  String.fromCharCode(13, 10),
  String.fromCharCode(10),
);
const sa = storageSchema.indexOf('/** One product/service line');
const sb = storageSchema.indexOf('export interface CeoAopStorage');
if (sa < 0 || sb < sa) throw new Error('data-schemas schema/ceo.ts batch types moved; update sync-vendor.mjs');
const batchTypes = storageSchema.slice(sa, sb);
await writeFile(path.join(out, 'db-types.ts'), `// Generated by sync-vendor.mjs from data-schemas CeoMethods. Do not edit.\n${head}${batchTypes}${schemas.slice(a, b)}`);
