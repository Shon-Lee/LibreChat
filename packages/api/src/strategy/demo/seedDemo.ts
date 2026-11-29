import { randomBytes } from 'node:crypto';
import {
  strategyOwnerText,
  strategyBusinessDay,
  strategyBusinessWeek,
  strategyDataSchemas,
  strategyNarrativeSchema,
  STRATEGY_LIMITS,
} from 'librechat-data-provider';
import type {
  StrategyKind,
  StrategyData,
  StrategyResult,
  StrategyRecord,
  StrategyIdentity,
  StrategyScope,
  StrategyProvenance,
  StrategyQuantity,
} from 'librechat-data-provider';
import type { StrategyMethods } from '@librechat/data-schemas';
import {
  notes,
  rules,
  heads,
  sources,
  ownerClaims,
  PHU_AN_NAME,
  checkInAnswers,
  checkInQuestions,
  PHU_AN_DESCRIPTION,
} from './phuAn';

export const id = (): string => randomBytes(12).toString('hex');
const dayMs = 86400000;
export const shift = (day: string, offset: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + offset * dayMs).toISOString().slice(0, 10);
export const instant = (day: string, time = '09:00:00'): string =>
  new Date(`${day}T${time}+07:00`).toISOString();

export interface DemoTimeline {
  today: string;
  days: string[];
  session: (number: number) => string;
  currentWeek: string;
}

export function demoTimeline(now: Date): DemoTimeline {
  const today = strategyBusinessDay(now);
  const first = shift(today, -21);
  const endOfFirstWeek = shift(strategyBusinessWeek(new Date(instant(first))), 6);
  // Late-week seeds can share a session day while keeping all three in the case's first week.
  const second = [shift(first, 2), endOfFirstWeek].sort()[0];
  const third = [shift(first, 4), endOfFirstWeek].sort()[0];
  const days = [today, first, second, third, shift(third, 7), today];
  const session = (number: number) => instant(days[number]);
  return { today, days, session, currentWeek: strategyBusinessWeek(now) };
}

export function demoValue<T>(result: StrategyResult<T>): T {
  if (!result.ok) throw new Error(`DEMO_${result.error.code}`);
  return result.value;
}

export const estimate = (method: string, inputSourceIds?: string[]): StrategyProvenance => ({
  kind: 'estimate',
  method,
  ...(inputSourceIds ? { inputSourceIds } : {}),
});
export const quantity = (
  value: number,
  unit: string,
  provenance: StrategyProvenance,
  currency?: string,
): StrategyQuantity => ({ value, unit, provenance, ...(currency ? { currency } : {}) });
export const narrative = (
  text: string,
  numbers: StrategyQuantity[] = [],
): { text: string; numbers: StrategyQuantity[] } => ({ text, numbers });

/** Preserve the case's wording while moving every numeric token into a sourced Quantity. */
function quotedNarrative(text: string, provenance: StrategyProvenance) {
  const numbers: StrategyQuantity[] = [];
  const rendered = text.replace(
    /(\d+(?:[.,]\d+)*)(?:\s*(tỷ|triệu|tr|đ\/kg|%|ngày|tuần|tháng|năm|thùng|hộp|giờ|buổi)(?!\p{L}))?/gu,
    (_match, token: string, suffix: string | undefined) => {
      let vietnamese = token;
      if (token.includes(',')) vietnamese = token.replace(/\./g, '').replace(',', '.');
      else if (/^\d{1,3}(?:\.\d{3})+$/.test(token)) vietnamese = token.replace(/\./g, '');
      numbers.push(quantity(Number(vietnamese), suffix ?? 'theo trích dẫn', provenance));
      return `{${numbers.length - 1}}`;
    },
  );
  return strategyNarrativeSchema.parse(narrative(rendered, numbers));
}

