import type { KnowledgeDoc, KnowledgeHit, WeknoraClient } from './index';
import {
  KNOWLEDGE_HEADING,
  RRF_K,
  CHUNK_TOKENS,
  CHUNK_OVERLAP,
  WEKNORA_DEFAULT_URL,
  createKnowledgeIndex,
  createHybridRetriever,
  createCompanyKnowledge,
  createWeknoraClient,
  weknoraConfigFromEnv,
  formatKnowledgeBlock,
  parseKnowledge,
  chunkText,
  rrfFuse,
  csvToText,
  sheetToText,
  pagesToText,
} from './index';
import { ceoTestCompany, ceoTestInput } from '../fixtures.helper';

const textDoc = (id: string, title: string, text: string): KnowledgeDoc =>
  parseKnowledge({ id, title, tier: 'file', input: { kind: 'text', text } }) as KnowledgeDoc;

describe('coordinate-aware parser', () => {
  it('writes every Excel cell with its coordinate under the sheet name', () => {
    const text = sheetToText([
      {
        name: 'Công nợ',
        rows: [
          ['Khách', 'Số tiền'],
          ['An Phát', 300000000],
        ],
      },
    ]);
    expect(text).toBe('[Công nợ] A1=Khách | B1=Số tiền\n[Công nợ] A2=An Phát | B2=300000000');
  });

  it('marks PDF pages and reads CSV rows as cells', () => {
    expect(pagesToText(['Điều khoản thanh toán 30 ngày.', 'Phụ lục giá.'])).toContain('[page 1]');
    expect(csvToText('khach,no\n"An, Phát",300', 'nợ')).toBe(
      '[nợ] A1=khach | B1=no\n[nợ] A2=An, Phát | B2=300',
    );
  });

  it('hashes normalized text so equal content has an equal SHA-256 and empty files give null', () => {
    const a = textDoc('a', 'A', 'Khách nợ 300 triệu');
    const b = textDoc('b', 'B', 'Khách nợ 300 triệu');
    expect(a.sha256).toBe(b.sha256);
    expect(a.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(
      parseKnowledge({ id: 'x', title: 'x', tier: 'B1', input: { kind: 'text', text: '  ' } }),
    ).toBeNull();
  });
});

describe('local hybrid index', () => {
  it('chunks long text at 384 tokens with 48 overlap', () => {
    const words = Array.from({ length: 800 }, (_, i) => `w${i}`).join(' ');
    const chunks = chunkText(words);
    expect(chunks.length).toBe(3);
    expect(chunks[0].split(/\s+/)).toHaveLength(CHUNK_TOKENS);
    expect(chunks[1].split(/\s+/)[0]).toBe(`w${CHUNK_TOKENS - CHUNK_OVERLAP}`);
  });

  it('dedups identical content by SHA-256 and upsert replaces a changed document', () => {
    const index = createKnowledgeIndex();
    expect(index.add(textDoc('a', 'A', 'Tiền mặt còn 1 tỷ'))).toBe(true);
    expect(index.add(textDoc('b', 'B', 'Tiền mặt còn 1 tỷ'))).toBe(false);
    expect(index.size()).toBe(1);
    index.upsert(textDoc('a', 'A', 'Tiền mặt còn 2 tỷ'));
    expect(index.search('tiền mặt', 3)[0].text).toContain('2 tỷ');
    expect(index.size()).toBe(1);
  });

  it('ranks the Vietnamese passage that matches the question first, accents composed or not', () => {
    const index = createKnowledgeIndex();
    index.add(textDoc('debt', 'Công nợ', 'Khách An Phát nợ quá hạn 45 ngày, tổng 300 triệu đồng.'));
    index.add(textDoc('hr', 'Nhân sự', 'Tổ kho có 6 người, tăng ca mỗi cuối tuần.'));
    index.add(textDoc('price', 'Giá', 'Bảng giá thùng carton ba lớp theo mét vuông.'));
    const hits = index.search('khách nào nợ quá hạn'.normalize('NFD'), 3);
    expect(hits[0].docId).toBe('debt');
    expect(hits[0].via).toBe('local');
    expect(index.search('xyzzy không tồn tại', 3)).toEqual([]);
  });

  it('fuses rankings by reciprocal rank with k=60', () => {
    expect(RRF_K).toBe(60);
    const fused = rrfFuse([
      ['a', 'b'],
      ['b', 'a'],
    ]);
    expect(fused.get('a')).toBeCloseTo(1 / 61 + 1 / 62);
    expect(fused.get('a')).toBeCloseTo(fused.get('b') as number);
  });
});

describe('WeKNora client', () => {
  const config = { url: 'https://kb.example.test', apiKey: 'secret', kbId: 'kb 1' };

  it('reads the env and requires explicit WEKNORA_URL, WEKNORA_API_KEY and WEKNORA_KB_ID', () => {
    expect(WEKNORA_DEFAULT_URL).toBe('');
    expect(weknoraConfigFromEnv({} as NodeJS.ProcessEnv)).toBeNull();
    expect(weknoraConfigFromEnv({ WEKNORA_API_KEY: 'k' } as NodeJS.ProcessEnv)).toBeNull();
    expect(
      weknoraConfigFromEnv({ WEKNORA_API_KEY: 'k', WEKNORA_KB_ID: 'kb' } as NodeJS.ProcessEnv),
    ).toBeNull();
    expect(
      weknoraConfigFromEnv({
        WEKNORA_URL: 'https://kb.example.test',
        WEKNORA_API_KEY: 'k',
        WEKNORA_KB_ID: 'kb',
      } as NodeJS.ProcessEnv),
    ).toEqual({ url: 'https://kb.example.test', apiKey: 'k', kbId: 'kb' });
  });

  it('posts one hybrid-search request with the calibrated thresholds', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          data: [
            { id: 'c1', content: 'Điều khoản 30 ngày', knowledge_title: 'Hợp đồng', score: 0.8 },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const hits = await createWeknoraClient(config, { fetch: fetchFake }).search(
      'hạn thanh toán',
      4,
    );
    expect(calls[0].url).toBe(
      'https://kb.example.test/api/v1/knowledge-bases/kb%201/hybrid-search',
    );
    expect(calls[0].init.method).toBe('POST');
    expect((calls[0].init.headers as Record<string, string>)['X-API-Key']).toBe('secret');
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
      query_text: 'hạn thanh toán',
      vector_threshold: 0.15,
      keyword_threshold: 0.3,
      match_count: 4,
    });
    expect(hits[0]).toMatchObject({ title: 'Hợp đồng', via: 'weknora', score: 0.8 });
  });

  it('refuses plain http and soft-fails to no hits', async () => {
    expect(() => createWeknoraClient({ ...config, url: 'http://kb.example.test' })).toThrow(
      /https/,
    );
    const down = (async () => new Response('no', { status: 500 })) as unknown as typeof fetch;
    expect(await createWeknoraClient(config, { fetch: down }).search('x')).toEqual([]);
    const boom = (async () => {
      throw new Error('network');
    }) as unknown as typeof fetch;
    expect(await createWeknoraClient(config, { fetch: boom }).search('x')).toEqual([]);
  });
});

