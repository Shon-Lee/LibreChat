import * as XLSX from 'xlsx';
import type {
  CeoCompany,
  CeoEaSystem,
  CeoFile,
  CeoMessage,
  CeoPlanContent,
  CeoStrategyDossier,
} from 'librechat-data-provider';
import { chunkText, createKnowledgeIndex, rrfFuse, tokenize } from '../vendor/ceo/knowledge/chunks';
import { dossierDocs } from '../vendor/ceo/knowledge/dossier';
import { eaSystemDocs } from '../vendor/ceo/advisor/eaSystem';
import { buildCompanyDocs, formatKnowledgeBlock } from '../vendor/ceo/knowledge/retriever';
import { createWeknoraClient, weknoraConfigFromEnv } from '../vendor/ceo/knowledge/weknora';
import { csvToText, nfc, pagesToText, sha256, sheetToText } from '../vendor/ceo/knowledge/parse';
import type { KnowledgeHit } from '../vendor/ceo/knowledge/chunks';
import type { KnowledgeDoc } from '../vendor/ceo/knowledge/parse';
import type { CeoScope } from '../vendor/db-types';
import { extractPdfPages } from './pdf';
import { assertSafeZipSize } from './zip';
import { newId } from './ids';

const EMBED_BATCH = 16;
const MAX_CHUNKS_SCANNED = 800;
const MAX_CHUNKS_PER_FILE = 400;

interface EmbedResponse {
  data?: number[][];
}

/** Real 1024-dim `@cf/baai/bge-m3` vectors; null when Workers AI is unavailable (offline tests). */
export async function embedTexts(env: Env, texts: string[]): Promise<number[][] | null> {
  if (!env.AI || texts.length === 0) return null;
  const model = env.CEO_OS_EMBED_MODEL || '@cf/baai/bge-m3';
  const out: number[][] = [];
  try {
    for (let i = 0; i < texts.length; i += EMBED_BATCH) {
      const batch = texts.slice(i, i + EMBED_BATCH).map((t) => t.slice(0, 6000));
      const result = (await env.AI.run(
        model as keyof AiModels,
        { text: batch } as never,
      )) as EmbedResponse;
      if (!result.data || result.data.length !== batch.length) return null;
      out.push(...result.data);
    }
    return out;
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'warn',
        msg: 'embedding failed',
        name: (error as Error)?.name,
        detail: String((error as Error)?.message).slice(0, 200),
      }),
    );
    return null;
  }
}

const round = (v: number[]) => v.map((x) => Math.round(x * 1e5) / 1e5);

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

/** Plain text of an upload for chunking: sheets keep cell coordinates, PDFs keep page markers. */
export async function extractKnowledgeText(
  name: string,
  ext: string,
  buffer: Uint8Array,
): Promise<string> {
  const decode = () => nfc(new TextDecoder('utf-8').decode(buffer).replace(/^\uFEFF/, ''));
  if (ext === '.csv') return csvToText(decode(), name);
  if (ext === '.txt' || ext === '.md') return decode().trim();
  if (ext === '.xlsx' || ext === '.xls') {
    // Guard against zip bombs on OOXML (.xlsx) and any ZIP archive renamed to .xls.
    if (buffer.byteLength >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
      await assertSafeZipSize(buffer, { name });
    }
    const workbook = XLSX.read(buffer, { type: 'array' });
    return sheetToText(
      workbook.SheetNames.slice(0, 10).map((sheet) => ({
        name: sheet,
        rows: XLSX.utils
          .sheet_to_json<unknown[]>(workbook.Sheets[sheet], {
            header: 1,
            raw: true,
            blankrows: false,
            defval: null,
          })
          .slice(0, 5000),
      })),
    );
  }
  if (ext === '.pdf') {
    const { pages } = await extractPdfPages(buffer, 50);
    return pagesToText(pages);
  }
  return '';
}

/** Chunk (384 tokens / 48 overlap, NFC), embed with bge-m3 and persist into the company vault. */
export async function ingestKnowledge(
  env: Env,
  scope: CeoScope,
  file: { id: string; name: string },
  text: string,
): Promise<{ chunks: number; embedded: boolean }> {
  const chunks = chunkText(text).slice(0, MAX_CHUNKS_PER_FILE);
  if (chunks.length === 0) return { chunks: 0, embedded: false };
  const vectors = await embedTexts(env, chunks);
  const at = new Date().toISOString();
  const statements = chunks.map((content, index) =>
    env.DB.prepare(
      `INSERT INTO knowledge_chunks (id, user_id, company_id, file_id, source_tier, chunk_index, title,
         content_nfc, embedding_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      newId(),
      scope.userId,
      scope.companyId,
      file.id,
      'file',
      index,
      nfc(file.name),
      nfc(content),
      vectors ? JSON.stringify(round(vectors[index])) : null,
      at,
    ),
  );
  for (let i = 0; i < statements.length; i += 25) {
    await env.DB.batch(statements.slice(i, i + 25));
  }
  return { chunks: chunks.length, embedded: vectors !== null };
}

/** Replace the vault rows of one plan's strategy dossier (`file_id = 'dossier:<docId>'`), embedded when Workers AI is bound. */
export async function ingestDossierChunks(
  env: Env,
  scope: CeoScope,
  docId: string,
  dossier: CeoStrategyDossier | undefined,
  eaSystem?: CeoEaSystem,
): Promise<{ chunks: number; embedded: boolean }> {
  const fileId = `dossier:${docId}`;
  const docs = [
    ...(dossier ? dossierDocs(dossier) : []),
    ...(eaSystem ? eaSystemDocs(eaSystem) : []),
  ];
  const pieces = docs.flatMap((doc) =>
    chunkText(doc.text)
      .slice(0, MAX_CHUNKS_PER_FILE)
      .map((content) => ({ title: doc.title, content })),
  );
  const vectors = await embedTexts(
    env,
    pieces.map((piece) => piece.content),
  );
  const at = new Date().toISOString();
  const statements = [
    env.DB.prepare('DELETE FROM knowledge_chunks WHERE company_id = ? AND file_id = ?').bind(
      scope.companyId,
      fileId,
    ),
    ...pieces.map((piece, index) =>
      env.DB.prepare(
        `INSERT INTO knowledge_chunks (id, user_id, company_id, file_id, source_tier, chunk_index, title,
           content_nfc, embedding_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        newId(),
        scope.userId,
        scope.companyId,
        fileId,
        'owner',
        index,
        nfc(piece.title),
        nfc(piece.content),
        vectors ? JSON.stringify(round(vectors[index])) : null,
        at,
      ),
    ),
  ];
  for (let i = 0; i < statements.length; i += 25) {
    await env.DB.batch(statements.slice(i, i + 25));
  }
  return { chunks: pieces.length, embedded: vectors !== null };
}

