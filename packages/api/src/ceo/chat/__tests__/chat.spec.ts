import { join } from 'path';
import { readFileSync } from 'fs';
import type { aop } from 'librechat-data-provider';
import type { ResearchClient, ResearchCallOptions } from '../../research/client';
import type { AiCallOptions, CeoAiClient } from '../../ai/types';
import type { ChatDeps } from '../run';
import { parseChatRequest } from '../parse';
import { adviseChat } from '../run';

type Done = Extract<aop.AiChatEvent, { type: 'done' }>;

const load = (name: string): aop.Dossier => JSON.parse(readFileSync(join(__dirname, 'fixtures', `${name}.json`), 'utf8'));
const pnj = load('pnj');
const bmp = load('bmp');

const NOW = new Date('2026-12-11T08:00:00Z');

interface Fakes {
  deps: ChatDeps;
  aiCalls: AiCallOptions[];
  webCalls: ResearchCallOptions[];
}

function fakes(opts: {
  dossier: aop.Dossier | null;
  ai?: string | ((o: AiCallOptions) => string);
  web?: { text: string; urls: string[]; progress?: Array<{ kind: 'search'; query: string } | { kind: 'read'; url: string }> };
  page?: string | null;
}): Fakes {
  const aiCalls: AiCallOptions[] = [];
  const webCalls: ResearchCallOptions[] = [];
  const ai: CeoAiClient | undefined = opts.ai
    ? {
        async text(o) {
          aiCalls.push(o);
          const value = typeof opts.ai === 'function' ? opts.ai(o) : (opts.ai as string);
          return { value, model: 'fake-model', usage: { input: 1000, output: 100 } };
        },
        async json() {
          throw new Error('not used');
        },
      }
    : undefined;
  const research: ResearchClient | undefined = opts.web
    ? {
        async search(o) {
          webCalls.push(o);
          for (const p of opts.web?.progress ?? []) o.onProgress?.(p);
          return { text: opts.web?.text ?? '', observedUrls: opts.web?.urls ?? [], model: 'fake-web', usage: { input: 5000, output: 400 } };
        },
      }
    : undefined;
  return {
    aiCalls,
    webCalls,
    deps: {
      ai,
      research,
      dossier: opts.dossier,
      readPage: opts.page === undefined ? undefined : async () => opts.page ?? null,
      now: () => NOW,
    },
  };
}

async function ask(f: Fakes, question: string, extra: Partial<{ history: aop.AiChatTurn[]; facts: string[] }> = {}): Promise<{ done: Done; steps: aop.AiChatStep[] }> {
  const input = parseChatRequest({ question, stream: true, history: extra.history ?? [], facts: extra.facts ?? [] });
  if (!input) throw new Error('invalid request');
  const events: aop.AiChatEvent[] = [];
  await adviseChat(f.deps, input, (e) => events.push(e));
  const done = events.filter((e): e is Done => e.type === 'done');
  expect(done).toHaveLength(1);
  expect(events[events.length - 1].type).toBe('done');
  return { done: done[0], steps: events.filter((e): e is Extract<aop.AiChatEvent, { type: 'step' }> => e.type === 'step') };
}

describe('chat: câu hỏi hồ sơ trả lời được, không gọi web', () => {
  it('trả lời hướng bị bỏ từ F4, dẫn mã yếu tố và nguồn, không tìm web', async () => {
    const f = fakes({
      dossier: pnj,
      ai: 'TRẢ LỜI\n- Hướng xuất khẩu chưa được giữ vì còn chờ một số từ anh/chị về doanh thu xuất khẩu (F4).',
      web: { text: 'không được gọi', urls: [] },
    });
    const { done, steps } = await ask(f, 'Tại sao hướng xuất khẩu bị bỏ?');
    expect(f.webCalls).toHaveLength(0);
    expect(f.aiCalls).toHaveLength(1);
    expect(done.route).toBe('dossier');
    expect(done.source).toBe('ai');
    expect(done.answer).toContain('(F4)');
    expect(done.citations.some((c) => c.kind === 'dossier' && c.elementId === 'F4')).toBe(true);
    expect(steps.some((s) => s.phase === 'dossier')).toBe(true);
    expect(f.aiCalls[0].user).toContain('[F4]');
    expect(done.usage).toEqual({ input: 1000, output: 100, calls: 1 });
  });
});