describe('hybrid retriever and company store', () => {
  const remoteHit: KnowledgeHit = {
    docId: 'kb-1',
    title: 'Kho chung',
    tier: 'B3',
    chunk: 0,
    text: 'Hợp đồng mẫu: thanh toán 30 ngày.',
    score: 0.9,
    via: 'weknora',
  };
  const remote: WeknoraClient = { search: async () => [remoteHit] };

  it('keeps local-only results when WeKNORA returns nothing', async () => {
    const retriever = createHybridRetriever({ weknora: { search: async () => [] } });
    retriever.index.add(textDoc('debt', 'Công nợ', 'Khách An Phát nợ 300 triệu'));
    const hits = await retriever.retrieve('khách nợ', 3);
    expect(hits.map((hit) => hit.via)).toEqual(['local']);
  });

  it('fuses remote and local hits into one ranked list', async () => {
    const retriever = createHybridRetriever({ weknora: remote });
    retriever.index.add(textDoc('debt', 'Công nợ', 'Khách An Phát nợ 300 triệu, thanh toán chậm'));
    const hits = await retriever.retrieve('thanh toán', 5);
    expect(hits.map((hit) => hit.via).sort()).toEqual(['local', 'weknora']);
  });

  it('masks the WeKNORA query with the company directory of the turn', async () => {
    const queries: string[] = [];
    const knowledge = createCompanyKnowledge({
      weknora: {
        search: async (query) => {
          queries.push(query);
          return [];
        },
      },
    });
    const company = ceoTestCompany();
    const base = ceoTestInput('Dũng nợ 300 triệu', { company });
    await knowledge.contextFor({
      ...base,
      directory: { names: ['Nguyễn Văn Dũng'] },
      files: [],
      plan: null,
    });
    expect(queries).toEqual(['[KH_1] nợ 300 triệu']);
  });

  it('formats cited chunks under the shared heading', () => {
    expect(formatKnowledgeBlock([])).toBe('');
    const block = formatKnowledgeBlock([remoteHit]);
    expect(block.startsWith(KNOWLEDGE_HEADING)).toBe(true);
    expect(block).toContain('[1] (B3) Kho chung: Hợp đồng mẫu');
  });

  it('serves every thread of one company from one store built from its files and notes', async () => {
    const knowledge = createCompanyKnowledge({ weknora: null });
    const company = ceoTestCompany();
    const base = ceoTestInput('khách nào nợ lâu nhất', { company });
    const file = {
      id: 'f1',
      name: 'cong-no.xlsx',
      readStatus: 'read',
      summary: 'Khách An Phát nợ quá hạn 45 ngày.',
      numbers: [{ label: 'Nợ An Phát', value: 300000000, unit: 'VND', where: '[Công nợ] B2' }],
    } as unknown as Parameters<typeof knowledge.contextFor>[0]['files'][number];
    const first = await knowledge.contextFor({ ...base, files: [file], plan: null });
    expect(first).toContain(KNOWLEDGE_HEADING);
    expect(first).toContain('An Phát');
    expect(first).toContain('[Công nợ] B2');
    const second = await knowledge.contextFor({
      ...base,
      files: [],
      plan: null,
      text: 'nợ An Phát',
    });
    expect(second).toContain('An Phát');
  });
});
