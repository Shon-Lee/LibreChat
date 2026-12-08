import type { KnowledgeDoc, KnowledgeTier } from './parse';
import { nfc } from './parse';

/** Chunk size and overlap in tokens (words), the contract shared with the WeKnora pipeline. */
export const CHUNK_TOKENS = 384;
export const CHUNK_OVERLAP = 48;
/** Reciprocal-rank-fusion constant (local_search.py RRF_K). */
export const RRF_K = 60;

const TOKEN_RE = /[\p{L}\p{N}]+/gu;

/** Lower-cases but keeps diacritics: folding would merge bán, bạn and ban. */
export function tokenize(text: string): string[] {
  return nfc(text).toLowerCase().match(TOKEN_RE) ?? [];
}

export function chunkText(text: string): string[] {
  const words = nfc(text).split(/\s+/).filter(Boolean);
  if (words.length <= CHUNK_TOKENS) {
    return words.length ? [words.join(' ')] : [];
  }
  const chunks: string[] = [];
  const step = CHUNK_TOKENS - CHUNK_OVERLAP;
  for (let start = 0; start < words.length; start += step) {
    chunks.push(words.slice(start, start + CHUNK_TOKENS).join(' '));
    if (start + CHUNK_TOKENS >= words.length) {
      break;
    }
  }
  return chunks;
}

export interface KnowledgeHit {
  docId: string;
  title: string;
  tier: KnowledgeTier;
  chunk: number;
  text: string;
  score: number;
  via: 'local' | 'weknora';
}

interface Chunk {
  docId: string;
  title: string;
  tier: KnowledgeTier;
  chunk: number;
  text: string;
  terms: Map<string, number>;
  length: number;
}

export function rrfFuse(rankings: string[][], k: number = RRF_K): Map<string, number> {
  const scores = new Map<string, number>();
  for (const ranking of rankings) {
    ranking.forEach((key, rank) => scores.set(key, (scores.get(key) ?? 0) + 1 / (k + rank + 1)));
  }
  return scores;
}

export interface KnowledgeIndex {
  /** Adds a document; returns false when identical content (SHA-256) is already stored. */
  add(doc: KnowledgeDoc): boolean;
  /** Replaces a document id's content (used when a plan or flow changes). */
  upsert(doc: KnowledgeDoc): void;
  size(): number;
  search(query: string, topK?: number): KnowledgeHit[];
}

/** In-process chunk index: BM25 and TF-IDF cosine rankings fused by reciprocal rank. */
export function createKnowledgeIndex(): KnowledgeIndex {
  let chunks: Chunk[] = [];
  const seenHashes = new Map<string, string>();
  const docHash = new Map<string, string>();
  let df = new Map<string, number>();
  let totalLength = 0;

  function rebuildStats(): void {
    df = new Map();
    totalLength = 0;
    for (const chunk of chunks) {
      totalLength += chunk.length;
      for (const term of chunk.terms.keys()) {
        df.set(term, (df.get(term) ?? 0) + 1);
      }
    }
  }

  function addChunks(doc: KnowledgeDoc): void {
    chunkText(doc.text).forEach((text, chunk) => {
      const tokens = tokenize(text);
      const terms = new Map<string, number>();
      for (const token of tokens) {
        terms.set(token, (terms.get(token) ?? 0) + 1);
      }
      chunks.push({
        docId: doc.id,
        title: doc.title,
        tier: doc.tier,
        chunk,
        text,
        terms,
        length: tokens.length,
      });
    });
    seenHashes.set(doc.sha256, doc.id);
    docHash.set(doc.id, doc.sha256);
    rebuildStats();
  }

  function removeDoc(id: string): void {
    const hash = docHash.get(id);
    if (hash) {
      seenHashes.delete(hash);
    }
    docHash.delete(id);
    chunks = chunks.filter((chunk) => chunk.docId !== id);
  }

  const idf = (term: string) => {
    const n = chunks.length;
    return Math.log(1 + (n - (df.get(term) ?? 0) + 0.5) / ((df.get(term) ?? 0) + 0.5));
  };

  return {
    add(doc) {
      if (seenHashes.has(doc.sha256) || docHash.get(doc.id) === doc.sha256) {
        return false;
      }
      if (docHash.has(doc.id)) {
        removeDoc(doc.id);
      }
      addChunks(doc);
      return true;
    },
    upsert(doc) {
      if (docHash.get(doc.id) === doc.sha256) {
        return;
      }
      removeDoc(doc.id);
      seenHashes.delete(doc.sha256);
      addChunks(doc);
    },
    size: () => chunks.length,
    search(query, topK = 5) {
      const q = tokenize(query);
      if (!q.length || !chunks.length) {
        return [];
      }
      const avg = totalLength / chunks.length || 1;
      const qTerms = [...new Set(q)];
      const bm25: [number, number][] = [];
      const cosine: [number, number][] = [];
      const qWeights = new Map(qTerms.map((t) => [t, idf(t)]));
      const qNorm = Math.sqrt([...qWeights.values()].reduce((s, w) => s + w * w, 0)) || 1;
      chunks.forEach((chunk, i) => {
        let bm = 0;
        let dot = 0;
        let norm = 0;
        for (const [term, tf] of chunk.terms) {
          const w = (1 + Math.log(tf)) * idf(term);
          norm += w * w;
          const qw = qWeights.get(term);
          if (qw) {
            dot += w * qw;
            bm += (idf(term) * (tf * 2.5)) / (tf + 1.5 * (0.25 + (0.75 * chunk.length) / avg));
          }
        }
        if (bm > 0) {
          bm25.push([i, bm]);
        }
        if (dot > 0) {
          cosine.push([i, dot / ((Math.sqrt(norm) || 1) * qNorm)]);
        }
      });
      const rank = (list: [number, number][]) =>
        list.sort((a, b) => b[1] - a[1]).map(([i]) => String(i));
      const fused = rrfFuse([rank(bm25), rank(cosine)]);
      return [...fused.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, topK)
        .map(([key, score]) => {
          const chunk = chunks[Number(key)];
          return {
            docId: chunk.docId,
            title: chunk.title,
            tier: chunk.tier,
            chunk: chunk.chunk,
            text: chunk.text,
            score,
            via: 'local' as const,
          };
        });
    },
  };
}
