import type { aop } from 'librechat-data-provider';
import type { TitleReader } from '../pages';
import { shortCite, stripFiller, implicationOf, shortName } from '../style';
import { fakes, ask, pnj, bmp, IMPLY, pnjCash } from './kit.helper';
import { compareFor } from '../compare';
import { createSteps } from '../steps';
import { retrieve } from '../dossier';

describe('1. câu trả lời kết thúc bằng hệ quả với công ty, đặt cạnh số của chính công ty', () => {
  it('hỏi về đối thủ: khối SO SÁNH có số của họ (B10) và của Bình Minh (C6), kèm phép so do code', async () => {
    const f = fakes({ dossier: bmp, ai: `TRẢ LỜI\n- Nhựa Thiếu niên Tiền Phong có doanh thu thuần hợp nhất 6.750,82 tỷ đồng năm 2025 (B10).\n- Doanh thu thuần của Bình Minh là 5.509,58 tỷ đồng năm 2025 (C6).\n${IMPLY}` });
    const { done } = await ask(f, 'Nhựa Tiền Phong lớn cỡ nào so với mình?');
    const prompt = f.aiCalls[0].user;
    expect(prompt).toContain('SO SÁNH');
    expect(prompt).toMatch(/Đối thủ: Doanh thu thuần hợp nhất của Nhựa Thiếu niên Tiền Phong: 6\.750,82/);
    expect(prompt).toMatch(/Của chính công ty: Doanh thu thuần: 5\.509,58 tỷ đồng \(kỳ 2025/);
    expect(done.computed.find((c) => c.label === 'So doanh thu')?.text).toBe('doanh thu đối thủ gấp 1,23 lần doanh thu của công ty (cùng kỳ 2025)');
    expect(done.answer).toContain('5.509,58');
    expect(done.answer.split('\n').pop()).toBe(IMPLY);
  });

  it('hai số khác kỳ thì code nói chưa so thẳng, không chia', () => {
    const items = bmp.items.map((i) =>
      i.elementId === 'C6' ? { ...i, figures: (i.figures ?? []).filter((x) => !(x.label === 'Doanh thu thuần' && x.period !== '2024')) } : i,
    );
    const c = compareFor('Nhựa Tiền Phong lớn cỡ nào?', items, []);
    expect(c?.computed[0].text).toContain('khác nhau (đối thủ 2025, công ty 2024)');
    expect(c?.computed[0].text).not.toContain('gấp');
  });

  it('hồ sơ chưa có doanh thu của công ty: nói thiếu số nào và hỏi đúng số đó', async () => {
    const items = bmp.items.map((i) => (i.elementId === 'C6' ? { ...i, status: 'missing' as const, figures: [] } : i));
    const f = fakes({ dossier: { ...bmp, items }, ai: `TRẢ LỜI\n- Nhựa Thiếu niên Tiền Phong có doanh thu thuần hợp nhất 6.750,82 tỷ đồng năm 2025 (B10).\n${IMPLY}` });
    const { done } = await ask(f, 'Nhựa Tiền Phong lớn cỡ nào so với mình?');
    expect(f.aiCalls[0].user).toContain('hồ sơ chưa có doanh thu để so');
    expect(done.asks).toHaveLength(1);
    expect(done.asks[0].question).toMatch(/Doanh thu/);
    expect(done.answer).toContain(done.asks[0].question);
    // Lời mời trả lời đứng trước dòng hệ quả, dòng hệ quả vẫn là dòng cuối.
    expect(done.answer.split('\n').pop()).toBe(IMPLY);
  });

  it('mô hình quên dòng cuối: xin đúng dòng đó một lần, số trong dòng đi qua cùng kiểm', async () => {
    const closing = 'Với Bình Minh, điều này nghĩa là đối thủ lớn hơn một phần tư, nên anh/chị xem lại giá ống HDPE trước quý sau.';
    const f = fakes({
      dossier: bmp,
      ai: (o) => (o.system.includes('thiếu dòng cuối') ? closing : 'TRẢ LỜI\n- Nhựa Thiếu niên Tiền Phong có doanh thu thuần hợp nhất 6.750,82 tỷ đồng năm 2025 (B10).'),
    });
    const { done } = await ask(f, 'Nhựa Tiền Phong lớn cỡ nào so với mình?');
    expect(f.aiCalls).toHaveLength(2);
    expect(done.answer.split('\n').pop()).toBe(closing);
    expect(done.usage?.calls).toBe(2);
    expect(done.checks).not.toContain('no_implication');
  });

  it('dòng cuối mô hình viết thêm có số bịa: bị bỏ, câu trả lời vẫn đi, mã no_implication', async () => {
    const f = fakes({
      dossier: bmp,
      ai: (o) => (o.system.includes('thiếu dòng cuối') ? 'Với Bình Minh, điều này nghĩa là thiếu 999 tỷ đồng, nên anh/chị vay thêm.' : 'TRẢ LỜI\n- Nhựa Thiếu niên Tiền Phong có doanh thu thuần hợp nhất 6.750,82 tỷ đồng năm 2025 (B10).'),
    });
    const { done } = await ask(f, 'Nhựa Tiền Phong lớn cỡ nào so với mình?');
    expect(done.answer).not.toContain('999');
    expect(done.checks).toContain('no_implication');
    expect(done.answer).toContain('6.750,82');
  });

  it('nhận ra dòng hệ quả và tên ngắn của công ty', () => {
    expect(implicationOf(`- ý một\n${IMPLY}`)?.body).toBe('- ý một');
    expect(implicationOf('Chỉ có hai ý.\n- Với tôi thì không.')).toBeUndefined();
    expect(shortName('Công ty Cổ phần Nhựa Bình Minh')).toBe('Nhựa Bình Minh');
    expect(shortName('binhminhplastic.com.vn')).toBe('công ty anh/chị');
  });
});

describe('2. không mở đầu bằng lời nói việc mình sắp làm', () => {
  it.each([
    ['Tôi sẽ đối chiếu hồ sơ với các trang đã mở. Tiền Phong có doanh thu lớn hơn.', 'Tiền Phong có doanh thu lớn hơn.'],
    ['Tôi kiểm tra giá ống HDPE và chỉ dùng dữ kiện trên trang đã mở.\n- Giá HDPE tăng nhẹ.', '- Giá HDPE tăng nhẹ.'],
    ['Dưới đây là phần đối chiếu:\n- Tiền Phong lớn hơn.', '- Tiền Phong lớn hơn.'],
    ['Tôi đang rà các công bố mới của Tiền Phong; tôi chỉ dùng dữ kiện từ những trang đã mở.\nTiền Phong mở rộng ở miền Nam.', 'Tiền Phong mở rộng ở miền Nam.'],
    ['- Dư 1.174,8 tỷ đồng (E1; phép tính).\n- Lớn gấp 1,23 lần (B10, SO SÁNH).\n- Thêm một ý (PHÉP TÍNH).', '- Dư 1.174,8 tỷ đồng (E1).\n- Lớn gấp 1,23 lần (B10).\n- Thêm một ý.'],
    ['Tôi thấy Tiền Phong lớn hơn.', 'Tôi thấy Tiền Phong lớn hơn.'],
    ['Tôi sẽ kiểm tra lãi suất 10% rồi trả lời.', 'Tôi sẽ kiểm tra lãi suất 10% rồi trả lời.'],
  ])('%j', (input, want) => {
    expect(stripFiller(input)).toBe(want);
  });

  it('chỉ có lời mở đầu thì giữ lại, không trả về rỗng', () => {
    expect(stripFiller('Tôi sẽ kiểm tra giá.')).toBe('Tôi sẽ kiểm tra giá.');
  });

  it('trong lượt chat: câu trả lời của mô hình bắt đầu từ ý đầu', async () => {
    const f = fakes({ dossier: bmp, ai: `TRẢ LỜI\nTôi sẽ đối chiếu hồ sơ với trang đã mở. Nhựa Thiếu niên Tiền Phong có doanh thu thuần hợp nhất 6.750,82 tỷ đồng năm 2025 (B10).\n${IMPLY}` });
    const { done } = await ask(f, 'Nhựa Tiền Phong lớn cỡ nào so với mình?');
    expect(done.answer.startsWith('Nhựa Thiếu niên Tiền Phong')).toBe(true);
    expect(done.answer).not.toMatch(/Tôi sẽ đối chiếu/);
    expect(f.aiCalls[0].system).toMatch(/Câu đầu tiên là câu trả lời/);
  });
});

describe('3. một dạng trích dẫn: (tên miền, ngày), đường dẫn đầy đủ chỉ ở citations', () => {
  const url = 'https://nhuatienphong.vn/tin-tuc/doanh-thu-2025';
  it('cùng một đường dẫn hai lần trong một ý thành một trích dẫn', () => {
    const out = shortCite(`- Tiền Phong có doanh thu 6.750,82 tỷ đồng (${url}) theo tin ngày 13/06/2026 ${url}.`);
    expect(out.match(/nhuatienphong\.vn/g)).toHaveLength(1);
    expect(out).toContain('(nhuatienphong.vn, 13/06/2026)');
    expect(out).not.toContain('https://');
  });

  it('ngày đứng trong ngoặc cùng đường dẫn được giữ; không có ngày thì chỉ tên miền', () => {
    expect(shortCite(`Giá tăng (${url}, 13/06/2026).`)).toBe('Giá tăng (nhuatienphong.vn, 13/06/2026).');
    expect(shortCite(`Giá tăng (${url}).`)).toBe('Giá tăng (nhuatienphong.vn).');
    expect(shortCite('Không có đường dẫn nào.')).toBe('Không có đường dẫn nào.');
  });

  it('trong lượt chat: chữ trả lời không có địa chỉ, citations vẫn giữ địa chỉ đầy đủ một lần', async () => {
    const f = fakes({
      dossier: bmp,
      web: {
        text: `- Nhựa Tiền Phong công bố doanh thu 6.750,82 tỷ đồng, tin ngày 13/06/2026 (${url}). ([nhuatienphong.vn](${url}))\n${IMPLY}`,
        urls: [url],
      },
      page: 'Doanh thu 6.750,82 tỷ đồng. Ngày 13/06/2026.',
    });
    const { done } = await ask(f, 'Nhựa Tiền Phong gần đây có gì mới?');
    expect(done.answer).not.toMatch(/https?:\/\//);
    expect(done.answer.match(/nhuatienphong\.vn/g)).toHaveLength(1);
    expect(done.answer).toContain('(nhuatienphong.vn, 13/06/2026)');
    expect(done.citations.filter((c) => c.url === url)).toHaveLength(1);
  });
});

describe('4. bước "Đang đọc" có nhan đề và gộp theo tên miền', () => {
  const collect = (readTitle?: TitleReader) => {
    const out: aop.AiChatStep[] = [];
    return { out, steps: createSteps((s) => out.push(s), readTitle, 10_000) };
  };

  it('dùng nhan đề <title> của trang', async () => {
    const { out, steps } = collect(async () => 'Nhựa Tiền Phong công bố kết quả kinh doanh');
    steps.push({ kind: 'read', url: 'https://nhuatienphong.vn/tin-tuc/ketqua-2025' });
    await steps.flush();
    expect(out).toEqual([{ label: 'Đang đọc: Nhựa Tiền Phong công bố kết quả kinh doanh (nhuatienphong.vn)', phase: 'read', source: { title: 'Nhựa Tiền Phong công bố kết quả kinh doanh', host: 'nhuatienphong.vn' } }]);
  });

  it('không đọc được nhan đề thì dùng đoạn cuối đường dẫn; không có nữa thì nói rõ là trang của tên miền', async () => {
    const { out, steps } = collect(async () => null);
    steps.push({ kind: 'read', url: 'https://www.hoasengroup.vn/bang-gia/ong-hdpe-2026.pdf' });
    steps.push({ kind: 'read', url: 'https://stroman.vn/' });
    await steps.flush();
    expect(out[0].label).toBe('Đang đọc: ong hdpe 2026 (hoasengroup.vn)');
    expect(out[1].label).toBe('Đang đọc: một trang của stroman.vn');
    expect(out.every((s) => /Đang đọc: \S/.test(s.label) && !/Đang đọc: \(/.test(s.label))).toBe(true);
  });

  it('nhiều lần đọc cùng một tên miền thành một dòng có số trang; tên miền khác dòng riêng', async () => {
    const { out, steps } = collect(async () => 'Tin Tiền Phong');
    for (const u of ['https://nhuatienphong.vn/a', 'https://nhuatienphong.vn/b', 'https://nhuatienphong.vn/b', 'https://nhuatienphong.vn/c', 'https://vietstock.vn/x']) steps.push({ kind: 'read', url: u });
    await steps.flush();
    expect(out).toHaveLength(2);
    expect(out[0].label).toBe('Đang đọc: Tin Tiền Phong (nhuatienphong.vn, 3 trang)');
    expect(out[1].label).toContain('vietstock.vn');
  });

  it('lần tìm mới đẩy các dòng đọc đang chờ ra trước, giữ đúng thứ tự', async () => {
    const { out, steps } = collect(async () => 'Tin');
    steps.push({ kind: 'search', query: 'giá HDPE' });
    steps.push({ kind: 'read', url: 'https://a.vn/x' });
    steps.push({ kind: 'search', query: 'doanh thu Tiền Phong' });
    await steps.flush();
    expect(out.map((s) => s.phase)).toEqual(['search', 'read', 'search']);
  });

  it('trong lượt chat: các lần đọc gộp lại, dòng nào cũng có tên', async () => {
    const readTitle: TitleReader = async (u) => (u.includes('/a') ? 'Báo giá ống HDPE' : null);
    const f = fakes({
      dossier: bmp,
      web: {
        text: `Giá ống HDPE theo bảng giá ngày 18/07/2026 (https://hoasengroup.vn/a). ${IMPLY}`,
        urls: ['https://hoasengroup.vn/a'],
        progress: [
          { kind: 'search', query: 'giá ống HDPE hôm nay' },
          { kind: 'read', url: 'https://hoasengroup.vn/a' },
          { kind: 'read', url: 'https://hoasengroup.vn/b/gia-ong-pvc' },
        ],
      },
    });
    f.deps.readTitle = readTitle;
    const { steps } = await ask(f, 'Giá ống HDPE hôm nay thế nào?');
    const reads = steps.filter((s) => s.phase === 'read');
    expect(reads).toHaveLength(1);
    expect(reads[0].label).toBe('Đang đọc: Báo giá ống HDPE (hoasengroup.vn, 2 trang)');
  });
});

describe('5. câu trả lời về tiền đặt vay ngắn hạn cạnh tiền dùng được', () => {
  it('PNJ: trần tiền, vay ngắn hạn và khoản đến hạn có trong câu trả lời dù mô hình chỉ nói tiền', async () => {
    const f = fakes({ dossier: pnjCash(), ai: `TRẢ LỜI\n- Tiền dùng được khoảng 1.324,8 tỷ đồng (E1).\n${IMPLY}` });
    const { done } = await ask(f, 'Công ty mình hiện có bao nhiêu tiền mặt?');
    const computed = done.computed.map((c) => `${c.label}: ${c.text}`).join(' | ');
    expect(computed).toContain('Trần tiền dùng được 1.324,8');
    expect(computed).toContain('vay ngắn hạn 4.320,57 tỷ đồng (E7, Q3/2026)');
    expect(done.answer).toContain('vay ngắn hạn 4.320,57 tỷ đồng');
    expect(done.answer).toContain('lãi suất cao nhất 10%/năm');
    expect(done.answer).toContain('700 tỷ vay cá nhân');
    expect(done.answer).toContain('đến hạn 25/09/2027');
    expect(done.checks).toContain('debt_beside');
    expect(done.answer.split('\n').pop()).toBe(IMPLY);
  });

  it('mô hình đã nêu nợ vay thì code không chép thêm', async () => {
    const f = fakes({ dossier: pnjCash(), ai: `TRẢ LỜI\n- Tiền dùng được khoảng 1.324,8 tỷ đồng, đặt cạnh vay ngắn hạn 4.320,57 tỷ đồng, trong đó có khoản đến hạn 25/09/2027 (E1, E7).\n${IMPLY}` });
    const { done } = await ask(f, 'Công ty mình hiện có bao nhiêu tiền mặt?');
    expect(done.answer.match(/vay ngắn hạn/g)).toHaveLength(1);
    expect(done.checks).not.toContain('debt_beside');
    expect(f.aiCalls[0].user).toContain('Vay ngắn hạn đặt cạnh');
  });

  it('chủ nói số tiền mặt của mình thì nợ vay ngắn hạn của hồ sơ vẫn đứng cạnh', async () => {
    const f = fakes({ dossier: pnjCash(), ai: `TRẢ LỜI\n- Với 40 tỷ đồng tiền mặt anh/chị nói thì rất mỏng.\n${IMPLY}` });
    const { done } = await ask(f, 'Tiền mặt của tôi chỉ có 40 tỷ, mở thêm 5 cửa hàng mỗi cửa hàng 10 tỷ được không?');
    expect(done.computed.map((c) => c.text).join(' ')).toContain('40 tỷ đồng tiền mặt (anh/chị nói)');
    expect(done.computed.some((c) => c.label === 'Vay ngắn hạn đặt cạnh')).toBe(true);
    expect(done.answer).toContain('vay ngắn hạn 4.320,57');
  });

  it('hồ sơ không có số vay thì không bịa ra dòng nợ', async () => {
    const f = fakes({ dossier: bmp, ai: `TRẢ LỜI\n- Tiền dùng được vẫn rộng (E1).\n${IMPLY}` });
    const { done } = await ask(f, 'Công ty mình đủ tiền mở thêm 2 nhà máy không?');
    expect(done.answer).not.toMatch(/vay ngắn hạn \d/);
  });

  it('"nên làm gì trước trong 3 tháng tới" kéo F4, E1 và tính trần tiền', async () => {
    const hits = retrieve(pnjCash().items, 'Nên làm gì trước trong 3 tháng tới?').map((h) => h.item.elementId);
    expect(hits).toEqual(expect.arrayContaining(['F4', 'E1']));
    const f = fakes({ dossier: pnjCash(), ai: `TRẢ LỜI\n- Chốt hướng F4 trước (F4).\n${IMPLY}` });
    const { done } = await ask(f, 'Nên làm gì trước trong 3 tháng tới?');
    expect(done.computed.some((c) => c.label === 'Vay ngắn hạn đặt cạnh')).toBe(true);
    expect(done.answer).toContain('vay ngắn hạn 4.320,57');
  });
});
