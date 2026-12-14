import { getDefaultStore } from 'jotai';
import { aop } from 'librechat-data-provider';
import {
  chatTarget,
  mergeFacts,
  chatHistory,
  pageTitle,
  sourceCount,
  uniqueCitations,
  askAnswerText,
  readChatEvent,
  notePause,
  noteResume,
  chatMemoryAtom,
  readChatMemory,
  chatFailureText,
  CHAT_FAILED_TEXT,
  CHAT_RATE_LIMITED_TEXT,
  RATE_LIMITED_CODE,
} from '../aop/chat';
import { readUnderstanding, readWebsiteMeta } from '../aop/ai';
import { parseBlock, splitBlocks } from '../research/stream';
import { researchAtom } from '../research/store';
import { newRecord } from '../research/state';

const turn = (
  role: aop.StudioChatTurn['role'],
  text: string,
  artifactId: aop.ArtifactId = 'today',
): aop.StudioChatTurn => ({ role, artifactId, text });

afterEach(() => getDefaultStore().set(researchAtom, {}));

describe('chat history and owner facts', () => {
  it('sends the last eight turns of the open document as owner and adviser lines', () => {
    const turns = [
      turn('user', 'câu ở tài liệu khác', 'growth'),
      ...Array.from({ length: 10 }, (_, i) => turn(i % 2 ? 'advisor' : 'user', `lượt ${i}`)),
      turn('advisor', '   '),
      turn('advisor', 'x'.repeat(2500)),
    ];
    const history = chatHistory(turns, 'today');
    expect(history).toHaveLength(aop.AI_CHAT_HISTORY_MAX);
    expect(history[0]).toEqual({ role: 'adviser', text: 'lượt 3' });
    expect(history[history.length - 1].role).toBe('adviser');
    expect(history[history.length - 1].text).toHaveLength(2000);
    expect(history.some((t) => t.text === 'câu ở tài liệu khác')).toBe(false);
  });

  it('keeps each fact once, word for word, the newest twenty', () => {
    expect(mergeFacts(['Biên gộp 18%'], [' Biên gộp 18% ', 'Doanh thu 120 tỷ'])).toEqual([
      'Biên gộp 18%',
      'Doanh thu 120 tỷ',
    ]);
    const many = Array.from({ length: 25 }, (_, i) => `số ${i}`);
    const kept = mergeFacts([], many);
    expect(kept).toHaveLength(aop.AI_CHAT_FACTS_MAX);
    expect(kept[0]).toBe('số 5');
    expect(mergeFacts([], ['y'.repeat(500)])[0]).toHaveLength(400);
  });

  it('writes the owner answer with its unit, and with its question when there are several', () => {
    const one = [{ question: 'Biên gộp là bao nhiêu?', unit: '%' }];
    expect(askAnswerText(one, 0, ' 18 ')).toBe('18 %');
    const two = [...one, { question: 'Có bao nhiêu khách?' }];
    expect(askAnswerText(two, 1, '40')).toBe('Có bao nhiêu khách? 40');
  });
});

