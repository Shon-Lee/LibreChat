import {
  strategyOwnerText,
  strategyBusinessDay,
  strategyBusinessWeek,
  strategyDataSchemas,
  strategyNarrativeSchema,
} from 'librechat-data-provider';
import type {
  StrategyKind,
  StrategyData,
  StrategyScope,
  StrategyRecord,
  StrategyIdentity,
  StrategyQuantity,
  StrategyProvenance,
} from 'librechat-data-provider';
import type { StrategyMethods } from '@librechat/data-schemas';
import type { DemoSeedOptions, DemoSeedResult } from './seedDemo';
import { id, shift, counts, instant, estimate, quantity, demoValue } from './seedDemo';

/**
 * "Mộc Lam", the furniture company of the approved UX mockup (COS.PL.38 v5): every title,
 * number and source below is the mockup's own, so the demo reads exactly like the design.
 * Company, people and numbers are invented for the demo.
 */
export const MOC_LAM_NAME = 'Mộc Lam';
export const MOC_LAM_OWNER_NAME = 'anh Tuấn';
export const MOC_LAM_DESCRIPTION =
  'Mộc Lam làm nội thất gỗ thật, có 4 showroom ở TP.HCM và 1 xưởng, 180 người. Năm 2026 doanh thu nội địa khoảng 120 tỷ. Năm 2027 tôi muốn lên 132 tỷ mà không đua giá với An Gia. Quân sư xem giúp, nói thẳng.';

/** Must match `QUOTED_UNIT` and `QUOTED_PAD_UNIT` in the client's Strategy `format.ts`. */
const QUOTED = 'theo trích dẫn';
const PADDED = 'theo trích dẫn, 2 chữ số';
const NUMBER = /(\d+(?:[.,]\d+)*)(?:\s?(tỷ|triệu|tr|%|ngày|tuần|tháng|năm|giờ|km)(?![\p{L}\d]))?/gu;

/**
 * The mockup's words with every number lifted into a sourced quantity, so the text renders
 * exactly as written. `by` gives the n-th number its own source. "03" in "31/03" keeps its zero.
 */
function said(
  text: string,
  provenance: StrategyProvenance,
  by: Record<number, StrategyProvenance> = {},
) {
  const numbers: StrategyQuantity[] = [];
  const rendered = text.replace(NUMBER, (_match, token: string, unit: string | undefined) => {
    let digits = token;
    if (token.includes(',')) digits = token.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(?:\.\d{3})+$/.test(token)) digits = token.replace(/\./g, '');
    const padded = !unit && /^0\d$/.test(token);
    const index = numbers.length;
    numbers.push(
      quantity(Number(digits), unit ?? (padded ? PADDED : QUOTED), by[index] ?? provenance),
    );
    return `{${index}}`;
  });
  return strategyNarrativeSchema.parse({ text: rendered, numbers });
}

const record = (title: string, outside = false): StrategyProvenance => ({
  kind: 'record',
  title,
  ...(outside ? { outside: true } : {}),
});
const BOOKS = record('Sổ sách');
const QUOTES = record('Sổ báo giá');
const SURVEY = record('Khảo sát', true);
const SURVEY_SEPT = record('Khảo sát T9/2026', true);
const OUTSIDE = record('Nguồn ngoài', true);
const OUTSIDE_Q3 = record('Nguồn ngoài Q3/2026', true);
const HANDOVERS = record('Nguồn ngoài · danh sách bàn giao 12/2026', true);
const CALC = estimate('Máy tính chạy theo số đã có nguồn; không phải AI nhẩm.');
const ADVISOR = estimate('Quân sư đề xuất từ số đã có; chưa ai xác nhận, chưa dùng để chốt.');

/** The next given weekday (0 = Sunday) on or after `day`. */
function onOrAfter(day: string, weekday: number): string {
  const current = new Date(`${day}T00:00:00Z`).getUTCDay();
  return shift(day, (weekday - current + 7) % 7);
}

