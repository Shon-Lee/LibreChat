import type { FactEntry, FactKey } from '../intake';
import type { SectorId } from '../sector';
import type { CompanyT } from '../schema';
import {
  DEMO_WEBSITE_PROFILES,
  INDUSTRY_ESTIMATE_SOURCE,
  applySummaryTextCorrectionToProfile,
  buildCompanyFromIntakeFacts,
  getIntakeQuestionSpec,
  getMissingFactKeys,
  inferIntakeFromFreeText,
  makeEmptyFacts,
} from '../intake';
import { SECTORS, SECTOR_IDS, detectSector, sectorForProfile } from '../sector';
import { BRIDGE_COMPONENTS, bridgeLabel } from '../bridge';
import { NOT_COUNTED, genericStarter } from '../generic';
import { buildAllPresets, buildPreset } from '../preset';
import { evaluateCompany } from '../graph';
import { getAdapter } from '../adapters';
import { explain } from '../explain';

const PRESETS = buildAllPresets();

/** Lời kể đại diện cho từng nhóm ngành, đi qua cùng lối vào chat như người dùng thật. */
const STORIES: Record<SectorId, string> = {
  manufacturing: 'Xưởng sản xuất đồ nhựa của tôi ở Long An, 30 người',
  garment: 'Xưởng may gia công áo thun cho khách trong nước',
  mechanical: 'Xưởng cơ khí gia công kết cấu thép cho nhà máy',
  food_processing: 'Nhà máy chế biến hạt điều xuất khẩu',
  agri_trade: 'gaithanh.com, công ty tôi bán tiêu, 12 người, doanh thu khoảng 20 tỷ',
  trade: 'Công ty thương mại buôn bán thiết bị điện',
  distribution: 'Nhà phân phối hàng tiêu dùng ở Cần Thơ',
  retail: 'Cửa hàng bán lẻ đồ gia dụng ở Đà Nẵng',
  restaurant: 'Quán ăn gia đình món Việt ở Hà Nội',
  education: 'Trung tâm học thêm Toán và tiếng Anh cho học sinh',
  clinic: 'Phòng khám nha khoa ở quận 7',
  spa: 'Spa chăm sóc da và làm móng',
  service: 'Công ty dịch vụ vệ sinh công nghiệp',
  construction: 'Công ty xây dựng nhà ở trọn gói',
  transport: 'Công ty vận tải xe tải tuyến Bắc Nam',
  agency: 'Công ty tư vấn quản trị cho doanh nghiệp nhỏ',
  saas: 'Công ty phần mềm bán theo thuê bao cho cửa hàng',
};