describe('what the chat reads', () => {
  it('asks the finished job of the site when there is one, else the site', () => {
    const profile = { sourceInput: 'https://www.pnj.com.vn/gioi-thieu' };
    expect(chatTarget('co', { sourceInput: 'Cơ khí Minh Hùng' })).toEqual({});
    expect(chatTarget('co', profile)).toEqual({ host: 'pnj.com.vn' });
    const rec = { ...newRecord('https://pnj.com.vn', 'pnj.com.vn', 0), jobId: 'job-7' };
    getDefaultStore().set(researchAtom, { co: { ...rec, status: 'running' } });
    expect(chatTarget('co', profile)).toEqual({ host: 'pnj.com.vn' });
    getDefaultStore().set(researchAtom, { co: { ...rec, status: 'done' } });
    expect(chatTarget('co', profile)).toEqual({ jobId: 'job-7' });
  });

  it('reads the stream events it can check and drops the rest', () => {
    const { events, rest } = splitBlocks<{ type: string }>(
      ': keepalive\n\nevent: step\ndata: {"type":"step","label":"Đang tìm","phase":"search"}\n\nevent: done\ndata: {"type":"do',
    );
    expect(rest).toBe('event: done\ndata: {"type":"do');
    expect(events.map(readChatEvent)).toEqual([
      { type: 'step', label: 'Đang tìm', phase: 'search' },
    ]);
    expect(parseBlock(': keepalive')).toBeNull();

    expect(readChatEvent({ type: 'step', label: 'x', phase: 'guess' })).toEqual({
      type: 'step',
      label: 'x',
    });
    expect(readChatEvent({ type: 'error' })).toEqual({ type: 'error', code: 'CEO_CHAT_FAILED' });
    expect(readChatEvent({ type: 'done', answer: '' })).toBeNull();
    const done = readChatEvent({
      type: 'done',
      answer: ' Trả lời. ',
      source: 'ai',
      route: 'web',
      citations: [
        { kind: 'web', title: 'Trang', url: 'javascript:alert(1)' },
        { kind: 'web', title: 'Bảng giá', url: 'https://a.vn/x', publishedAt: '03/2026' },
        { kind: 'dossier', elementId: 'B5', title: 'Thị phần' },
      ],
      asks: [{ question: 'Bao nhiêu?', unit: '%' }, { unit: '%' }],
      computed: [{ label: 'Tỷ lệ', text: '4%' }, { label: 'Thiếu' }],
      ownerFacts: ['Biên gộp 18%', 3],
    });
    expect(done).toMatchObject({
      answer: 'Trả lời.',
      route: 'web',
      citations: [
        { kind: 'web', title: 'Bảng giá', url: 'https://a.vn/x', publishedAt: '03/2026' },
        { kind: 'dossier', elementId: 'B5', title: 'Thị phần' },
      ],
      asks: [{ question: 'Bao nhiêu?', unit: '%' }],
      computed: [{ label: 'Tỷ lệ', text: '4%' }],
      ownerFacts: ['Biên gộp 18%'],
      checks: [],
    });
  });

  it('counts each source once, cited or read', () => {
    expect(
      sourceCount({
        citations: [
          { kind: 'web', title: 'A', url: 'https://a.vn/1' },
          { kind: 'web', title: 'A lần nữa', url: 'https://a.vn/1' },
          { kind: 'dossier', elementId: 'B5', title: 'Thị phần' },
        ],
        steps: [
          { label: 'Đọc', phase: 'read', source: { host: 'b.vn', title: 'B' } },
          { label: 'Đọc lại', phase: 'read', source: { host: 'b.vn', title: 'B' } },
          { label: 'Tính', phase: 'compute' },
        ],
      }),
    ).toBe(3);
  });

  it('keeps one chip per place a citation leads to', () => {
    const pdf = 'https://example.vn/bctc.pdf#page=4';
    const chips = uniqueCitations([
      { kind: 'web', title: 'Catalogue HDPE', url: 'https://tienphongnam.vn/catalogue/' },
      { kind: 'web', title: 'tienphongnam.vn', url: 'https://tienphongnam.vn/catalogue/' },
      { kind: 'dossier', elementId: 'E7', title: 'Báo cáo quý III', url: pdf },
      { kind: 'dossier', elementId: 'E1', title: 'Báo cáo quý III', url: pdf },
      { kind: 'dossier', elementId: 'C6', title: 'Tài sản cuối quý', url: `${pdf}5` },
      { kind: 'dossier', elementId: 'C6', title: 'Nợ vay', url: `${pdf}6` },
    ]);
    expect(chips.map((c) => c.elementId ?? c.title)).toEqual(['Catalogue HDPE', 'E7', 'E1', 'C6']);
  });

  it('names a web chip by its page, not only by its host', () => {
    const at = (title: string, url: string) => pageTitle({ title, url });
    expect(at('Bảng giá ống HDPE', 'https://tienphongnam.vn/bang-gia')).toBe('Bảng giá ống HDPE');
    expect(at('tienphongnam.vn', 'https://tienphongnam.vn/catalogue/catalogue-hdpe/')).toBe(
      'catalogue hdpe',
    );
    expect(at('www.tienphongnam.vn', 'https://www.tienphongnam.vn/')).toBe('Trang chủ');
    expect(at('', 'https://a.vn/tin-tuc/gia-pvc-thang-12.html')).toBe('gia pvc thang 12');
  });
});

describe('the paused AI service', () => {
  afterEach(() => getDefaultStore().set(chatMemoryAtom, {}));

  it('names the pause in place of the general sentence, for that code only', () => {
    expect(chatFailureText(aop.AI_QUOTA_CODE, true)).toBe(aop.AI_QUOTA_NOTICE);
    expect(chatFailureText(aop.AI_QUOTA_CODE)).toBe(aop.AI_QUOTA_ASK);
    expect(chatFailureText(RATE_LIMITED_CODE)).toBe(CHAT_RATE_LIMITED_TEXT);
    expect(chatFailureText('ANON_RATE_LIMITED')).toBe(CHAT_RATE_LIMITED_TEXT);
    expect(chatFailureText('CEO_CHAT_FAILED', true)).toBe(CHAT_FAILED_TEXT);
    expect(chatFailureText('CEO_CHAT_FAILED')).toBe(CHAT_FAILED_TEXT);
    expect(chatFailureText()).toBe(CHAT_FAILED_TEXT);
  });

  it('is news once until a call goes through again', () => {
    expect(notePause('co-1')).toBe(true);
    expect(notePause('co-1')).toBe(false);
    expect(notePause('co-2')).toBe(true);
    noteResume('co-1');
    expect(readChatMemory('co-1').paused).toBeUndefined();
    expect(notePause('co-1')).toBe(true);
  });

  it('keeps the code of a paused reply and drops any other', () => {
    const done = readChatEvent({
      type: 'done',
      answer: `Câu mẫu. ${aop.AI_QUOTA_REASON}`,
      source: 'template',
      code: aop.AI_QUOTA_CODE,
    });
    expect(done).toMatchObject({ type: 'done', code: aop.AI_QUOTA_CODE });
    expect(readChatEvent({ type: 'done', answer: 'x', code: 'OTHER' })).not.toHaveProperty('code');
    expect(readChatEvent({ type: 'error', code: aop.AI_QUOTA_CODE })).toEqual({
      type: 'error',
      code: aop.AI_QUOTA_CODE,
    });

    const understood = readUnderstanding({
      intent: 'correction',
      updates: [],
      source: 'rules',
      code: aop.AI_QUOTA_CODE,
      notice: aop.AI_QUOTA_REASON,
    });
    expect(understood).toMatchObject({ code: aop.AI_QUOTA_CODE, notice: aop.AI_QUOTA_REASON });
    expect(readUnderstanding({ updates: [], code: 'OTHER', notice: 'x' })).not.toHaveProperty(
      'notice',
    );

    const meta = readWebsiteMeta({
      model: 'rules',
      evidence: [],
      pagesRead: [],
      code: aop.AI_QUOTA_CODE,
      notice: aop.AI_QUOTA_REASON,
    });
    expect(meta).toMatchObject({ code: aop.AI_QUOTA_CODE, notice: aop.AI_QUOTA_REASON });
  });
});