export async function seedMocLam(
  db: StrategyMethods,
  identity: StrategyIdentity,
  options: DemoSeedOptions,
): Promise<DemoSeedResult> {
  const now = options.now;
  const today = strategyBusinessDay(now);
  const week = strategyBusinessWeek(now);
  const decidedDay = shift(today, -2);
  const firstDay = shift(decidedDay, -14);
  const decidedAt = instant(decidedDay, '16:00:00');
  const ownerAt = instant(firstDay, '09:00:00');
  const matching = (await db.listStrategyCompanies(identity, 100)).filter(
    (company) =>
      company.ownerProvenance?.quote.normalize('NFC') === MOC_LAM_DESCRIPTION.normalize('NFC'),
  );
  if (matching.length > 1) throw new Error('DEMO_AMBIGUOUS_COMPANY');
  const existing = matching[0];
  const ownerQuote = (quote: string): StrategyProvenance => ({
    kind: 'owner',
    saidAt: ownerAt,
    quote,
  });
  const OWNER = ownerQuote(MOC_LAM_DESCRIPTION);
  const companyData: StrategyData<'company'> = {
    name: MOC_LAM_NAME,
    industry: 'Nội thất, showroom và xưởng',
    region: 'TP.HCM',
    ownerDescription: MOC_LAM_DESCRIPTION,
    ownerSaidAt: ownerAt,
    ownerProvenance: strategyOwnerText(MOC_LAM_DESCRIPTION, new Date(ownerAt)).provenance,
    websiteText: '',
    profileSummary: said(
      'Nội thất gỗ thật trung–cao cấp: 4 showroom (Thủ Đức, Quận 7, Bình Thạnh, Gò Vấp) và 1 xưởng, 180 người. Công ty mẫu để trình diễn; tên và số đều là số mẫu.',
      OWNER,
    ),
    activeAt: now.toISOString(),
    websiteFetch: 'not_requested',
  };
  if (existing && !options.reset) {
    const scope = { ...identity, companyId: existing.id };
    const actual = await counts(db, scope);
    if (!options.ifMissing && (actual.claim < 5 || actual.block < 10 || actual.answer < 4))
      throw new Error('DEMO_INCOMPLETE_USE_RESET');
    return { companyId: existing.id, ownerId: identity.ownerId, seeded: false, counts: actual };
  }
  const company = existing ?? demoValue(await db.createStrategyCompany(identity, companyData));
  const scope: StrategyScope = { ...identity, companyId: company.id };
  if (existing) {
    await options.resetCompany(scope);
    demoValue(await db.saveStrategyRecord(scope, 'company', companyData, company.id));
  }
  async function save<K extends StrategyKind>(kind: K, data: StrategyData<K>) {
    return demoValue(
      await db.saveStrategyRecord(scope, kind, strategyDataSchemas[kind].parse(data)),
    );
  }

  /* ---------- trưởng phòng và câu hỏi tuần ---------- */
  // Saved in reverse so the newest-first list reads Đức, Hà, Khoa, Quang, Ngân.
  const people = [
    { name: 'anh Đức', role: 'Sản xuất' },
    { name: 'chị Hà', role: 'Kinh doanh' },
    { name: 'anh Khoa', role: 'Giao vận' },
    { name: 'anh Quang', role: 'Mua hàng' },
    { name: 'chị Ngân', role: 'Kế toán' },
  ];
  const saved = new Map<string, StrategyRecord<'head'>>();
  for (const person of [...people].reverse()) {
    saved.set(person.name, await save('head', { ...person, active: true }));
  }
  const staff = people.map((person) => saved.get(person.name)!);
  const head = (name: string) => staff.find((item) => item.name === name)!;
  const questions = [
    'Việc chính cho chiến lược tuần này đi tới đâu?',
    'Số chính của phòng tuần này là bao nhiêu?',
    'Có gì đang kẹt cần anh Tuấn gỡ?',
    'Tuần sau làm gì?',
  ];
  const friday = shift(week, 4);
  const closesAt =
    Date.parse(instant(friday, '16:00:00')) > now.getTime()
      ? instant(friday, '16:00:00')
      : instant(shift(week, 6), '23:59:00');
  const round = await save('round', {
    weekOf: week,
    closesAt,
    status: 'draft',
    questions: staff.map((person) => ({
      headId: person.id,
      items: questions.map((text) => ({ id: id(), text: said(text, ADVISOR) })),
    })),
  });
  const openedAt = Math.min(now.getTime() - 60_000, Date.parse(instant(week, '08:00:00')));
  demoValue(
    await db.transitionStrategyRecord(
      scope,
      'round',
      round.id,
      { kind: 'round_open' },
      new Date(openedAt),
    ),
  );
  /** The latest moment this week at the given clock time that is already past. */
  const recent = (time: string): string => {
    for (const day of [today, shift(today, -1)]) {
      const at = instant(day, time);
      if (day >= week && Date.parse(at) < now.getTime()) return at;
    }
    return new Date(now.getTime() - 30 * 60_000).toISOString();
  };
  const replies: [string, string, StrategyData<'answer'>['via'], string[]][] = [
    [
      'anh Đức',
      '15:40:00',
      'typed',
      [
        '3 mẫu đầu chạy theo đơn được rồi. Gỗ sồi đợt 3 chưa về, kẹt 4 đơn.',
        'Giao đúng hẹn tuần này 85%. Xưởng ra 31 bộ, chạy theo đơn 3/10 mẫu bán chạy.',
        'Nếu gỗ sồi về sau 20/03, em đề nghị đổi 2 mẫu bán chạy sang gỗ óc chó đang có sẵn. Cần anh duyệt.',
        'Chạy theo đơn thêm 2 mẫu; kiểm đủ vật tư trước khi hẹn ngày giao.',
      ],
    ],
    [
      'chị Hà',
      '16:05:00',
      'voice',
      [
        'Gặp thêm 2 ban quản lý dự án, Lumière hẹn ký tuần sau.',
        'Đã gặp 6/10 dự án đánh trước. Danh sách có tên 21 dự án, khoảng 8.000 căn trung–cao cấp quanh 4 showroom.',
        'Cần duyệt 40 triệu quảng cáo cho 10 dự án trước 01/04, không thì tháng 4 không kịp chạy. An Gia sắp mở 2 cửa hàng ở Thủ Đức.',
        'Gặp An Phú Garden và Bình Thạnh Sky; chốt gói phòng khách cho Lumière.',
      ],
    ],
    [
      'anh Khoa',
      '16:12:00',
      'typed',
      [
        'Khung giao 2 giờ chạy đủ 3 quận, chi phí mỗi đơn 1,13 triệu.',
        'Giao 64 đơn, 54 đơn đúng hẹn.',
        'Không có.',
        'Mở khung giao 2 giờ cho Gò Vấp.',
      ],
    ],
    [
      'chị Ngân',
      '15:58:00',
      'typed',
      [
        'Khóa sổ tháng 2 xong. Tiền dùng được 28/02 là 6,8 tỷ, em xác nhận 01/03.',
        'Tiền dùng được 6,8 tỷ, đủ chi 54 ngày. Vốn lưu động cần thêm tối đa 1,5 tỷ như đã xác nhận 20/10.',
        'Sông Xanh chưa hẹn ngày trả 1,2 tỷ.',
        'Đòi Sông Xanh; chuẩn bị dời đợt mua gỗ dự trữ 0,6 tỷ nếu cần.',
      ],
    ],
  ];
  const answers = new Map<string, StrategyRecord<'answer'>>();
  for (const [name, time, via, texts] of replies) {
    const person = head(name);
    const set = round.questions.find((group) => group.headId === person.id)!;
    answers.set(
      name,
      await save('answer', {
        roundId: round.id,
        headId: person.id,
        submittedAt: recent(time),
        via,
        answers: set.items.map((item, index) => ({ questionId: item.id, text: texts[index] })),
      }),
    );
  }
  /** "Lời chị Hà": a team lead's own words from this week's answers. */
  const person = (name: string): StrategyProvenance => {
    const answer = answers.get(name)!;
    return {
      kind: 'company_data',
      headId: head(name).id,
      speakerName: name,
      saidAt: answer.submittedAt,
      answerId: answer.id,
    };
  };
  const HA = person('chị Hà');
  const NGAN = person('chị Ngân');
  const DUC = person('anh Đức');
  const tag = (
    tone: 'green' | 'amber' | 'red' | 'blue' | 'neutral',
    text: string,
    provenance: StrategyProvenance = ADVISOR,
  ) => ({ tone, text: said(text, provenance) });

  /* ---------- đích năm ---------- */
  const goalQuote = ownerQuote(
    'Năm 2027 ba đích: giao đúng hẹn 95% trước 30/06, doanh thu nội địa 132 tỷ, thời gian giao còn 10 ngày trước 30/09.',
  );
  const goals = [
    {
      id: id(),
      title: said('Tăng đơn giao đúng hẹn từ 85% lên 95% trước 30/06/2027', goalQuote),
      metric: 'Giao đúng hẹn',
      target: quantity(95, '%', goalQuote),
      deadline: '2027-06-30',
      ownerName: 'anh Khoa',
      status: 'off_track',
      condition: said('chi phí giao không quá 1,2 triệu/đơn', goalQuote),
      note: said('3/9 gói việc đã duyệt · tuần 8 đạt 85%', DUC),
      progress: { done: 3, total: 9 },
    },
    {
      id: id(),
      title: said('Tăng doanh thu nội địa từ 120 lên 132 tỷ trong năm 2027', goalQuote),
      metric: 'Doanh thu',
      target: quantity(132, 'tỷ', goalQuote, 'VND'),
      deadline: '2027-12-31',
      ownerName: 'chị Hà',
      status: 'on_track',
      condition: said('vốn lưu động thêm không quá 1,5 tỷ (chị Ngân xác nhận 20/10)', NGAN),
      note: said('1/3 gói việc', ADVISOR),
      progress: { done: 1, total: 3 },
    },
    {
      id: id(),
      title: said('Giảm thời gian giao từ 21 xuống 10 ngày trước 30/09/2027', goalQuote),
      metric: 'Giao nhanh hơn',
      target: quantity(10, 'ngày', goalQuote),
      deadline: '2027-09-30',
      ownerName: 'anh Đức',
      status: 'unknown',
      condition: said('tồn kho thành phẩm không quá 45 ngày', goalQuote),
      note: said('0/2 gói việc · bắt đầu 01/04', ADVISOR),
      progress: { done: 0, total: 2 },
    },
  ] satisfies StrategyData<'goals'>['goals'];
  await save('goals', {
    goals,
    conclusion: said(
      'Cả 3 đích đều xoay quanh giao đúng hẹn; đích 1 đang chậm vì giao đúng hẹn tụt 3 tuần liền',
      DUC,
    ),
  });

  /* ---------- cốt lõi: nút thắt → hướng đi → việc không làm ---------- */
  const page = demoValue(
    await db.proposeStrategyPage(
      scope,
      {
        bottleneck: said(
          '15% đơn giao trễ hẹn (sổ giao hàng 2026) — lý do số 1 khách bỏ đi, theo khảo sát 120 khách không mua',
          BOOKS,
          { 2: SURVEY_SEPT, 3: SURVEY_SEPT },
        ),
        direction: said(
          'Lấy "giao đúng ngày đã hẹn" làm lý do mua số 1; giữ giá, không khuyến mãi sâu',
          OWNER,
        ),
        notDoing: [
          said('Showroom thứ 5', OWNER),
          said('Giảm giá quá 10%', OWNER),
          said('Đơn dự án dưới 30% lãi gộp', OWNER),
        ],
        goals: goals.map((goal) => goal.id),
      },
      new Date(instant(firstDay, '10:00:00')),
    ),
  );
  demoValue(
    await db.transitionStrategyRecord(
      scope,
      'page',
      page.id,
      { kind: 'page_decide', parts: ['bottleneck', 'direction', 'notDoing', 'goals'] },
      new Date(decidedAt),
    ),
  );

  /* ---------- kiểm lời của chủ ---------- */
  const claims = [
    {
      text: 'Khách mua vì gỗ thật, bền',
      verdict: 'insufficient',
      label: tag('amber', 'Đúng một nửa'),
      evidence: said(
        'Khảo sát 120 khách: lý do số 1 là giao đúng ngày (41 người), gỗ thật đứng thứ 2 (27 người)',
        SURVEY_SEPT,
      ),
      provenance: SURVEY_SEPT,
      cheapCheck: 'Gọi 10 khách vừa mua · chị Hà · 1 buổi · 0 đồng',
      note: 'Đúng một nửa: gỗ thật là lý do thứ 2. Lý do số 1 là giao đúng ngày, mà quảng cáo đang nói về gỗ.',
      doNow:
        'Thứ Tư, chị Hà gọi 10 khách vừa mua tháng 2, hỏi đúng một câu: "Vì sao anh chị chọn Mộc Lam?". Mất 1 buổi chiều, không tốn tiền.',
      hedge: 'Nếu đa số nói "giao đúng ngày" thì quảng cáo nói về giao đúng ngày, đừng nói về gỗ.',
      assignee: 'chị Hà',
    },
    {
      text: 'Khách chê giá cao',
      verdict: 'true',
      label: tag('amber', 'Đúng với khách dự án'),
      evidence: said('Thua 11/27 lần báo giá dự án vì giá; khách lẻ thì chưa có số', QUOTES),
      provenance: QUOTES,
      cheapCheck: 'Hỏi 10 khách lẻ không mua · 3 ngày',
      note: 'Đúng với khách dự án: thua 11 lần vì An Gia rẻ hơn. Khách lẻ thì chưa biết, đừng hạ giá cho cả hai.',
      doNow: 'Chị Hà hỏi 10 khách lẻ ra về không mua: giá, mẫu, hay ngày giao.',
      hedge:
        'Nếu khách lẻ cũng chê giá: thử gói trọn bộ có giao đúng ngày trước, đừng giảm quá 10%.',
      assignee: 'chị Hà',
    },
    {
      text: 'Thủ Đức bán kém vì vị trí xấu',
      verdict: 'unchecked',
      cheapCheck: 'Đếm người vào cửa 2 tuần bằng camera sẵn có, so với Quận 7',
      note: 'Có thể đúng, nhưng có 2 lý do khác hay gặp hơn: người tư vấn mới, và khách Thủ Đức hỏi giao nhanh mà mình hẹn 21 ngày.',
      doNow:
        'Anh Phát đếm người vào cửa từ camera 2 tuần. Cùng lúc, ghi lý do của 20 khách ra về không mua.',
      hedge:
        'Nếu ra đúng là vị trí: năm nay đừng dời showroom (tốn khoảng 2 tỷ). Thử biển hiệu mới và đo nhà tận nơi trước, chừng 60 triệu.',
      assignee: 'anh Phát',
    },
    {
      text: 'An Gia sẽ giảm giá sâu',
      verdict: 'unchecked',
      cheapCheck: 'Nhờ người quen hỏi giá 3 mẫu ở An Gia tuần này',
      note: 'Chưa có gì cho thấy An Gia sắp giảm. Họ đang rẻ hơn mình 20–30% sẵn rồi.',
      doNow: 'Nhờ người quen hỏi giá 3 mẫu bán chạy ở An Gia trong tuần này.',
      hedge: 'Nếu An Gia giảm thấp hơn mình quá 20%: không giảm theo, xem thẻ ở trang Rào trước.',
      assignee: 'chị Hà',
    },
    {
      text: 'Căn hộ bàn giao năm nay tăng mạnh',
      verdict: 'true',
      label: tag('green', 'Có bằng chứng'),
      evidence: said('Báo cáo căn hộ Q3/2026: tăng 18%', OUTSIDE_Q3),
      provenance: OUTSIDE_Q3,
      cheapCheck: '—',
      note: 'Đúng: căn bàn giao 2027 tăng 18% so với 2026. Dùng được để chốt.',
    },
  ] as const;
  const claimIds: string[] = [];
  // Saved in reverse so the newest-first list keeps the mockup's order.
  for (const claim of [...claims].reverse()) {
    const savedClaim = await save('claim', {
      text: strategyOwnerText(claim.text, new Date(ownerAt)),
      saidAt: ownerAt,
      verdict: claim.verdict,
      evidence: 'evidence' in claim ? [{ text: claim.evidence, provenance: claim.provenance }] : [],
      cheapCheck: said(claim.cheapCheck, ADVISOR),
      note: said(claim.note, ADVISOR),
      ...('label' in claim ? { label: claim.label } : {}),
      ...('doNow' in claim ? { doNow: said(claim.doNow, ADVISOR) } : {}),
      ...('hedge' in claim ? { hedge: said(claim.hedge, ADVISOR) } : {}),
      ...('assignee' in claim ? { assignee: claim.assignee } : {}),
    });
    claimIds.unshift(savedClaim.id);
  }

  /* ---------- hướng đi cần chọn ---------- */
  const choice = await save('options', {
    caption: 'Câu hỏi quý 2',
    question: said('An Gia mở cửa hàng ở Thủ Đức. Mình làm gì?', HA),
    options: [
      {
        label: 'A',
        summary: said('Giữ giá, đẩy "giao đúng ngày"', ADVISOR),
        cost: said('60 triệu', ADVISOR),
        runway: said('54 ngày', CALC),
        people: said('chị Hà, anh Phát · 4 tuần', ADVISOR),
        fit: tag('green', 'Đúng "thắng bằng giao đúng hẹn"'),
        evidence: said('14 lần thắng không giảm giá', QUOTES),
        risk: said('Xưởng giao trễ thì mất uy tín', ADVISOR),
      },
      {
        label: 'B',
        summary: said('Giảm 10% riêng Thủ Đức', ADVISOR),
        cost: said('0,8 tỷ lãi mất đi', CALC),
        runway: said('48 ngày', CALC),
        people: said('Không thêm', ADVISOR),
        fit: tag('red', 'Trái "không giảm quá 10%"'),
        evidence: said('Chưa có', ADVISOR),
        risk: said('Khách chỗ khác đòi giảm theo', ADVISOR),
      },
      {
        label: 'C',
        summary: said('Mở điểm bán tạm Quận 7', ADVISOR),
        cost: said('0,9 tỷ', ADVISOR),
        runway: said('47 ngày', CALC),
        people: said('2 người mới', ADVISOR),
        fit: tag('red', 'Trái "không mở showroom thứ 5"'),
        evidence: said('Chưa có', ADVISOR),
        risk: said('Kẹt tiền nếu bán chậm', ADVISOR),
      },
    ],
    hedge: said(
      'chọn A thì xưởng phải giữ giao đúng hẹn ≥ 90%. Nếu tuần sau vẫn dưới 85%, tạm nhận ít đơn hơn ở Thủ Đức thay vì hứa rồi trễ.',
      ADVISOR,
    ),
    recommended: 'A',
    status: 'proposed',
  });

  /* ---------- rào trước ---------- */
  const PLAN = estimate('Rào trước do quân sư soạn, anh Tuấn duyệt.');
  const rules = [
    {
      ifText: 'giao đúng hẹn còn dưới 85% thêm 2 tuần',
      thenText: 'Tạm ngưng nhận bàn ăn 10 chỗ, dồn xưởng cho 10 mẫu bán chạy',
      earlySignal: 'Giao đúng hẹn dưới 90% hai tuần liền',
      watcherName: 'anh Đức',
      prepared: 'Danh sách 10 mẫu, tin nhắn báo khách đặt bàn 10 chỗ',
      status: 'triggered',
      statusNote: 'Đã gần chạm: đang 85%',
    },
    {
      ifText: 'An Gia giảm giá thấp hơn mình quá 20%',
      thenText: 'Không giảm theo. Tặng lắp đặt trong 48 giờ cho khách đặt trước 15/04',
      earlySignal: 'Khách đưa báo giá An Gia ra so',
      watcherName: 'chị Hà',
      prepared: 'Tin nhắn chào khách đã soạn, chờ bấm gửi',
      status: 'watching',
    },
    {
      ifText: 'dự án Sông Xanh chưa trả 1,2 tỷ trước 31/03',
      thenText: 'Dời đợt mua gỗ dự trữ 0,6 tỷ sang tháng 5',
      earlySignal: 'Sông Xanh chưa hẹn ngày trả',
      watcherName: 'chị Ngân',
      prepared: 'Nhà cung cấp đã đồng ý dời',
      status: 'watching',
    },
    {
      ifText: 'thợ sơn chính nghỉ cuối tháng 4',
      thenText: 'Cho 2 người đang thử việc làm chính',
      earlySignal: 'Thợ sơn chính xin nghỉ phép dài',
      watcherName: 'chị Lan',
      prepared: '2 người thử việc từ 15/04',
      status: 'watching',
    },
  ] as const;
  for (const rule of [...rules].reverse()) {
    await save('rule', {
      ifText: said(rule.ifText, PLAN),
      thenText: said(rule.thenText, PLAN),
      earlySignal: said(rule.earlySignal, PLAN),
      watcherName: rule.watcherName,
      status: rule.status,
      prepared: said(rule.prepared, PLAN),
      ...('statusNote' in rule ? { statusNote: said(rule.statusNote, DUC) } : {}),
    });
  }

  /* ---------- thị trường ---------- */
  const tier = (
    value: number,
    provenance: StrategyProvenance,
    note: ReturnType<typeof said>,
    scopeText: ReturnType<typeof said>,
  ) => ({ ...quantity(value, 'tỷ', provenance, 'VND'), year: 2027, note, scope: scopeText });
  type Tag = ReturnType<typeof tag>;
  const target = (
    name: string,
    size: number,
    handover: string,
    distance: string,
    incumbent: Tag,
    ownerName: string,
    meetOn: string,
  ) => ({
    id: id(),
    name,
    segment: 'Căn hộ bàn giao quý 2',
    why: said(`${name}: bàn giao ${handover}, cách showroom ${distance}`, HANDOVERS),
    status: 'target' as const,
    size: quantity(size, QUOTED, HANDOVERS),
    handover: said(handover, HANDOVERS),
    distance: said(distance, HA),
    incumbent,
    ownerName,
    meetOn,
  });
  const loss = (
    customer: string,
    day: string,
    competitor: string,
    gap: Tag,
    reason: string,
    lesson: string,
  ) => ({
    id: id(),
    customer,
    lostAt: instant(day, '10:00:00'),
    competitor,
    gap,
    reason: said(reason, QUOTES),
    lesson: said(lesson, QUOTES),
  });
  await save('market', {
    tiers: {
      total: tier(
        1344,
        CALC,
        said(
          '24.000 căn bàn giao (62 dự án) × 70% mua đồ mới × 80 triệu · khoảng 1.150–1.500 tỷ',
          OUTSIDE_Q3,
          { 2: SURVEY, 3: ADVISOR, 4: CALC, 5: CALC },
        ),
        said('nhà nhận căn hộ mới ở TP.HCM', OUTSIDE_Q3),
      ),
      reachable: tier(
        660,
        HA,
        said('8.000 căn (21 dự án có tên) × 75% × 110 triệu · khoảng 560–760 tỷ', HA, {
          2: OUTSIDE,
        }),
        said('trung–cao cấp, 10 km quanh showroom', HA),
      ),
      winnable_this_year: tier(
        57.6,
        OWNER,
        said('600 nhà × 96 triệu = 44% doanh thu 2027 · năm 2026 đạt 470 nhà', OWNER, {
          1: BOOKS,
          4: BOOKS,
          5: BOOKS,
        }),
        said('10 trong 100 nhà', OWNER),
      ),
    },
    countedOn: '2027-01-15',
    reviewOn: '2027-04-05',
    conclusion: said(
      'Mới giành 8 trong 100 nhà ở phần với tới — dư địa còn lớn ngay quanh 4 showroom, chưa cần mở vùng mới',
      CALC,
    ),
    winds: {
      up: [
        said('Căn bàn giao 2027 tăng 18% so với 2026', OUTSIDE_Q3),
        said('Khách ngán chờ hàng nhập 6–8 tuần', SURVEY),
      ],
      down: [
        { text: said('Chuỗi An Gia mở 2 showroom ở Thủ Đức quý 2', HA), level: 'high' },
        {
          text: said('Lãi vay mua nhà tăng, một phần khách hoãn mua nội thất', OUTSIDE),
          level: 'medium',
        },
      ],
    },
    evidence: {
      title: said('Cách đếm thị trường', CALC),
      conclusion: said(
        'Kết luận: mới giành 8 trong 100 nhà ở phần với tới. Dư địa đủ lớn quanh 4 showroom, chưa cần mở vùng mới.',
        CALC,
      ),
      facts: [
        {
          label: said('Căn hộ bàn giao năm 2027 ở TP.HCM', OUTSIDE),
          detail: said('62 dự án · BaoCao_CanHo_Q3-2026.pdf, tải lên 12/01', OUTSIDE),
          quantity: quantity(24000, QUOTED, OUTSIDE),
        },
        {
          label: said('Nhà mới mua đồ mới, không mang đồ cũ', SURVEY),
          detail: said('Khảo sát 120 khách ghé showroom, T9–T10/2026', SURVEY),
          quantity: quantity(70, '%', SURVEY),
        },
        {
          label: said('Tiền một nhà chi cho phòng khách, cả thị trường', ADVISOR),
          detail: said('Từ 3 báo giá đối thủ và khảo sát · chưa ai xác nhận', ADVISOR),
          quantity: quantity(80, 'tr', ADVISOR),
        },
        {
          label: said('Căn trung–cao cấp trong 10 km quanh 4 showroom', HA),
          detail: said('21 dự án có tên, chị Hà đếm theo danh sách bàn giao', HA),
          quantity: quantity(8000, QUOTED, HA),
        },
        {
          label: said('Đơn phòng khách trung bình, trung–cao cấp', BOOKS),
          detail: said('470 nhà đã bán năm 2026', BOOKS),
          quantity: quantity(110, 'tr', BOOKS),
        },
      ],
      calc: [
        said('Cả thị trường = 24.000 × 70% × 80 triệu = **1.344 tỷ**', CALC),
        said('Phần với tới = 8.000 × 75% × 110 triệu = **660 tỷ**', CALC),
        said('Phần giành 2027 = 600 nhà × 96 triệu = **57,6 tỷ** = 44% của 132 tỷ', CALC),
      ],
      calcNote: said('Máy tính chạy 15/01 · khoảng thấp–cao: 1.150–1.500 và 560–760 tỷ', CALC),
      unknowns: [
        {
          label: said('Chưa đếm nhà phố và nhà mua lại', ADVISOR),
          detail: said('Có thể làm phần với tới lớn hơn, không làm nhỏ đi', ADVISOR),
          state: 'none',
        },
        {
          label: said('Giá đối thủ mới có 3/5 báo giá', HA),
          detail: said('Thiếu Bella Casa và nhà thầu tổng · chị Hà lấy trước 20/03', HA),
          state: 'partial',
        },
      ],
      history: [
        {
          lead: said('Rà lại 05/04', OWNER),
          text: said('— đầu quý 2, chị Hà; nhắc trong Câu hỏi tuần', OWNER),
        },
        { text: said('15/01 · bản đầu · anh Tuấn duyệt', OWNER) },
      ],
    },
    targetTitle: said('10 dự án bàn giao quý 2 — đánh trước', HA),
    targetNote: said('10/21 dự án có tên · 4.920 căn', HA),
    targetFooter: said('11 dự án còn lại đánh quý 3', HA),
    targetCustomers: [
      target(
        'Sông Xanh Residence GĐ2',
        1240,
        '04/2027',
        '3 km · Thủ Đức',
        tag('green', 'Đã là khách GĐ1', HA),
        'chị Hà',
        '2027-03-12',
      ),
      target(
        'Lumière Quận 7',
        860,
        '05/2027',
        '2 km · Quận 7',
        tag('amber', 'An Gia đã chào giá', HA),
        'chị Trang',
        '2027-03-15',
      ),
      target(
        'An Phú Garden',
        640,
        '05/2027',
        '4 km · Thủ Đức',
        tag('neutral', 'Chưa ai', HA),
        'anh Phát',
        '2027-03-18',
      ),
      target(
        'Bình Thạnh Sky',
        520,
        '06/2027',
        '1,5 km · Bình Thạnh',
        tag('neutral', 'Thợ của nhà thầu', HA),
        'anh Bảo',
        '2027-03-20',
      ),
      target(
        'Gò Vấp Central',
        480,
        '06/2027',
        '2 km · Gò Vấp',
        tag('amber', 'Mộc Phát', HA),
        'chị Yến',
        '2027-03-22',
      ),
      {
        ...target(
          '+ 5 dự án khác',
          1180,
          'quý 2',
          'dưới 8 km',
          tag('neutral', '—', HA),
          '4 quản lý showroom',
          '2027-03-31',
        ),
        muted: true,
      },
    ],
    lossNote: said('41 báo giá 2026 · thắng 14', QUOTES),
    lossFooter: said('chị Hà ghi sau mỗi lần thua, trong 3 ngày', QUOTES),
    lossLog: [
      loss(
        'Văn phòng Hưng Thịnh',
        '2027-01-20',
        'An Gia',
        tag('red', 'rẻ hơn 22%', QUOTES),
        'Khách chọn giá',
        'Không theo giá dưới 30% lãi',
      ),
      loss(
        'Căn hộ mẫu Opal',
        '2026-12-18',
        'Nhà thầu tổng',
        tag('neutral', 'gộp gói xây', QUOTES),
        'Không được mời báo giá riêng',
        'Gặp chủ đầu tư trước nhà thầu',
      ),
      loss(
        'Penthouse Quận 2',
        '2026-12-05',
        'Mộc Phát',
        tag('neutral', 'ngang giá', QUOTES),
        'Họ giao nhanh hơn 1 tuần',
        'Đúng chỗ đích 3 đang sửa',
      ),
      loss(
        'Nhà mẫu Vinh Phát',
        '2026-11-14',
        'An Gia',
        tag('red', 'rẻ hơn 18%', QUOTES),
        'Khách chọn giá',
        '—',
      ),
    ],
  });

  /* ---------- các khối của trang chiến lược ---------- */
  const blocks: StrategyData<'block'>[] = [
    {
      slot: 'lede',
      order: 0,
      title: said('Thắng bằng **giao đúng hẹn** ở phân khúc trung–cao cấp, không đua giá.', OWNER),
      pills: [
        { icon: 'users', text: said('180 người · 9 mảng · 2 vòng góp ý', OWNER) },
        { icon: 'sheet', text: said('Số sổ sách đến 28/02', BOOKS) },
        { icon: 'globe', text: said('Số thị trường rà lại 05/04', OWNER) },
      ],
      steps: [
        { text: said('Nháp cùng trợ lý · 12/10', OWNER), done: true },
        { text: said('Vòng 1: 5 trưởng phòng góp 14 ý · 19/10', OWNER), done: true },
        { text: said('Vòng 2: sửa 9 ý, giữ 5 ý có lý do · chốt 26/10', OWNER), done: true },
      ],
    },
    {
      slot: 'headline',
      order: 0,
      title: said(
        '15% đơn giao trễ đang đẩy khách đi — năm 2027 thắng bằng giao đúng ngày đã hẹn',
        BOOKS,
        { 1: OWNER },
      ),
      sources: [BOOKS, SURVEY, OWNER],
    },
    {
      slot: 'core',
      order: 1,
      money: true,
      icon: 'money',
      title: said('Tiền dùng được', BOOKS),
      state: { mark: 'done', text: said('Cập nhật 28/02', BOOKS) },
      conclusion: said('Đủ chạy 54 ngày — an toàn, nhưng mỏng nếu khách dự án trả chậm', CALC),
      big: { quantity: quantity(6.8, 'tỷ', NGAN, 'VND'), tag: tag('green', 'Trên sàn', CALC) },
      rows: [
        {
          label: said('Là gì', BOOKS),
          text: said('Số dư ngân hàng trừ cọc khách, nợ vay đến hạn, thuế phải nộp', BOOKS),
        },
        { label: said('Sàn an toàn', CALC), text: said('1,9 tỷ = 15 ngày chi bắt buộc', CALC) },
        {
          label: said('Điểm gãy', ADVISOR),
          text: said('30/100 đơn dự án trả chậm quá 45 ngày thì chỉ còn đủ 12 ngày', ADVISOR),
        },
      ],
      footer: said('chị Ngân xác nhận 01/03', NGAN),
      sources: [BOOKS],
    },
    {
      slot: 'core',
      order: 3,
      icon: 'grid',
      title: said('Mảng nào đẩy, mảng nào giữ', OWNER),
      state: { mark: 'done', text: said('Đã chốt', OWNER) },
      conclusion: said('Dồn sức 3 mảng: bán, giao, sản xuất; 6 mảng khác giữ nhịp', OWNER),
      grid: [
        ['Bán hàng', 'push'],
        ['Giao vận', 'push'],
        ['Sản xuất', 'push'],
        ['Marketing', 'hold'],
        ['Tài chính', 'hold'],
        ['Nhân sự', 'hold'],
        ['Mua hàng', 'hold'],
        ['Chăm sóc khách', 'hold'],
        ['Số hóa', 'low'],
      ].map(([label, mode]) => ({
        label: said(label, OWNER),
        mode: mode as 'push' | 'hold' | 'low',
      })),
      footer: said('Tối đa 3 mảng đẩy · tên mảng theo mẫu ngành', OWNER),
      sources: [OWNER],
    },
    {
      slot: 'numbers',
      order: 0,
      size: 'full',
      icon: 'branch',
      title: said('Đích 2 chia xuống từng tuần', OWNER),
      state: { mark: 'prog', text: said('Quý 1 thực tế', BOOKS) },
      conclusion: said(
        '132 tỷ cần 27 lượt tư vấn có đo nhà mỗi showroom mỗi tuần — lượt đủ, nhưng tỷ lệ chốt đang hụt',
        CALC,
      ),
      chain: [
        {
          stage: said('Kết quả năm', OWNER),
          label: said('Doanh thu nội địa', OWNER),
          quantity: quantity(132, 'tỷ/năm', OWNER, 'VND'),
          note: said('= 11 tỷ/tháng · hòa vốn 8,4 tỷ', CALC, { 1: BOOKS }),
          mode: 'plain',
        },
        {
          stage: said('Mục tiêu quý', CALC),
          label: said('Đơn mới mỗi quý', CALC),
          quantity: quantity(345, 'đơn', CALC),
          note: said('× 96 triệu/đơn', BOOKS),
          tag: tag('green', 'Q1 đang 281/345 · đúng nhịp', BOOKS),
          mode: 'plain',
        },
        {
          stage: said('Tỷ lệ chốt', CALC),
          label: said('Khách đo nhà rồi ký', CALC),
          quantity: quantity(25, '%', CALC),
          note: said('Q1 thực tế 23%', BOOKS),
          tag: tag('red', 'Đang hụt 2 điểm', BOOKS),
          mode: 'short',
        },
        {
          stage: said('Việc mỗi tuần (đội tự quyết)', OWNER),
          label: said('Lượt tư vấn có đo nhà', CALC),
          quantity: quantity(27, 'lượt/showroom/tuần', CALC),
          note: said('4 showroom · Q1 trung bình 28', BOOKS),
          tag: tag('green', 'Đủ', BOOKS),
          mode: 'act',
        },
      ],
      callout: {
        tone: 'blue',
        lead: said('Nút đang hụt là tỷ lệ chốt', CALC),
        text: said(
          ', không phải lượt tư vấn. Tăng lượt sẽ không cứu được doanh thu — cần gói "Phòng khách trọn bộ, giao đúng ngày nhận nhà" chạy xong tháng 3.',
          ADVISOR,
        ),
      },
      footer: said('Số do máy tính, không do AI nhẩm', CALC),
      sources: [OWNER, BOOKS, ADVISOR],
    },
    {
      slot: 'numbers',
      order: 1,
      size: 'full',
      money: true,
      icon: 'money',
      title: said('Tiền 12 tháng', BOOKS),
      state: { mark: 'done', text: said('Cập nhật 28/02', BOOKS) },
      conclusion: said(
        'Kịch bản cơ sở luôn trên sàn; kịch bản xấu thủng sàn từ tháng 9 đến tháng 11',
        CALC,
      ),
      tiles: [
        { label: said('Hòa vốn mỗi tháng', BOOKS), quantity: quantity(8.4, 'tỷ', BOOKS, 'VND') },
        {
          label: said('Doanh thu cần mỗi tháng', OWNER),
          quantity: quantity(11, 'tỷ', OWNER, 'VND'),
        },
        {
          label: said('Mỗi 10 đơn thêm phải ứng', ADVISOR),
          quantity: quantity(0.18, 'tỷ', ADVISOR, 'VND'),
        },
        {
          label: said('Vốn lưu động cần thêm', NGAN),
          quantity: quantity(1.5, 'tỷ', NGAN, 'VND'),
        },
      ],
      chart: {
        start: '2027-01-01',
        today: 2,
        floor: quantity(1.9, 'tỷ', CALC, 'VND'),
        series: [
          { kind: 'actual', from: 0, values: [7.4, 6.8], provenance: NGAN },
          {
            kind: 'base',
            from: 0,
            values: [7.4, 6.8, 6.3, 5.9, 6.4, 6.0, 5.2, 4.6, 4.1, 3.8, 4.4, 5.3],
            provenance: CALC,
          },
          {
            kind: 'good',
            from: 2,
            values: [6.5, 6.9, 7.6, 7.4, 6.8, 6.4, 6.0, 5.8, 6.5, 7.6],
            provenance: ADVISOR,
          },
          {
            kind: 'bad',
            from: 2,
            values: [6.0, 4.6, 4.7, 4.0, 3.0, 2.3, 1.7, 1.2, 1.6, 2.4],
            provenance: ADVISOR,
          },
        ],
        alert: tag('red', 'Xấu: T9–T11 dưới sàn', CALC),
      },
      sources: [BOOKS, ADVISOR],
      evidence: {
        title: said('Tiền dùng được và 12 tháng tới', BOOKS),
        conclusion: said(
          'Kết luận: kịch bản cơ sở luôn trên sàn 1,9 tỷ; kịch bản xấu thủng sàn T9–T11. Kết luận này vẫn đúng khi tính cả khoản chưa rõ bên dưới.',
          CALC,
        ),
        waterfall: {
          title: said('Từ số dư ngân hàng tới tiền dùng được · 28/02', BOOKS),
          confirmed: said('chị Ngân xác nhận 01/03 09:12', NGAN),
          rows: [
            {
              label: said('Số dư 3 tài khoản (VCB, ACB, BIDV)', record('Sao kê 28/02')),
              quantity: quantity(10.9, QUOTED, record('Sao kê 28/02')),
              sign: 'start',
            },
            {
              label: said('Cọc khách chưa giao hàng (86 đơn)', record('Sổ cọc')),
              quantity: quantity(2.1, QUOTED, record('Sổ cọc')),
              sign: 'minus',
            },
            {
              label: said('Nợ vay đến hạn trong 30 ngày', record('HĐ vay VCB')),
              quantity: quantity(1.2, QUOTED, record('HĐ vay VCB')),
              sign: 'minus',
            },
            {
              label: said('Thuế GTGT tháng 2 và thuế TNDN tạm nộp', record('Tờ khai')),
              quantity: quantity(0.8, QUOTED, record('Tờ khai')),
              sign: 'minus',
            },
            {
              label: said('Tiền dùng được', CALC),
              quantity: quantity(6.8, 'tỷ', NGAN, 'VND'),
              sign: 'total',
              note: said('đủ 54 ngày', CALC),
            },
          ],
        },
        facts: [
          {
            label: said('Chi bắt buộc mỗi tháng', BOOKS),
            detail: said(
              'Lương 2,4 (có lương chủ theo giá thị trường) · thuê showroom, xưởng 0,6 · lãi vay 0,2 · tiền hàng đã đặt 0,6',
              BOOKS,
            ),
            quantity: quantity(3.8, 'tỷ', BOOKS, 'VND'),
          },
          {
            label: said('Lãi đóng góp trên doanh thu', BOOKS),
            detail: said('12 tháng năm 2026', BOOKS),
            quantity: quantity(45, '%', BOOKS),
          },
          {
            label: said('Khách dự án trả sau, trung bình', BOOKS),
            detail: said('Sổ công nợ 2026, 41 dự án', BOOKS),
            quantity: quantity(52, 'ngày', BOOKS),
          },
          {
            label: said('Kịch bản xấu: đơn dự án trả chậm thêm 45 ngày', ADVISOR),
            detail: said('Chưa ai xác nhận, chưa dùng để chốt', ADVISOR),
            quantity: quantity(30, '%', ADVISOR),
          },
        ],
        calc: [
          said(
            'Hòa vốn = 3,8 tỷ ÷ 45% = **8,4 tỷ/tháng** · Sàn = 3,8 tỷ × 15/30 = **1,9 tỷ**',
            CALC,
          ),
          said('Số ngày đủ chi = 6,8 ÷ 3,8 × 30 = **54 ngày**', CALC),
        ],
        calcNote: said('Máy tính chạy 28/02 23:40 · không phải AI nhẩm', CALC),
        unknowns: [
          {
            label: said('Lịch trả gốc khoản vay mua máy CNC (3,6 tỷ)', NGAN),
            detail: said(
              'Đã hỏi chị Ngân 01/03. Nếu phải trả 1,2 tỷ trong tháng 4: còn đủ 44 ngày, vẫn trên sàn — kết luận không đổi. Nếu trả cả 3,6 tỷ: còn 25 ngày, cần dời 1 việc tốn tiền.',
              CALC,
            ),
            state: 'none',
          },
        ],
        history: [
          { text: said('31/01 · 7,4 tỷ · chị Ngân xác nhận', NGAN) },
          { text: said('28/02 · 6,8 tỷ · giảm 0,6: trả thưởng Tết 0,9, thu thêm 0,3', NGAN) },
          { text: said('Sửa số chỉ qua đề xuất; tháng 1 và 2 đã khóa sổ', BOOKS) },
        ],
      },
    },
    {
      slot: 'market',
      order: 0,
      icon: 'flag',
      title: said('Vì sao đánh nhóm này trước', OWNER),
      state: { mark: 'done', text: said('Đã chốt', OWNER) },
      conclusion: said(
        'Nhà nhận căn hộ mới quanh showroom mua cùng thứ, cùng lúc, và kéo nhau mua',
        OWNER,
      ),
      checks: [
        {
          label: said('Mua cùng một thứ:', OWNER),
          text: said('trọn bộ phòng khách gỗ 80–150 triệu', BOOKS),
        },
        {
          label: said('Cùng nhịp mua:', OWNER),
          text: said('chốt trong 4–8 tuần trước ngày nhận nhà', SURVEY),
        },
        {
          label: said('Nói chuyện với nhau:', OWNER),
          text: said('chung nhóm cư dân; 1 nhà hài lòng kéo thêm 2–3 nhà', SURVEY),
        },
      ],
      rows: [
        {
          label: said('Đánh trước', OWNER),
          text: said('10 dự án bàn giao quý 2, mỗi dự án có người đi gặp và ngày hẹn', HA),
        },
        {
          label: said('Khách đầu', OWNER),
          text: said('Chị Hạnh, Thủ Đức — sofa và kệ TV, 96 triệu', BOOKS),
        },
        { label: said('Đánh sau', OWNER), text: said('Phòng ngủ cho khách cũ (2028)', OWNER) },
      ],
      link: { to: 'market', label: said('Mở 10 dự án', HA) },
      sources: [OWNER],
    },
    {
      slot: 'market',
      order: 1,
      size: 'full',
      icon: 'users',
      title: said('Khách đang chọn ai', SURVEY),
      state: { mark: 'none', text: said('Trong 100 nhà ở phần mình với tới', SURVEY) },
      conclusion: said(
        'Đối thủ lớn nhất là "thuê thợ đóng như cũ" — 38 trong 100 nhà, không phải hàng nhập',
        SURVEY,
      ),
      table: {
        columns: [
          'Khách chọn',
          'Trong 100 nhà',
          'Giá phòng khách',
          'Giao',
          'Mình thắng ở đâu',
          'Mình thua ở đâu',
        ].map((text) => said(text, SURVEY)),
        right: [1],
        rows: [
          {
            cells: [
              'Thuê thợ đóng tại chỗ',
              '38',
              '60–90 triệu',
              '4–6 tuần, hay trễ',
              'Gỗ thật, giao đúng ngày',
              'Đắt hơn 20–30%',
            ],
            tag: tag('neutral', 'cách cũ', SURVEY),
            strong: true,
          },
          {
            cells: [
              'Chuỗi An Gia · gỗ công nghiệp',
              '27',
              '45–70 triệu',
              '7 ngày',
              'Gỗ thật, bền 15 năm',
              'Giá; giao nhanh hơn mình',
            ],
          },
          {
            cells: [
              'Mộc Phát và hãng gỗ thật khác',
              '15',
              '90–160 triệu',
              '3–5 tuần',
              'Khung giao 2 giờ, bảo hành 5 năm',
              'Ngang giá, ngang chất lượng',
            ],
          },
          {
            cells: [
              'Bella Casa · hàng Ý nhập',
              '12',
              '180–300 triệu',
              '6–8 tuần chờ hàng',
              'Rẻ hơn một nửa, giao nhanh hơn',
              'Tên tuổi, mẫu mã',
            ],
          },
          {
            cells: ['Mộc Lam', '8', '80–150 triệu', '21 ngày → đích 10', '—', '—'],
            self: true,
            strong: true,
          },
        ].map((row) => ({ ...row, cells: row.cells.map((cell) => said(cell, SURVEY)) })),
      },
      footer: said('Độ chắc: vừa (± 5 nhà)', ADVISOR),
      sources: [
        record('Khảo sát 120 khách ghé showroom + 40 cuộc gọi khách không mua · T9–T10/2026', true),
        record('Giá: 3 báo giá đối thủ · 01/2027', true),
      ],
    },
    {
      slot: 'market',
      order: 2,
      icon: 'user',
      title: said('Khách hàng chính', OWNER),
      state: { mark: 'done', text: said('Đã chốt', OWNER) },
      conclusion: said('Gia đình mới nhận nhà mua vì giao đúng ngày, không vì giá', SURVEY),
      rows: [
        {
          label: said('Khách thật', OWNER),
          text: said('Chị Hạnh, Thủ Đức — sofa và kệ TV, 96 triệu (T8/2026)', BOOKS),
        },
        {
          label: said('Mua vì', OWNER),
          text: said('① Giao đúng ngày nhận nhà ② Gỗ thật, bền', SURVEY),
        },
        {
          label: said('Ai quyết', OWNER),
          text: said('Cả nhà chọn mẫu; người trả tiền duyệt; kiến trúc sư gợi ý', SURVEY),
        },
        { label: said('Bực nhất', OWNER), text: said('Không biết chắc ngày giao', SURVEY) },
        { label: said('Không bán', OWNER), text: said('Đơn dự án đòi nợ quá 60 ngày', OWNER) },
      ],
      sources: [SURVEY, OWNER],
    },
    {
      slot: 'market',
      order: 3,
      icon: 'scale',
      title: said('Thắng, thua khi báo giá dự án', QUOTES),
      state: { mark: 'none', text: said('Năm 2026', QUOTES) },
      conclusion: said(
        'Báo giá 41 dự án, thắng 14 — thua nhiều nhất vì giá, không vì chất lượng',
        QUOTES,
      ),
      ranked: [
        ['green', 'Thắng 14', 'Giao đúng hẹn, gỗ thật', 34],
        ['red', 'Thua 11', 'An Gia rẻ hơn 18–25%', 27],
        ['red', 'Thua 9', 'Nhà thầu tổng gộp vào gói xây', 22],
        ['red', 'Thua 5', 'Mộc Phát giao nhanh hơn 1 tuần', 12],
        ['neutral', 'Hoãn 2', 'Chủ đầu tư dời bàn giao', 5],
      ].map(([tone, label, text, share]) => ({
        tag: tag(tone as 'green' | 'red' | 'neutral', label as string, QUOTES),
        text: said(text as string, QUOTES),
        share: quantity(share as number, '%', QUOTES),
      })),
      link: { to: 'market', label: said('Mở sổ thắng thua', QUOTES) },
      sources: [QUOTES],
    },
    {
      slot: 'market',
      order: 4,
      icon: 'layers',
      title: said('Sản phẩm nào gánh, nào kéo', BOOKS),
      state: { mark: 'done', text: said('Đã chốt', OWNER) },
      conclusion: said(
        'Sofa và kệ TV gánh 51% lãi gộp; bàn ăn 10 chỗ lỗ khi tính đủ chi phí',
        BOOKS,
      ),
      ranked: [
        ['green', 'Gánh lãi', 'Sofa gỗ, kệ TV', 51],
        ['neutral', 'Làm theo đơn', 'Tủ áo, kệ âm tường', 22],
        ['neutral', 'Giữ dòng tiền', 'Bàn ghế ăn 4–6 chỗ', 19],
        ['blue', 'Kéo khách', 'Bàn trà, ghế đơn', 6],
        ['red', 'Cân nhắc bỏ', 'Bàn ăn 10 chỗ · lỗ 3%', 2],
      ].map(([tone, label, text, share]) => ({
        tag: tag(tone as 'green' | 'red' | 'neutral' | 'blue', label as string, BOOKS),
        text: said(text as string, BOOKS),
        share: quantity(share as number, '%', BOOKS),
      })),
      footer: said('% lãi gộp 12 tháng', BOOKS),
      sources: [BOOKS],
    },
    {
      slot: 'risks',
      order: 0,
      size: 'two',
      icon: 'shield',
      title: said('Rủi ro đã thấy trước', ADVISOR),
      state: { mark: 'done', text: said('Đã chốt', OWNER) },
      conclusion: said('3 điều có thể làm hỏng kế hoạch — điều số 1 đang xảy ra', ADVISOR),
      risks: [
        {
          title: said('Xưởng chưa quen chạy theo đơn, giao còn trễ hơn trong 2 tháng đầu', ADVISOR),
          detail: said(
            'Dấu hiệu sớm: giao đúng hẹn dưới 90% hai tuần liền — **đã chạm từ tuần 8** · Cách đỡ: giữ sẵn 15% hàng cho 10 mẫu chạy',
            ADVISOR,
            { 1: DUC },
          ),
          level: 'now',
          tag: tag('red', 'Đang xảy ra', DUC),
        },
        {
          title: said('Thuê xe ngoài làm chi phí giao vượt dự tính', ADVISOR),
          detail: said(
            'Dấu hiệu sớm: chi phí giao trên 1,2 triệu/đơn · Cách đỡ: gom tuyến theo khung 2 giờ, theo quận',
            ADVISOR,
          ),
          level: 'high',
          tag: tag('neutral', 'Vừa', ADVISOR),
        },
        {
          title: said('Khách dự án ép giá, kéo lãi gộp xuống', ADVISOR),
          detail: said(
            'Dấu hiệu sớm: đơn dự án dưới 30% lãi gộp · Cách đỡ: từ chối theo danh sách "Không làm"',
            ADVISOR,
          ),
          level: 'medium',
          tag: tag('neutral', 'Vừa', ADVISOR),
        },
      ],
      sources: [ADVISOR, OWNER],
    },
    {
      slot: 'risks',
      order: 1,
      icon: 'clock',
      title: said('Cách làm tạm, phải gỡ', OWNER),
      state: { mark: 'none', text: said('Còn 23 ngày', CALC), tone: 'amber' },
      conclusion: said('Giảm 5% cho khách cọc sớm quý 1 — dùng tạm, phải gỡ trước 31/03', OWNER),
      rows: [
        {
          label: said('Tác hại sau', ADVISOR),
          text: said('Khách quen chờ khuyến mãi, kéo giá cả năm', ADVISOR),
        },
        {
          label: said('Chỉ số canh', ADVISOR),
          text: said('Đơn có giảm giá không quá 20% — đang 14%', BOOKS, { 0: ADVISOR }),
        },
        {
          label: said('Việc gỡ', OWNER),
          text: said('Thay bằng cam kết "trễ hẹn hoàn 2%" từ 01/04', OWNER),
        },
      ],
      sources: [OWNER],
    },
  ];
  for (const block of blocks) await save('block', block);

  /* ---------- sổ công ty ---------- */
  const notes: [StrategyData<'notebook'>['type'], ReturnType<typeof said>, StrategyProvenance][] = [
    [
      'fact',
      said('Tiền dùng được 28/02 là 6,8 tỷ, đủ chi 54 ngày; sàn an toàn 1,9 tỷ.', NGAN, {
        4: CALC,
      }),
      NGAN,
    ],
    [
      'fact',
      said('Năm 2026 báo giá 41 dự án, thắng 14; thua 11 lần vì An Gia rẻ hơn 18–25%.', QUOTES),
      QUOTES,
    ],
    [
      'fact',
      said(
        'Khảo sát 120 khách: lý do số 1 là giao đúng ngày (41 người), gỗ thật thứ 2 (27 người).',
        SURVEY_SEPT,
      ),
      SURVEY_SEPT,
    ],
    ['promise', said('Chị Hà gọi 10 khách vừa mua tháng 2, hỏi vì sao chọn Mộc Lam.', HA), HA],
    [
      'promise',
      said('Anh Quang báo ngày gỗ sồi đợt 3 về, trong câu hỏi tuần này.', ADVISOR),
      ADVISOR,
    ],
    [
      'open_question',
      said(
        'Gỗ sồi đợt 3 về ngày nào? Nếu trễ quá 20/03 thì đổi 2 mẫu bán chạy sang gỗ óc chó.',
        DUC,
      ),
      DUC,
    ],
    [
      'open_question',
      said('Lịch trả gốc khoản vay máy CNC 3,6 tỷ: trả 1,2 tỷ trong tháng 4 hay cả 3,6 tỷ?', NGAN),
      NGAN,
    ],
  ];
  for (const [type, text, provenance] of notes) {
    await save('notebook', {
      type,
      text,
      date: type === 'promise' ? instant(onOrAfter(today, 3), '17:00:00') : now.toISOString(),
      provenance,
      status: 'active',
    });
  }
  const preferences = [
    'Nói ngắn, đưa số trước, đừng lý thuyết.',
    'Không giảm giá quá 10%, kể cả khi An Gia giảm.',
  ];
  for (const text of preferences) {
    const words = strategyOwnerText(text, new Date(ownerAt));
    await save('notebook', {
      type: 'owner_preference',
      text: words,
      quote: text,
      date: ownerAt,
      provenance: words.provenance,
      status: 'active',
    });
  }
  const decision = strategyOwnerText(
    'Chốt: năm 2027 thắng bằng giao đúng hẹn, giữ giá, không khuyến mãi sâu.',
    new Date(decidedAt),
  );
  await save('notebook', {
    type: 'decision',
    text: decision,
    quote: decision.text,
    date: decidedAt,
    provenance: decision.provenance,
    status: 'active',
    decisionRef: { kind: 'strategy', id: page.id },
  });

  /* ---------- tóm tuần ---------- */
  await save('summary', {
    roundId: round.id,
    perGoal: [
      {
        goalId: goals[0].id,
        status: 'off_track',
        bullets: [said('Gỗ sồi về thiếu, anh Đức đề nghị đổi 2 mẫu sang gỗ óc chó.', DUC)],
      },
      {
        goalId: goals[1].id,
        status: 'on_track',
        bullets: [said('Đã gặp 6/10 dự án.', HA)],
      },
      {
        goalId: goals[2].id,
        status: 'unknown',
        bullets: [said('đúng kế hoạch.', ADVISOR)],
      },
    ],
    flags: [
      {
        headId: head('anh Quang').id,
        kind: 'missing',
        note: said('chưa trả lời câu về gỗ sồi', ADVISOR),
      },
    ],
    ownerDecisions: [said('chị Hà xin 40 triệu quảng cáo', HA)],
  });

  /* ---------- hôm nay ---------- */
  await save('today', {
    date: today,
    items: [
      {
        id: id(),
        title: said('Anh hay nói "khách mua vì gỗ thật". Chưa có số nào chứng minh.', ADVISOR),
        recommendation: {
          who: 'chị Hà',
          deadline: onOrAfter(today, 3),
          cost: quantity(0, 'đồng', ADVISOR, 'VND'),
          note: said(
            'Thứ Tư, chị Hà gọi 10 khách vừa mua tháng 2, hỏi đúng một câu: "Vì sao anh chị chọn Mộc Lam?". Mất 1 buổi chiều, không tốn tiền.',
            ADVISOR,
          ),
          why: said(
            'Nếu đa số nói "giao đúng ngày" thì quảng cáo nói về giao đúng ngày, đừng nói về gỗ.',
            ADVISOR,
          ),
        },
        actionLabel: 'Giao chị Hà',
        ref: { kind: 'claim', id: claimIds[0] },
        status: 'open',
      },
      {
        id: id(),
        title: said('An Gia sắp mở 2 cửa hàng ở Thủ Đức, ngay cạnh showroom của mình.', HA),
        recommendation: {
          who: 'chị Hà, anh Phát',
          deadline: '2027-03-31',
          cost: quantity(60, 'triệu', ADVISOR, 'VND'),
          note: said(
            'không giảm giá. Trước 31/03, chào gói "giao đúng ngày nhận nhà" cho 5 dự án Thủ Đức sắp bàn giao. Chị Hà và anh Phát đi gặp ban quản lý.',
            ADVISOR,
          ),
          why: said(
            'Lý do: 14 lần thắng năm ngoái đều không giảm giá. Xem so sánh 3 hướng ở trang Hướng đi cần chọn.',
            QUOTES,
            { 1: ADVISOR },
          ),
        },
        actionLabel: 'Xem ba hướng',
        secondary: 'later',
        ref: { kind: 'options', id: choice.id },
        status: 'open',
      },
      {
        id: id(),
        title: said(
          'Đơn giao đúng hẹn còn 85%. Ba tuần liền dưới 90%, mục tiêu 95% có thể trượt.',
          DUC,
          { 2: goalQuote },
        ),
        recommendation: {
          who: 'anh Quang',
          deadline: onOrAfter(today, 5),
          cost: quantity(0, 'đồng', ADVISOR, 'VND'),
          note: said(
            'hỏi anh Quang (mua hàng) trong câu hỏi tuần này: gỗ sồi đợt 3 về ngày nào. Nếu trễ quá 20/03, chuyển 2 mẫu bán chạy sang gỗ óc chó đang có sẵn.',
            ADVISOR,
          ),
          why: said('Quân sư đã soạn sẵn câu hỏi, chỉ cần bấm gửi.', ADVISOR),
        },
        actionLabel: 'Gửi câu hỏi',
        ref: { kind: 'round', id: round.id },
        status: 'open',
      },
    ],
    keyNumbers: [
      {
        label: 'Tiền',
        quantity: quantity(6.8, 'tỷ', NGAN, 'VND'),
        note: said('Đủ chi 54 ngày. Mức an toàn là 15 ngày.', CALC),
      },
    ],
  });
  if (!(await db.setStrategySelection(scope))) throw new Error('DEMO_SELECTION_FAILED');
  return {
    companyId: company.id,
    ownerId: identity.ownerId,
    seeded: true,
    counts: await counts(db, scope),
  };
}