describe('chat: câu hỏi cần web', () => {
  const url = 'https://sjc.com.vn/giavang';
  const web = {
    text: `Giá vàng miếng SJC niêm yết bán ra 90,5 triệu đồng một lượng, ngày 11/12/2026 (${url}).`,
    urls: [url],
    progress: [
      { kind: 'search' as const, query: 'giá vàng miếng SJC hôm nay' },
      { kind: 'read' as const, url },
    ],
  };

  it('tin mới đi thẳng ra web, hiện tiến độ, mỗi số có trang và ngày', async () => {
    const f = fakes({ dossier: pnj, ai: 'TRẢ LỜI\nkhông được gọi', web, page: 'Giá bán ra: 90,5 triệu đồng/lượng. Cập nhật 11/12/2026.' });
    const { done, steps } = await ask(f, 'Giá vàng miếng SJC hôm nay thế nào?');
    expect(f.aiCalls).toHaveLength(0);
    expect(f.webCalls).toHaveLength(1);
    expect(done.route).toBe('web');
    expect(done.answer).toContain('90,5 triệu');
    expect(done.answer).toContain(url);
    expect(done.citations).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'web', url, publishedAt: '11/12/2026' })]));
    expect(steps.some((s) => s.phase === 'search' && /giá vàng/.test(s.label))).toBe(true);
    expect(steps.some((s) => s.phase === 'read')).toBe(true);
    expect(done.usage?.calls).toBe(1);
  });

  it('hồ sơ nói "cần web" thì lượt hai tìm đúng câu đó', async () => {
    const f = fakes({ dossier: pnj, ai: 'CẦN WEB: Bảo Tín Minh Châu mở thêm cửa hàng', web: { ...web, text: `Bảo Tín Minh Châu mở thêm cửa hàng, theo tin ngày 10/12/2026 (${url}).` }, page: 'Bảo Tín Minh Châu mở thêm cửa hàng.' });
    const { done } = await ask(f, 'Đối thủ Bảo Tín Minh Châu có gì mới về cửa hàng không?');
    expect(f.aiCalls).toHaveLength(1);
    expect(f.webCalls).toHaveLength(1);
    expect(f.webCalls[0].input).toContain('Bảo Tín Minh Châu mở thêm cửa hàng');
    expect(done.route).toBe('web');
    expect(done.usage).toEqual({ input: 6000, output: 500, calls: 2 });
  });

  it('địa chỉ mô hình chưa hề mở bị bỏ, số không có ở trang bị bỏ', async () => {
    const f = fakes({
      dossier: null,
      web: { text: `- Giá bán ra 90,5 triệu đồng một lượng, ngày 11/12/2026 (${url}).\n- Giá bán ra 99 triệu đồng một lượng, ngày 11/12/2026 (https://bia.example/khong-mo).`, urls: [url] },
      page: 'Giá bán ra: 90,5 triệu đồng/lượng.',
    });
    const { done } = await ask(f, 'Giá vàng SJC hiện nay là bao nhiêu?');
    expect(done.answer).toContain('90,5 triệu');
    expect(done.answer).not.toContain('99 triệu');
    expect(done.checks).toContain('web_urls');
  });

  it('liên kết markdown thành địa chỉ trần, trích dẫn lặp bị bỏ', async () => {
    const f = fakes({
      dossier: null,
      web: { text: `Giá bán ra 90,5 triệu đồng một lượng, ngày 11/12/2026 (${url}). ([sjc.com.vn](${url}))`, urls: [url] },
      page: 'Giá bán ra: 90,5 triệu đồng/lượng.',
    });
    const { done } = await ask(f, 'Giá vàng SJC hiện nay là bao nhiêu?');
    expect(done.answer).not.toContain('](');
    expect(done.answer.split(url)).toHaveLength(2);
  });

  it('không có công cụ web thì trả lời từ hồ sơ, nói rõ', async () => {
    const f = fakes({ dossier: pnj });
    const { done, steps } = await ask(f, 'Giá vàng hôm nay thế nào?');
    expect(done.source).toBe('template');
    expect(steps.some((s) => /Chưa bật tìm web/.test(s.label))).toBe(true);
  });
});

