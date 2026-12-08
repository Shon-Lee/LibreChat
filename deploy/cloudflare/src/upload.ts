import type { CeoFile } from 'librechat-data-provider';
import type { CeoScope } from '../vendor/db-types';
import { extractKnowledgeText, ingestKnowledge } from './edge-knowledge';

const extOf = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot).toLowerCase();
};

/** After the handler stored the file row, push its text into the company knowledge vault. */
export async function ingestUploadedFile(
  env: Env,
  scope: CeoScope,
  file: Pick<CeoFile, 'id' | 'name'>,
  bytes: Uint8Array,
): Promise<{ chunks: number; embedded: boolean }> {
  try {
    const text = await extractKnowledgeText(file.name, extOf(file.name), bytes);
    if (!text.trim()) return { chunks: 0, embedded: false };
    return await ingestKnowledge(env, scope, file, text);
  } catch (error) {
    console.error(
      JSON.stringify({ level: 'warn', msg: 'knowledge ingest failed', name: (error as Error)?.name }),
    );
    return { chunks: 0, embedded: false };
  }
}