/** Ingest the dossier carried by a freshly saved plan doc; anything else is ignored. */
export async function ingestPlanDossier(env: Env, scope: CeoScope, doc: unknown): Promise<void> {
  const plan = doc as {
    id?: string;
    kind?: string;
    content?: { dossier?: CeoStrategyDossier; eaSystem?: CeoEaSystem };
  } | null;
  if (
    !plan ||
    plan.kind !== 'annual_plan' ||
    !plan.id ||
    !(plan.content?.dossier || plan.content?.eaSystem)
  )
    return;
  try {
    await ingestDossierChunks(env, scope, plan.id, plan.content.dossier, plan.content.eaSystem);
  } catch (error) {
    console.error(
      JSON.stringify({ level: 'warn', msg: 'dossier ingest failed', name: (error as Error)?.name }),
    );
  }
}

interface StoredChunk {
  id: string;
  file_id: string;
  chunk_index: number;
  title: string;
  content_nfc: string;
  embedding_json: string | null;
}

export interface RetrievalInput {
  company: CeoCompany;
  files: CeoFile[];
  plan: { content: CeoPlanContent } | null;
  history: CeoMessage[];
  text: string;
  topK?: number;
}

/**
 * One company vault for every thread: owner/plan documents + D1 chunks, ranked by NFC Vietnamese
 * BM25 + TF-IDF, bge-m3 cosine and (optionally) remote WeKnora hybrid search, fused with RRF (k=60).
 */
export async function retrieveHits(env: Env, input: RetrievalInput): Promise<KnowledgeHit[]> {
  const topK = input.topK ?? 5;
  if (tokenize(input.text).length === 0) return [];
  const [rows, queryVec, remote] = await Promise.all([
    env.DB.prepare(
      `SELECT id, file_id, chunk_index, title, content_nfc, embedding_json FROM knowledge_chunks
         WHERE company_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    )
      .bind(input.company.id, MAX_CHUNKS_SCANNED)
      .all<StoredChunk>(),
    embedTexts(env, [input.text]),
    remoteHits(env, input.text, topK * 2),
  ]);
  const index = createKnowledgeIndex();
  for (const doc of buildCompanyDocs({
    company: input.company,
    files: input.files,
    plan: input.plan?.content,
    history: input.history,
  })) {
    index.upsert(doc);
  }
  const byKey = new Map<string, KnowledgeHit>();
  const keyOf = (hit: KnowledgeHit) => `${hit.via}:${hit.docId}:${hit.chunk}`;
  const vectorScores: [string, number][] = [];
  for (const row of rows.results) {
    const content = nfc(row.content_nfc);
    const doc: KnowledgeDoc = {
      id: `chunk:${row.id}`,
      title: row.title,
      text: content,
      tier: 'file',
      sha256: sha256(content),
    };
    index.upsert(doc);
    const hit: KnowledgeHit = {
      docId: doc.id,
      title: row.title,
      tier: 'file',
      chunk: 0,
      text: content,
      score: 0,
      via: 'local',
    };
    byKey.set(keyOf(hit), hit);
    if (queryVec && row.embedding_json) {
      try {
        vectorScores.push([
          keyOf(hit),
          cosine(queryVec[0], JSON.parse(row.embedding_json) as number[]),
        ]);
      } catch {
        // a corrupt vector only drops this chunk from the semantic ranking
      }
    }
  }
  const lexical = index.search(input.text, topK * 3);
  for (const hit of lexical) byKey.set(keyOf(hit), hit);
  for (const hit of remote) byKey.set(keyOf(hit), hit);
  const semantic = vectorScores
    .sort((a, b) => b[1] - a[1])
    .slice(0, topK * 3)
    .map(([key]) => key);
  const fused = rrfFuse([lexical.map(keyOf), semantic, remote.map(keyOf)]);
  return [...fused.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, topK)
    .flatMap(([key, score]) => {
      const hit = byKey.get(key);
      return hit ? [{ ...hit, score }] : [];
    });
}

async function remoteHits(env: Env, query: string, count: number): Promise<KnowledgeHit[]> {
  const config = weknoraConfigFromEnv({ ...env } as unknown as NodeJS.ProcessEnv);
  if (!config) return [];
  try {
    return await createWeknoraClient(config).search(query, count);
  } catch {
    return [];
  }
}

/** The `#KHO_TRI_THUC_CHUNG` block injected into every chat turn of every topic. */
export async function retrieveKnowledgeBlock(env: Env, input: RetrievalInput): Promise<string> {
  try {
    return formatKnowledgeBlock(await retrieveHits(env, input));
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'warn',
        msg: 'knowledge retrieval failed',
        name: (error as Error)?.name,
      }),
    );
    return '';
  }
}