describe('chat: tiền do code tính', () => {
  it('đủ tiền mở 10 cửa hàng: trần E1 và phép nhân do code, số bịa của mô hình bị bỏ', async () => {
    const f = fakes({
      dossier: pnj,
      ai: 'TRẢ LỜI\n- Cam kết tối thiểu là 150 tỷ đồng nên tiền dùng được vẫn đủ.\n- Anh/chị sẽ còn dư 999 tỷ đồng sau khi mở.',
    });
    const { done } = await ask(f, 'Nếu tôi mở thêm 10 cửa hàng, mỗi cửa hàng khoảng 15 tỷ, thì tiền có đủ không?');
    const text = done.computed.map((c) => c.text).join(' | ');
    expect(text).toContain('Trần tiền dùng được');
    expect(text).toContain('10 cửa hàng × 15 tỷ đồng mỗi cửa hàng (anh/chị nói) = 150 tỷ đồng');
    expect(text).toMatch(/Tiền dùng được lớn hơn cam kết/);
    expect(done.answer).toContain('150 tỷ');
    expect(done.answer).not.toContain('999');
    expect(done.checks).toContain('sourced_or_asked');
    expect(f.aiCalls[0].user).toContain('PHÉP TÍNH');
  });
});

describe('chat: số không có thì hỏi', () => {
  it('chưa biết chi phí mỗi nhà máy: tính phần có, hỏi đúng một câu cho phần thiếu', async () => {
    const f = fakes({ dossier: bmp, ai: 'TRẢ LỜI\n- Tôi chưa tính được vì thiếu chi phí mỗi nhà máy.' });
    const { done } = await ask(f, 'Nếu tôi mở thêm 3 nhà máy thì tiền có đủ không?');
    expect(done.computed.some((c) => c.label === 'Tiền dùng được')).toBe(true);
    expect(done.computed.some((c) => /nhà máy/.test(c.text))).toBe(false);
    expect(done.asks).toHaveLength(1);
    expect(done.asks[0].question).toMatch(/nhà máy mới/);
    expect(done.asks[0].unit).toBe('tỷ đồng');
    expect(done.answer).toContain(done.asks[0].question);
  });

  it('số của chính công ty chưa có và chủ chưa nói: hỏi, không gọi mô hình, không lấy số cả nước thay', async () => {
    const f = fakes({ dossier: null, ai: 'TRẢ LỜI\nkhông được gọi', web: { text: 'không được gọi', urls: [] } });
    const { done } = await ask(f, 'Tiền mặt của tôi hiện có bao nhiêu?');
    expect(f.aiCalls).toHaveLength(0);
    expect(f.webCalls).toHaveLength(0);
    expect(done.route).toBe('owner');
    expect(done.asks).toHaveLength(1);
    expect(done.asks[0].unit).toBe('tỷ đồng');
    expect(done.checks).toContain('own_scale');
  });
});

describe('chat: nhiều lượt, lời chủ sửa được giữ', () => {
  it('lượt 1 giữ dữ kiện chủ nói; lượt 2 tính bằng số đó, không bằng số hồ sơ', async () => {
    const turn1 = fakes({ dossier: pnj, ai: 'TRẢ LỜI\n- Tôi ghi nhận tiền mặt của anh/chị.' });
    const first = await ask(turn1, 'Anh nói tiền mặt tôi 1.242 tỷ là sai, tiền mặt của tôi chỉ có 40 tỷ.');
    expect(first.done.ownerFacts.some((x) => /40 tỷ/.test(x))).toBe(true);

    const turn2 = fakes({ dossier: pnj, ai: (o) => `TRẢ LỜI\n- ${o.user.includes('Thiếu 10 tỷ đồng') ? 'Thiếu 10 tỷ đồng so với tiền dùng được' : 'không thấy phép tính'}.` });
    const { done } = await ask(turn2, 'Vậy mở thêm 5 cửa hàng, mỗi cửa hàng 10 tỷ thì đủ không?', { facts: first.done.ownerFacts });
    const text = done.computed.map((c) => c.text).join(' | ');
    expect(text).toContain('40 tỷ đồng tiền mặt (anh/chị nói)');
    expect(text).toContain('Thiếu 10 tỷ đồng so với tiền dùng được');
    expect(text).not.toContain('Trần tiền dùng được');
    expect(done.answer).toContain('Thiếu 10 tỷ đồng');
  });

  it('lời chủ trong lịch sử cũng là dữ kiện khi client chưa gửi facts', async () => {
    const f = fakes({ dossier: pnj, ai: 'TRẢ LỜI\n- Đã tính.' });
    const history: aop.AiChatTurn[] = [
      { role: 'owner', text: 'Tiền mặt của tôi hiện có 40 tỷ.' },
      { role: 'adviser', text: 'Đã ghi nhận.' },
    ];
    const { done } = await ask(f, 'Mở thêm 5 cửa hàng, mỗi cửa hàng 10 tỷ thì sao?', { history });
    expect(done.computed.map((c) => c.text).join(' ')).toContain('40 tỷ đồng tiền mặt (anh/chị nói)');
  });
});