const entityKinds = [
  'source',
  'notebook',
  'claim',
  'market',
  'goals',
  'page',
  'options',
  'rule',
  'head',
  'round',
  'answer',
  'summary',
  'today',
  'binding',
  'block',
] as const;

export async function counts(
  db: StrategyMethods,
  scope: StrategyScope,
): Promise<Record<string, number>> {
  const entries = await Promise.all(
    entityKinds.map(
      async (kind) =>
        [
          kind,
          await db.countStrategyRecords(scope, kind, {
            limit: kind === 'head' ? STRATEGY_LIMITS.heads : 100,
          }),
        ] as const,
    ),
  );
  const goals = await db.getStrategyRecord(scope, 'goals');
  return { company: 1, ...Object.fromEntries(entries), goalItems: goals?.goals.length ?? 0 };
}

export interface DemoSeedOptions {
  now: Date;
  reset?: boolean;
  /** Deployment first-install mode leaves every existing demo untouched, including partial seeds. */
  ifMissing?: boolean;
  /** There is no repository operation to clear every entity for one company. */
  resetCompany: (scope: StrategyScope) => Promise<void>;
}

export interface DemoSeedResult {
  companyId: string;
  ownerId: string;
  seeded: boolean;
  counts: Record<string, number>;
}

/** All writes and owner decisions use the same validated repository as REST and tools. */
export async function seedDemo(
  db: StrategyMethods,
  identity: StrategyIdentity,
  options: DemoSeedOptions,
): Promise<DemoSeedResult> {
  const timeline = demoTimeline(options.now);
  const { today, days, session } = timeline;
  const matching = (await db.listStrategyCompanies(identity, 100)).filter(
    (company) =>
      company.ownerProvenance?.quote.normalize('NFC') === PHU_AN_DESCRIPTION.normalize('NFC'),
  );
  if (matching.length > 1) throw new Error('DEMO_AMBIGUOUS_COMPANY');
  const existing = matching[0];
  const companyData: StrategyData<'company'> = {
    name: PHU_AN_NAME,
    industry: 'Bao bì giấy / thùng carton',
    region: 'Tân Uyên, Bình Dương',
    ownerDescription: PHU_AN_DESCRIPTION,
    ownerSaidAt: session(1),
    ownerProvenance: strategyOwnerText(PHU_AN_DESCRIPTION, new Date(session(1))).provenance,
    websiteText: '',
    profileSummary: narrative(
      'Doanh nghiệp gia đình sản xuất thùng carton; anh Phú dùng Zalo và Excel. Máy còn trống, phụ thuộc khách nội thất xuất Mỹ; ưu tiên khách thực phẩm, dòng tiền và lãi thật. Hồ sơ và số liệu là của công ty mẫu để trình diễn.',
    ),
    activeAt: options.now.toISOString(),
    websiteFetch: 'not_requested',
  };
  if (existing && !options.reset) {
    const scope = { ...identity, companyId: existing.id };
    const actual = await counts(db, scope);
    const expected: Partial<Record<StrategyKind, number>> = {
      source: sources.length,
      notebook: notes.length,
      claim: 5,
      market: 1,
      goals: 1,
      page: 1,
      options: 1,
      rule: rules.length,
      head: 4,
      round: 2,
      answer: 4,
      summary: 1,
      today: 1,
    };
    if (
      !options.ifMissing &&
      Object.entries(expected).some(([kind, count]) => actual[kind] < count)
    )
      throw new Error('DEMO_INCOMPLETE_USE_RESET');
    return { companyId: existing.id, ownerId: identity.ownerId, seeded: false, counts: actual };
  }
  const company = existing ?? demoValue(await db.createStrategyCompany(identity, companyData));
  const scope = { ...identity, companyId: company.id };
  if (existing) {
    await options.resetCompany(scope);
    demoValue(await db.saveStrategyRecord(scope, 'company', companyData, company.id));
  }
  async function save<K extends StrategyKind>(kind: K, data: StrategyData<K>) {
    return demoValue(
      await db.saveStrategyRecord(scope, kind, strategyDataSchemas[kind].parse(data)),
    );
  }
  const sourceIds: string[] = [];
  for (const { session: citedSession, ...source } of sources) {
    const saved = await save('source', { ...source, accessedAt: session(citedSession) });
    sourceIds.push(saved.id);
  }
  const web = (index: number): StrategyProvenance => ({ kind: 'web', sourceId: sourceIds[index] });
  const staff: StrategyRecord<'head'>[] = [];
  for (const head of heads) staff.push(await save('head', { ...head, active: true }));
  const questionMethod = estimate(
    'Câu hỏi của quân sư ở phiên bốn; số trong câu hỏi là mốc cần kiểm, chưa phải câu trả lời đã xác nhận.',
  );
  const questions = staff.map((head, index) => ({
    headId: head.id,
    items: checkInQuestions[index].map((text) => ({
      id: id(),
      text: quotedNarrative(text, questionMethod),
    })),
  }));
  const closedWeek = strategyBusinessWeek(new Date(session(4)));
  const round = await save('round', {
    weekOf: closedWeek,
    closesAt: instant(shift(closedWeek, 6), '23:59:59'),
    status: 'draft',
    questions,
  });
  demoValue(
    await db.transitionStrategyRecord(
      scope,
      'round',
      round.id,
      { kind: 'round_open' },
      new Date(instant(closedWeek)),
    ),
  );
  const answers: StrategyRecord<'answer'>[] = [];
  for (let index = 0; index < staff.length; index++) {
    answers.push(
      await save('answer', {
        roundId: round.id,
        headId: staff[index].id,
        submittedAt: session(4),
        answers: questions[index].items.map((question, questionIndex) => ({
          questionId: question.id,
          text: checkInAnswers[index][questionIndex],
        })),
      }),
    );
  }
  const companyProvenance = (index: number): StrategyProvenance => ({
    kind: 'company_data',
    headId: staff[index].id,
    speakerName: staff[index].name,
    saidAt: session(4),
    answerId: answers[index].id,
  });
  const companyText = (text: string, index: number) =>
    quotedNarrative(text, companyProvenance(index));
  const proposalMethod = estimate(
    'Quân sư đề xuất/ước tính; chưa phải số công ty hay cam kết của khách.',
  );
  const proposalText = (text: string) => quotedNarrative(text, proposalMethod);
  const owner = (text: string, at = 5) => strategyOwnerText(text, new Date(session(at)));

  const goals = [
    {
      id: id(),
      title: owner('165 tỷ cũng mới là mốc tạm.', 1),
      metric: 'Doanh thu năm',
      target: quantity(165, 'tỷ đồng', owner('165 tỷ cũng mới là mốc tạm.', 1).provenance, 'VND'),
      deadline: '2027-12-31',
      ownerName: 'anh Phú',
      status: 'needs_decision',
    },
    {
      id: id(),
      title: narrative(
        'Lấp đầy máy đang có — mốc quý đầu năm là đề xuất phiên đầu, chưa được chủ chốt thành chỉ tiêu năm.',
      ),
      metric: 'Công suất hai dây chuyền',
      target: quantity(85, '%', proposalMethod),
      deadline: '2027-03-31',
      ownerName: 'anh Tâm',
      status: 'off_track',
    },
    {
      id: id(),
      title: narrative(
        'Khách thực phẩm có tên — yêu cầu chủ; chưa đặt chỉ tiêu doanh thu khách mới. Hạn theo rào trước, chưa phải đích năm đã chốt.',
      ),
      metric: 'Khách thực phẩm có tên và nhu cầu',
      target: quantity(
        5,
        'khách',
        owner(
          'Bảo Ngân lọc trước 5 khách thực phẩm có tên, đang dùng thùng 5 lớp, mỗi tháng mua bao nhiêu.',
          2,
        ).provenance,
      ),
      deadline: shift(days[3], 42),
      ownerName: 'chị Ngân',
      status: 'off_track',
    },
  ] satisfies StrategyData<'goals'>['goals'];
  await save('goals', { goals });
  const page = demoValue(
    await db.proposeStrategyPage(
      scope,
      {
        bottleneck: narrative(
          'Nút thắt là khách, không phải máy. Quá phụ thuộc khách nội thất xuất Mỹ; cần giữ tiền và kiểm lãi từng đơn.',
        ),
        direction: narrative(
          'Chọn A: bán thêm bằng máy đang có; thực phẩm trước điện tử. Offset thuê ngoài để thử, chưa mua máy.',
        ),
        notDoing: [
          narrative('Hoãn dây chuyền thứ ba; không mua máy offset; không hạ giá đại trà.'),
        ],
      },
      new Date(session(3)),
    ),
  );
  // Only the direction and exclusions were explicitly accepted. Diagnosis and annual goals remain proposals.
  demoValue(
    await db.transitionStrategyRecord(
      scope,
      'page',
      page.id,
      { kind: 'page_decide', parts: ['direction', 'notDoing'] },
      new Date(session(3)),
    ),
  );
  demoValue(
    await db.proposeStrategyPage(
      scope,
      { goals: goals.map((goal) => goal.id) },
      new Date(session(4)),
    ),
  );
  const comparison = await save('options', {
    question: narrative('Bán thêm bằng máy cũ, mua dây chuyền hay làm offset?'),
    options: [
      {
        label: 'A',
        summary: narrative(
          'Bán thêm bằng máy đang có; khách thực phẩm trong nước, hàng nặng; thử offset thuê ngoài.',
        ),
        cost: proposalText(
          'Không mua máy; công bán hàng và làm mẫu. Thêm người bán khoảng 15–20 triệu/tháng chỉ là ước tính, chưa duyệt.',
        ),
        gain: narrative(
          'Tận dụng công suất trống; vẫn phải trừ giấy, điện, xe, tăng ca, tồn kho, phải thu, phải trả và lãi vay.',
        ),
        risk: narrative(
          'Khách ép giá, giấy tăng; bảng lãi thật chưa xong. Đã rút nhận định lãi thêm gần như trọn phần bán thêm.',
        ),
      },
      {
        label: 'B',
        summary: narrative('Mua thêm dây chuyền carton thứ ba.'),
        cost: quotedNarrative(
          'Khoảng 35 tỷ tiền máy theo lời chủ; chưa tính vốn lưu động và lãi vay.',
          owner(ownerClaims[1], 1).provenance,
        ),
        gain: narrative('Thêm công suất khi đã có đơn; hiện máy cũ chưa đầy.'),
        risk: quotedNarrative(
          'Lãi vay cho máy nằm không; SCGP thêm 26.800 tấn/năm, chạy tháng 9/2027.',
          web(10),
        ),
      },
      {
        label: 'C',
        summary: narrative('Tự đầu tư offset cao cấp cho mỹ phẩm và thực phẩm.'),
        cost: narrative(
          'Chưa có báo giá Việt Nam; cần máy in, bế, dán, cán màng và thợ màu. Tham khảo máy Pháp cũ không đủ để lập ngân sách.',
        ),
        gain: narrative('Có thể bán giá cao hơn; lãi gấp đôi chưa được kiểm.'),
        risk: quotedNarrative(
          'Chưa có khách và thợ; SCGP sở hữu 70% Starprint với 16.500 tấn/năm offset.',
          web(13),
        ),
      },
    ],
    recommended: 'A',
    status: 'proposed',
  });
  demoValue(
    await db.transitionStrategyRecord(
      scope,
      'options',
      comparison.id,
      { kind: 'option_decide', label: 'A' },
      new Date(session(3)),
    ),
  );

  const claimEvidence = [
    {
      verdict: 'false',
      text: narrative(
        'Mức {0}–{1} là số cũ, khác phạm vi; thùng carton dùng khoảng {2}–{3}/năm. VPPA ghi tiêu thụ tăng {4}.',
        [
          quantity(15, '%', web(4)),
          quantity(20, '%', web(4)),
          quantity(
            6,
            '%',
            estimate(
              'Khoảng làm việc trong sổ cuối, đối chiếu Ken Research 11,6% và Mordor 6,2%; hai báo cáo khác phạm vi.',
              [sourceIds[1], sourceIds[7]],
            ),
          ),
          quantity(
            12,
            '%',
            estimate('Làm tròn cận trên Ken Research 11,6% thành 12%, theo phiên hai.', [
              sourceIds[1],
            ]),
          ),
          quantity(7, '%', web(6)),
        ],
      ),
      provenance: web(6),
      check:
        'Đối chiếu phạm vi và kỳ báo cáo VPPA, Ken Research, Mordor; không dùng số cũ toàn ngành.',
    },
    {
      verdict: 'false',
      text: companyText(
        'Máy tháng 10 mới 57% và 54%, đang tụt; không từ chối đơn. Chưa có danh sách khách đủ đáp ứng đích tăng doanh thu của chủ; sai nếu chỉ dựa thị trường.',
        1,
      ),
      provenance: companyProvenance(1),
      check:
        'Anh Tâm đối chiếu giờ máy; chị Ngân đếm khách có tên và đơn xác nhận trước khi mở lại đầu tư.',
    },
    {
      verdict: 'insufficient',
      text: companyText(
        'Khách nội thất chiếm 24% vừa đòi giảm giá vừa lùi trả 2,4 tỷ. Quan hệ lâu năm không phải cam kết ở lại; chưa có kết luận riêng cho mọi khách FDI.',
        2,
      ),
      provenance: companyProvenance(2),
      check:
        'Anh Phú hỏi kế hoạch sản lượng và lịch trả; chị Ngân xác nhận từng khách, không suy rộng.',
    },
    {
      verdict: 'insufficient',
      text: narrative(
        'Không tìm được bằng chứng biên lãi riêng offset gấp đôi. Báo cáo đối thủ và quy mô thị trường không xác nhận lợi nhuận Phú An.',
      ),
      provenance: web(15),
      check:
        'Gia công ngoài trong sáu tháng, theo dõi khách đặt lặp lại và tính đủ chi phí từ đơn thật.',
    },
    {
      verdict: 'unchecked',
      text: narrative(
        'Các phiên chưa kiểm riêng nhận định đối thủ Trung Quốc. SCGP là doanh nghiệp Thái Lan, không đủ bác bỏ hoặc xác nhận nhận định này.',
      ),
      provenance: estimate(
        'Đối chiếu toàn bộ phiên: chưa có nguồn về đối thủ Trung Quốc; không thay bằng thông tin SCGP.',
      ),
      check:
        'Chị Ngân hỏi khách và nhà cung cấp về đối thủ có tên, vị trí xưởng và báo giá giao tận nơi.',
    },
  ] as const;
  for (let index = 0; index < ownerClaims.length; index++) {
    const evidence = claimEvidence[index];
    await save('claim', {
      text: owner(ownerClaims[index], 1),
      saidAt: session(1),
      verdict: evidence.verdict,
      evidence: [{ text: evidence.text, provenance: evidence.provenance }],
      cheapCheck: narrative(evidence.check),
      note: narrative(
        'Giữ nguyên lời anh/chị; kết luận dựa trên bằng chứng đang có, chưa kiểm thêm.',
      ),
    });
  }

  await save('market', {
    tiers: {
      total: {
        ...quantity(1261000000, 'USD', web(1), 'USD'),
        year: 2025,
        note: quotedNarrative(
          'Thùng carton cả nước; khoảng 33.000 tỷ đồng là quy đổi của quân sư, không phải số vùng.',
          estimate(
            'Quy đổi gần đúng từ 1.261 triệu USD theo phiên hai; tỷ giá quy đổi ngầm khoảng 26.170 VND/USD.',
            [sourceIds[1]],
          ),
        ),
      },
      reachable: {
        ...quantity(
          5500,
          'tỷ đồng/năm',
          estimate(
            '33.000 tỷ × 40% Đông Nam Bộ (giả định chưa có nguồn vùng) × 41% thực phẩm–đồ uống ≈5.400 tỷ; phiên hai làm tròn 5.000–6.000 tỷ quanh 50km. Không dùng đặt đích.',
            [sourceIds[1], sourceIds[7]],
          ),
          'VND',
        ),
        year: 2027,
        note: narrative(
          'Ước tính độ lớn, chủ chưa chấp nhận làm căn cứ đặt chỉ tiêu; chưa có số liệu vùng.',
        ),
      },
      winnable_this_year: {
        ...quantity(
          25,
          'tỷ đồng/năm',
          estimate(
            'Đề xuất ban đầu 20–30 tỷ = 7–10 khách × khoảng 3 tỷ/năm, lấy giữa khoảng để hiển thị; chủ yêu cầu rút dự báo cho đến khi có năm khách cụ thể. Không phải mục tiêu đã duyệt.',
          ),
          'VND',
        ),
        year: 2027,
        note: narrative(
          'Đề xuất ban đầu đã bị chủ bác làm chỉ tiêu. Chưa đủ khách có tên, sản lượng và lý do đổi nhà cung cấp.',
        ),
      },
    },
    targetCustomers: [
      {
        id: id(),
        name: 'An Hòa Foods',
        segment: 'Thực phẩm trong nước',
        status: 'contacted',
        why: companyText(
          'Đang mua Thành Đạt; hỏi 10.000 hộp quà Tết, chưa rõ có cần giá thùng carton. Chưa đủ thông tin pháp nhân.',
          0,
        ),
      },
      {
        id: id(),
        name: 'Nam Việt Food',
        segment: 'Thực phẩm / chịu ẩm',
        status: 'contacted',
        why: companyText(
          'Đang mua Tân Lập; muốn thử 500 thùng chịu ẩm. Chờ mẫu, giá phủ và bảng lãi thật.',
          0,
        ),
      },
      {
        id: id(),
        name: 'Bếp Việt',
        segment: 'Thực phẩm trong nước',
        status: 'target',
        why: narrative('Chưa rõ đang mua của ai; chưa tính là khách đủ thông tin.'),
      },
    ],
    lossLog: [
      {
        id: id(),
        customer: 'Hoàng Gia',
        lostAt: session(4),
        reason: companyText(
          'Giao trễ hai đợt. Ngày này là ngày ghi nhận; ngày mất khách thực tế chưa rõ.',
          0,
        ),
      },
      {
        id: id(),
        customer: 'Minh Thành',
        lostAt: session(4),
        reason: narrative(
          'Khách nói giá cao, chưa cho xem giá bên mới; ngày ghi nhận, chưa rõ ngày mất thực tế.',
        ),
      },
    ],
  });
  for (const [ifText, thenText, earlySignal, watcherName, status] of rules) {
    await save('rule', {
      ifText: proposalText(ifText),
      thenText: proposalText(thenText),
      earlySignal: proposalText(earlySignal),
      watcherName,
      status,
    });
  }
  const notebookIds: string[] = [];
  for (const note of notes) {
    let dueDay = today;
    if (note.due === 'wednesday') dueDay = shift(today, 2);
    if (note.due === 'weekEnd') dueDay = shift(timeline.currentWeek, 6);
    let dueTime = '17:00:00';
    if (note.due === 'todayMorning') dueTime = '10:00:00';
    if (note.due === 'todayNoon') dueTime = '12:00:00';
    let provenance = proposalMethod;
    if (note.method) provenance = estimate(note.method);
    if (note.head !== undefined) provenance = companyProvenance(note.head);
    if (note.source !== undefined) provenance = web(note.source);
    if (note.owner) provenance = owner(note.text, note.session).provenance;
    const noteText = quotedNarrative(note.text, provenance);
    noteText.numbers = noteText.numbers.map((number) => {
      const method = note.derived?.[String(number.value)];
      return method ? { ...number, provenance: estimate(method) } : number;
    });
    const saved = await save('notebook', {
      type: note.type,
      text: note.owner ? owner(note.text, note.session) : noteText,
      ...(note.owner || note.quote ? { quote: note.quote ?? note.text } : {}),
      // Promise dates are their absolute due dates; attribution retains the time spoken.
      date: note.due ? instant(dueDay, dueTime) : session(note.session),
      provenance,
      status: 'active',
      ...(note.type === 'decision'
        ? { decisionRef: { kind: 'options', id: comparison.id } as const }
        : {}),
    });
    notebookIds.push(saved.id);
  }

  await save('summary', {
    roundId: round.id,
    perGoal: [
      {
        goalId: goals[0].id,
        status: 'needs_decision',
        bullets: [
          companyText(
            'Doanh thu 9 tháng 108,6 tỷ; khách nội thất 26,1 tỷ, chiếm 24%; nợ 2,4 tỷ lùi thêm. Chủ cần quyết giá và lịch trả.',
            2,
          ),
          narrative(
            'Đích tác nghiệp: giữ khách nội thất mà không lỗ. Chưa đủ dữ liệu để kết luận thiếu tiền.',
          ),
        ],
      },
      {
        goalId: goals[1].id,
        status: 'off_track',
        bullets: [
          companyText('Máy 1 từ 63% còn 57%; máy 2 từ 60% còn 54%. Không thiếu máy.', 1),
          narrative('Đích tác nghiệp: bán thêm bằng máy sẵn có; thiếu khách.'),
        ],
      },
      {
        goalId: goals[2].id,
        status: 'off_track',
        bullets: [
          companyText('3/5 khách có tên, mới 2 buổi gặp; Bếp Việt chưa rõ nhà cung cấp.', 0),
          companyText(
            'Đích tác nghiệp bổ sung: biết mỗi 1 tỷ bán thêm còn thật bao nhiêu. Bảng 11 dòng chưa xong; lãi gộp/tấn từ 1,85 triệu còn 1,52 triệu.',
            2,
          ),
        ],
      },
    ],
    flags: [
      {
        headId: staff[2].id,
        kind: 'late',
        note: companyText(
          'Báo muộn khoản 2,4 tỷ; nợ quá hạn trên 500 triệu phải báo chủ trong ngày.',
          2,
        ),
      },
      {
        headId: staff[1].id,
        kind: 'missing',
        note: narrative(
          'Chưa gửi giờ tăng ca; chờ Ngân chốt loại thùng. Diệp kéo hai người họp để gỡ.',
        ),
      },
      {
        headId: staff[0].id,
        kind: 'late',
        note: companyText('Chưa gọi xong 3/5 khách mất; đã nhận trễ.', 0),
      },
    ],
    ownerDecisions: [
      owner(
        'Khách nội thất anh sẽ gọi ngay, nhưng chưa chốt ngưng giao. Xem đơn đã cam kết, tiền thu và lãi từng đơn trước.',
        4,
      ),
      owner(
        'Diệp kéo họp chiều thứ Hai, thứ Tư ra bảng đơn thử 500 thùng. Chốt vậy, khỏi hỏi thêm.',
        4,
      ),
    ],
  });
  demoValue(
    await db.transitionStrategyRecord(
      scope,
      'round',
      round.id,
      { kind: 'round_close' },
      new Date(session(4)),
    ),
  );
  await save('round', {
    weekOf: timeline.currentWeek,
    closesAt: instant(shift(timeline.currentWeek, 6), '23:59:59'),
    status: 'draft',
    questions: questions.map((group) => ({
      ...group,
      items: group.items.map((item) => ({ ...item, id: id() })),
    })),
  });
  await save('today', {
    date: today,
    items: [
      {
        id: id(),
        title: narrative('Khách nội thất: gọi sáng nay, anh tự thương lượng giá và lịch trả'),
        recommendation: {
          who: 'anh Phú + chị Diệp',
          deadline: today,
          cost: quantity(
            0,
            'đồng',
            estimate(
              'Phiên năm: không tốn tiền trực tiếp, một cuộc gọi; không định giá thời gian của chủ.',
            ),
            'VND',
          ),
          note: proposalText(
            'Diệp gửi đơn cam kết, nợ theo hạn và lãi từng đơn trước 10h; anh đọc rồi gọi sáng nay. Ghi ngày trả, số tiền, hứa miệng hay ghi giấy. Chưa tự đặt điều kiện giảm giá. Hỏi thêm loại hàng xuất Mỹ.',
          ),
        },
        actionLabel: 'Ghi kết quả gọi khách nội thất',
        ref: { kind: 'notebook', id: notebookIds[17] },
        status: 'open',
      },
      {
        id: id(),
        title: companyText('Tiền tuần này: trả nhà giấy 2,1 tỷ, chưa biết thiếu hay đủ', 3),
        recommendation: {
          who: 'chị Diệp + anh Lực',
          deadline: today,
          cost: quantity(
            0,
            'đồng',
            estimate(
              'Phiên năm: lấy bảng tiền và hỏi nhà giấy, không có chi phí tiền mặt được nêu.',
            ),
            'VND',
          ),
          note: proposalText(
            'Trước 12h: bảng tiền 2 tuần, thiếu bao nhiêu; từng khoản đến hạn ngày nào; hạn mức còn lại có rút ngay không. Anh Lực hỏi giãn nợ. Không tính 2,4 tỷ chưa xác nhận là chắc thu; không suy trễ tiền là đứt giấy.',
          ),
        },
        actionLabel: 'Mở bảng tiền của chị Diệp',
        ref: { kind: 'notebook', id: notebookIds[20] },
        status: 'open',
      },
      {
        id: id(),
        title: narrative('An Hòa: hỏi đúng món trước rồi mới tính'),
        recommendation: {
          who: 'chị Ngân + chị Diệp',
          deadline: today,
          cost: quantity(
            1,
            'ngày công',
            estimate(
              'Phiên năm: nửa ngày công của hai người = một ngày công tổng; chưa có đơn giá nhân sự.',
            ),
          ),
          note: proposalText(
            'Sáng nay hỏi thùng carton, hộp quà hay cả hai; lấy kích thước và số lượng. Nếu thùng, trình chủ trước 17h; nếu hộp, lấy giá gia công và ngày hết hạn cụ thể theo nhà in/nhà giấy. Không đoán giá, không giữ tới ngày tự chọn.',
          ),
        },
        actionLabel: 'Duyệt giá An Hòa',
        ref: { kind: 'options', id: comparison.id },
        status: 'open',
      },
    ],
    keyNumbers: [
      {
        label: 'Nhà giấy đến hạn tuần này',
        quantity: quantity(2.1, 'tỷ đồng', companyProvenance(3), 'VND'),
      },
      {
        label: 'Nội thất nợ, chưa xác nhận ngày trả',
        quantity: quantity(2.4, 'tỷ đồng', companyProvenance(2), 'VND'),
      },
      {
        label: 'Lãi gộp mỗi tấn kỳ gần nhất',
        quantity: quantity(1.52, 'triệu đồng/tấn', companyProvenance(2), 'VND'),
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