/** Câu mở đầu thật của 10 vai ở vòng 1 (live-loop r1), kèm nhóm ngành đúng. */
const ROUND_ONE: ReadonlyArray<[string, string, SectorId]> = [
  [
    'p01 hạt macca',
    'Macca Đắk Lắk, bên tôi chế biến và bán macca, hạt điều, granola, bánh hạt với combo. Có cửa hàng và khách sỉ ở Đắk Lắk.',
    'food_processing',
  ],
  [
    'p02 quán ăn',
    'Bếp Nhà Hạnh ở Hà Nội, bán cơm văn phòng, món gia đình và nhận mâm đặt trước. Khách chủ yếu quanh khu quán.',
    'restaurant',
  ],
  [
    'p03 xây dựng nhà ở',
    'SBS HOUSE ở Đà Nẵng, thiết kế và xây nhà trọn gói, làm nội thất cho gia đình và nhà đầu tư. Có khoảng 130 nhân sự, làm công trình ở nhiều tỉnh.',
    'construction',
  ],
  [
    'p04 vận tải',
    'Vận tải Minh Hạnh, chở hàng bằng xe tải ở TP HCM, Đồng Nai với Bình Dương. Có xe nhà và lúc nhiều hàng thì thuê thêm xe.',
    'transport',
  ],
  [
    'p05 phòng khám',
    'SANA Healthcare là phòng khám đa khoa ở Cần Thơ, có tiêm chủng, xét nghiệm và dịch vụ y tế tại nhà.',
    'clinic',
  ],
  [
    'p06 may gia công',
    'Cơ sở May Minh Hạnh ở Bình Dương, may áo thun, đồ mặc nhà và đồng phục theo đơn. Có khoảng 8 chuyền, đơn theo mùa.',
    'garment',
  ],
  [
    'p07 cơ khí',
    'Cơ khí Minh Hùng ở Hải Phòng, gia công chi tiết máy, đồ gá và kết cấu thép cho nhà máy. Xưởng khoảng 30 người.',
    'mechanical',
  ],
  [
    'p08 phân phối hàng tiêu dùng',
    'Công ty tôi phân phối hàng tiêu dùng cho các cửa hàng ở TP HCM và huyện lân cận, có đội xe giao hàng riêng.',
    'distribution',
  ],
  [
    'p09 trung tâm học',
    'Trung tâm Bồi dưỡng Minh Tâm ở Hà Nội, dạy thêm và luyện thi cho học sinh tiểu học đến lớp 12 tại hai cơ sở.',
    'education',
  ],
  [
    'p10 bán lẻ gia dụng',
    'Chị bán đồ gia dụng, nồi chảo và đồ bếp ở Đà Nẵng. Có bán tại cửa hàng, nhận đơn qua Facebook với Zalo.',
    'retail',
  ],
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Từ riêng của ba bản mẫu: người, nơi chốn, vật liệu, mảng và tên mặt hàng. */
const PRESET_WORDS = [
  'Phú An',
  'Hoa Mai',
  'Sao Việt',
  'Anh Minh',
  'Anh Hùng',
  'Anh Tuấn',
  'Chị Hà',
  'Chị Lan',
  'Tân Phú',
  'Cát Lái',
  'Long Hậu',
  'Sóng Thần',
  'Bình Dương',
  'Tân Uyên',
  'giấy',
  'giấy cuộn',
  'carton',
  'thùng',
  'khuôn',
  'phủ chống ẩm',
  'vách ngăn',
  'kho lạnh',
  'thủy sản',
  'dược',
  'gỗ',
  'sàn A',
  'sàn B',
  'Mảng mới',
  'cơ sở mới',
  'mặt hàng mới',
];

/** Câu nguyên văn của bản mẫu: tên mặt hàng, phân khúc, mở rộng, rủi ro và lịch. */
function presetPhrases(): string[] {
  const out = new Set<string>();
  for (const p of Object.values(PRESETS)) {
    p.items.forEach((it) => out.add(it.name));
    p.market.icp.forEach((x) => out.add(x.name));
    p.market.antiPersona.forEach((x) => out.add(x.name));
    p.market.offer.forEach((x) => out.add(x.name));
    p.capacity.expandOptions.forEach((x) => out.add(x.name));
    p.riskOpps.forEach((x) => out.add(x.title));
    p.calendar.forEach((x) => out.add(x.label));
  }
  return [...out];
}

const BANNED = new RegExp(
  `(?<![\\p{L}\\d])(?:${[...PRESET_WORDS, ...presetPhrases()].map(escape).join('|')})(?![\\p{L}])`,
  'iu',
);
const FACTORY_WORDS = /(?<![\p{L}])(?:xưởng|giờ máy)(?![\p{L}])/iu;

/** Mọi chữ máy tính tự viết cho công ty: giả định, rủi ro, phân khúc, nhân sự, tài sản, việc, lời giải thích. */
function writtenText(company: CompanyT): string {
  const r = evaluateCompany(company, { scenarioId: 'base' });
  const bridge = BRIDGE_COMPONENTS[getAdapter(company.archetype).bridgeKind]
    .filter((c) => r.has(`bridge.${c}`))
    .map((c) => bridgeLabel(c, company.archetype, company.sector));
  return [
    ...company.assumptions.flatMap((a) => [a.label, a.note ?? '']),
    ...company.riskOpps.flatMap((x) => [x.title, x.owner ?? '']),
    ...company.items.map((it) => it.name),
    ...company.market.icp.map((x) => x.name),
    ...company.market.antiPersona.flatMap((x) => [x.name, x.reason]),
    ...company.market.offer.map((x) => x.name),
    ...company.staff.map((x) => x.name),
    company.capacity.resourceName,
    company.capacity.unitLabel,
    ...company.capacity.expandOptions.map((x) => x.name),
    ...company.calendar.flatMap((x) => [x.label, x.owner, x.dept]),
    ...company.budget.flatMap((x) => [x.label, x.dept]),
    ...company.thresholds.map((x) => x.label),
    ...bridge,
    ...explain(r),
  ].join('\n');
}

/** Đi đúng lối chat: kể một câu rồi bấm "Không rõ, ước theo ngành giúp" ở mọi câu còn thiếu. */
function buildFromStory(story: string, prev: CompanyT | null = buildPreset('phu-an')) {
  const { profile, facts } = inferIntakeFromFreeText(story);
  const filled: Record<FactKey, FactEntry> = { ...facts };
  for (const key of getMissingFactKeys(filled)) {
    const chip = getIntakeQuestionSpec(key, profile, filled).chips.find((c) => c.isEstimate);
    if (chip) {
      filled[key] = { ...filled[key], value: chip.value, source: INDUSTRY_ESTIMATE_SOURCE };
    }
  }
  // Nhà máy bản mẫu vẫn được đưa vào làm khuôn và làm công ty đang mở: công ty thật không được mang theo.
  const company = buildCompanyFromIntakeFacts(
    profile,
    filled,
    null,
    () => buildPreset('phu-an'),
    prev,
  );
  return { profile, facts: filled, company };
}

function assumption(company: CompanyT, key: string) {
  const found = company.assumptions.find((a) => a.id === key);
  if (!found) {
    throw new Error(`missing assumption ${key}`);
  }
  return found;
}

describe('dò nhóm ngành từ lời kể', () => {
  it.each(ROUND_ONE)('%s', (_name, story, expected) => {
    expect(detectSector(story)?.id).toBe(expected);
    expect(inferIntakeFromFreeText(story).profile.archetype).toBe(SECTORS[expected].archetype);
  });

  it.each([...SECTOR_IDS])('tên ngành của %s dò lại ra đúng nhóm đó', (id) => {
    expect(detectSector(SECTORS[id].industry)?.id).toBe(id);
  });

  it.each([...SECTOR_IDS])('lời kể mẫu của %s ra đúng nhóm', (id) => {
    expect(detectSector(STORIES[id])?.id).toBe(id);
  });

  it('từ khóa đứng trước là việc chính, từ khóa phụ đứng sau không kéo sang ngành khác', () => {
    expect(detectSector('Phân phối mì gói, bánh kẹo cho tạp hóa và quán ăn')?.id).toBe(
      'distribution',
    );
    expect(detectSector('Vận tải hàng cho nhà phân phối ở Bình Dương')?.id).toBe('transport');
    expect(detectSector('Chuỗi cửa hàng cà phê ở Đà Lạt')?.id).toBe('restaurant');
    expect(detectSector('Sản xuất phần mềm quản lý bán hàng')?.id).toBe('saas');
  });

  it('không có từ khóa nào thì không đoán', () => {
    expect(detectSector('Công ty của tôi ở Hà Nội, 12 người')).toBeNull();
  });
});

describe('công ty thật dựng qua chat không mang đồ của bản mẫu', () => {
  it.each([...SECTOR_IDS])(
    '%s: không có từ riêng, mặt hàng mới, vay hay tài sản lớn tự đặt',
    (id) => {
      const { profile, company } = buildFromStory(STORIES[id]);
      expect(profile.isSimulatedWebsite).toBe(false);
      expect(company.isDemo).toBe(false);
      expect(company.archetype).toBe(SECTORS[id].archetype);
      expect(company.sector).toBe(id);

      const text = writtenText(company);
      expect(text.match(BANNED)?.[0] ?? null).toBeNull();
      if (company.archetype !== 'manufacturing_b2b') {
        expect(text.match(FACTORY_WORDS)?.[0] ?? null).toBeNull();
      }

      expect(company.items.filter((it) => it.isNew)).toEqual([]);
      expect(company.budget.filter((b) => b.isCapex)).toEqual([]);
      expect(assumption(company, 'expand.more').value).toBe(0);
      for (const key of ['debt_balance', 'depreciation_annual']) {
        expect(assumption(company, key)).toMatchObject({ value: 0, note: NOT_COUNTED });
      }
      expect(company.staff.every((d) => !/^(?:Anh|Chị)\s/u.test(d.name))).toBe(true);
      expect(company.riskOpps.every((x) => !/^(?:Anh|Chị)\s/u.test(x.owner ?? ''))).toBe(true);
    },
  );

  it.each([...SECTOR_IDS])('%s: cỡ mặc định của ngành qua được mọi ngưỡng', (id) => {
    const company = genericStarter(SECTORS[id].archetype, {
      sector: id,
      name: 'Công ty Gai Thành',
    });
    const r = evaluateCompany(company, { scenarioId: 'base' });
    expect(company.thresholds).toHaveLength(5);
    expect(
      company.thresholds.filter((t) => r.get(`thr.${t.id}.ok`) !== 1).map((t) => t.label),
    ).toEqual([]);
    expect(r.get('pl.revenue')).toBeGreaterThan(0);
  });

  it('tăng trưởng chỉ lấy từ lời kể; không kể thì là số ước theo ngành và ghi rõ là ước', () => {
    const told = buildFromStory('Quán ăn gia đình ở Huế, năm nay doanh thu tăng 12%').company;
    expect(assumption(told, 'existing_growth_delta').value).toBeCloseTo(0.12, 6);
    expect(assumption(told, 'existing_growth_delta').label).not.toMatch(/ước/);

    const guessed = buildFromStory(STORIES.restaurant).company;
    expect(assumption(guessed, 'existing_growth_delta').value).toBeCloseTo(
      SECTORS.restaurant.growth,
      6,
    );
    expect(assumption(guessed, 'existing_growth_delta').label).toMatch(/ước theo ngành/);
  });

  it('ca tiêu: thương mại nông sản tính bằng tấn, ngành ghi gọn, tên không phải cả câu kể', () => {
    const { profile, company } = buildFromStory(STORIES.agri_trade);
    expect(profile).toMatchObject({
      archetype: 'trade_retail',
      unitName: 'tấn',
      industry: 'Thương mại nông sản',
    });
    expect(company.name).not.toMatch(/bán tiêu/);
    expect(company.items.every((it) => !/giấy|thùng|carton/iu.test(it.name))).toBe(true);
    expect(explain(evaluateCompany(company, { scenarioId: 'base' })).join(' ')).not.toMatch(
      /giờ máy|xưởng/u,
    );
  });
});

describe('câu hỏi và đơn vị theo ngành', () => {
  it.each([
    ['education', 'học viên'],
    ['clinic', 'lượt khách'],
    ['transport', 'chuyến'],
    ['construction', 'hợp đồng'],
  ] as const)('%s hỏi sản lượng bằng %s, không bằng thùng', (id, unit) => {
    const { profile } = inferIntakeFromFreeText(STORIES[id]);
    expect(profile.unitName).toBe(unit);
    const spec = getIntakeQuestionSpec(
      'volume',
      profile,
      makeEmptyFacts(profile.wcLabel, profile.unitName),
    );
    expect(spec.title).toContain(unit);
    expect(spec.title).not.toMatch(/thùng/);
  });

  it.each(SECTOR_IDS)('%s: số trên chip sản lượng và đơn vị nói cùng một cỡ', (id) => {
    const { profile, facts } = inferIntakeFromFreeText(`${STORIES[id]}, doanh thu khoảng 32 tỷ`);
    const sector = sectorForProfile(profile);
    expect(sector.unitName).toBe(profile.unitName);
    const spec = getIntakeQuestionSpec('volume', profile, facts);
    const guess = spec.chips.find((c) => c.isEstimate);
    expect(typeof guess?.value).toBe('number');
    const scale: Record<string, number> = { nghìn: 1e3, ngàn: 1e3, triệu: 1e6, tỷ: 1e9 };
    const prefix = /^(nghìn|ngàn|triệu|tỷ)\s/i.exec(profile.unitName)?.[1].toLowerCase();
    const mult = prefix ? scale[prefix] : 1;
    // The guessed volume, counted in the unit the chip names, sells for about the revenue told.
    const revenueBillions = ((guess?.value as number) * mult * sector.unitPrice) / 1e9;
    expect(revenueBillions).toBeGreaterThan(16);
    expect(revenueBillions).toBeLessThan(64);
    for (const chip of spec.chips) {
      expect(chip.label).not.toMatch(/\d\.\d{3}\s+(nghìn|ngàn|triệu|tỷ)\s/);
    }
  });

  it('lời sửa ở bước tóm tắt dò lại ngành, đổi loại hình và đơn vị (ca p09)', () => {
    const cut = inferIntakeFromFreeText(
      'ết ngay cơ sở nào còn thiếu học phí và tổng thiếu bao nhiêu.',
    );
    const fixed = applySummaryTextCorrectionToProfile(
      cut.profile,
      cut.facts,
      'Trung tâm Bồi dưỡng Minh Tâm ở Hà Nội, dạy thêm và luyện thi cho học sinh',
    );
    const { profile } = fixed;
    expect(profile.archetype).toBe('service_education');
    expect(profile.unitName).toBe('học viên');
    expect(getIntakeQuestionSpec('volume', profile, fixed.facts).title).not.toMatch(/thùng/);
  });
});

describe('bản mẫu giữ nguyên chữ của mình', () => {
  it('Phú An vẫn là nhà máy giấy với giờ máy và người phụ trách riêng', () => {
    const phuAn = buildPreset('phu-an');
    expect(phuAn.isDemo).toBe(true);
    expect(phuAn.sector).toBeUndefined();
    const text = writtenText(phuAn);
    expect(text).toMatch(/Anh Minh/);
    expect(text).toMatch(/giấy/iu);
    expect(phuAn.items.some((it) => it.isNew)).toBe(true);
  });

  it('web mẫu baobiphuan.vn dựng ra đúng Phú An, không qua bước làm sạch', () => {
    const demo = DEMO_WEBSITE_PROFILES['baobiphuan.vn'];
    const facts = makeEmptyFacts(demo.profile.wcLabel, demo.profile.unitName);
    for (const [key, entry] of Object.entries(demo.initialFacts)) {
      facts[key as FactKey] = { ...facts[key as FactKey], ...entry };
    }
    const company = buildCompanyFromIntakeFacts(
      demo.profile,
      facts,
      null,
      () => buildPreset('phu-an'),
      null,
    );
    expect(company.sector).toBeUndefined();
    expect(company.riskOpps.map((x) => x.owner)).toContain('Anh Minh');
    expect(company.items.map((it) => it.name)).toEqual(
      buildPreset('phu-an').items.map((it) => it.name),
    );
  });
});