describe('chat: own_scale và phạm vi', () => {
  it('số của đối thủ hay cả nước không đứng làm số của công ty; câu nói rõ của đối thủ giữ lại', async () => {
    const f = fakes({
      dossier: bmp,
      ai: [
        'TRẢ LỜI',
        '- Công ty mình có doanh thu 6.750,82 tỷ đồng năm 2025.',
        '- Công ty mình tăng trưởng 9,95% so với cùng kỳ.',
        '- Đối thủ Nhựa Thiếu niên Tiền Phong có doanh thu thuần hợp nhất 6.750,82 tỷ đồng năm 2025 (B10).',
      ].join('\n'),
    });
    const { done } = await ask(f, 'Doanh thu công ty tôi so với đối thủ thế nào?');
    expect(done.answer).not.toContain('Công ty mình có doanh thu');
    expect(done.answer).not.toContain('Công ty mình tăng trưởng');
    expect(done.answer).toContain('Đối thủ Nhựa Thiếu niên Tiền Phong');
    expect(done.checks).toContain('own_scale');
  });

  it('mọi câu bị bỏ thì rơi về bản dựng bằng code từ hồ sơ, có mã yếu tố', async () => {
    const f = fakes({ dossier: bmp, ai: 'TRẢ LỜI\n- Doanh thu của công ty mình là 12.345 tỷ đồng.' });
    const { done } = await ask(f, 'Doanh thu công ty tôi so với đối thủ thế nào?');
    expect(done.source).toBe('template');
    expect(done.answer).not.toContain('12.345');
    expect(done.answer).toMatch(/\((?:B10|C6)\)/);
  });

  it('lỗi mô hình thì rơi về bản dựng, không báo lỗi', async () => {
    const f = fakes({ dossier: bmp });
    f.deps.ai = {
      async text() {
        const { CeoAiError } = await import('../../ai/types');
        throw new CeoAiError('CEO_AI_UNAVAILABLE', 'x');
      },
      async json() {
        throw new Error('x');
      },
    };
    const { done } = await ask(f, 'Đối thủ của tôi là ai?');
    expect(done.source).toBe('template');
  });
});

describe('chat: thông tin cá nhân', () => {
  it('lọc ở chỗ đọc yêu cầu: câu hỏi, lượt trước và dữ kiện đều sạch trước khi tới mô hình hay câu tìm web', async () => {
    const input = parseChatRequest({
      question: 'Giá vàng hôm nay? Liên hệ tôi qua 0912345678 hay chu@example.com',
      stream: true,
      history: [{ role: 'owner', text: 'Số của tôi 0987654321' }],
      facts: ['Email chu@example.com'],
    });
    expect(input).not.toBeNull();
    const blob = JSON.stringify(input);
    expect(blob).not.toMatch(/0912345678|0987654321|chu@example\.com/);

    const url = 'https://sjc.com.vn/giavang';
    const f = fakes({ dossier: null, web: { text: `Giá 90,5 triệu đồng ngày 11/12/2026 (${url}).`, urls: [url] }, page: 'Giá 90,5 triệu đồng.' });
    await adviseChat(f.deps, input as NonNullable<typeof input>, () => undefined);
    expect(f.webCalls[0].input).not.toMatch(/0912345678|0987654321|chu@example\.com/);
  });

  it('yêu cầu sai dạng bị từ chối', () => {
    expect(parseChatRequest({ question: '', stream: true })).toBeNull();
    expect(parseChatRequest({ question: 'a', stream: false })).toBeNull();
    expect(parseChatRequest({ question: 'a', stream: true, history: Array.from({ length: 9 }, () => ({ role: 'owner', text: 'x' })) })).toBeNull();
  });
});
