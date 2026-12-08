import {
  computePlanMetrics,
  foldVietnamese,
  ceoStrategyDossierSchema,
  resolveCeoCompanyFinancials,
} from 'librechat-data-provider';
import type {
  CeoFile,
  CeoCompany,
  CeoIndustry,
  CeoPlanContent,
  CeoStrategyDossier,
  CeoDossierTone,
} from 'librechat-data-provider';
import type { DossierModel, SectorCopy } from './dossierSector';
import { formatMoney as vnd, formatNumber as num, formatValue } from './numbers';
import { sectorCopy, SECTOR_PARAMS } from './dossierSector';

const SECTOR_LABEL: Record<CeoIndustry, string> = {
  manufacturing: 'Xưởng sản xuất',
  retail_fnb: 'Chuỗi cửa hàng và phân phối',
  services: 'Dịch vụ doanh nghiệp',
};

const SECRET_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

/** URL-safe share secret; the alphabet has 64 characters so masking a random byte stays uniform. */
export function newDossierShareSecret(length = 16): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let secret = '';
  for (const byte of bytes) {
    secret += SECRET_ALPHABET[byte & 63];
  }
  return secret;
}

const clip = (value: string, max: number): string => {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
};
const mil = (value: number) => Math.round(value / 1e6) * 1e6;
const pct = (value: number) => `${num(value)}%`;
const signed = (value: number) => (value < 0 ? `-${vnd(-value)}` : `+${vnd(value)}`);

type OwnerKind = 'finance' | 'sales' | 'ops' | 'boss';

const KEYWORDS: Record<Exclude<OwnerKind, 'boss'>, RegExp> = {
  finance: /ke toan|tai chinh|cong no|thu ngan|finance|account/,
  sales: /ban hang|kinh doanh|sale|thi truong|khach/,
  ops: /san xuat|van hanh|kho|ops|xuong|giao|dieu hanh|logistic|quan ly|cua hang/,
};

function ownerName(kind: OwnerKind, plan: CeoPlanContent): string {
  const boss = 'Chủ doanh nghiệp';
  if (kind === 'boss') {
    return boss;
  }
  const byKey = new Map(plan.roles.map((role) => [role.key, role.name]));
  const fn = plan.functions.find((item) => item.key === kind);
  const fromTarget = fn?.targets.map((target) => byKey.get(target.ownerRole)).find(Boolean);
  if (fromTarget) {
    return clip(fromTarget, 100);
  }
  const match = plan.roles.find((role) =>
    KEYWORDS[kind].test(foldVietnamese(`${role.name} ${role.key}`)),
  );
  return clip(match?.name ?? plan.roles[0]?.name ?? boss, 100);
}

function buildModel(
  company: CeoCompany,
  plan: CeoPlanContent,
  files: CeoFile[],
  totalBudget: number,
): DossierModel {
  const fin = resolveCeoCompanyFinancials(company, totalBudget);
  const params = SECTOR_PARAMS[company.industry];
  const R = Math.max(1, fin.annualRevenueVnd);
  const F = fin.monthlyFixedCostVnd;
  const C = fin.cashOnHandVnd;
  const g = params.grossMargin;

  const leak = R * params.leakPct;
  const P1 = leak * 0.85;
  const P2 = R * params.upliftPct;
  const release = (R / 365) * params.daysSaved;

  const f1 = (m: number) => (m >= 2 ? P1 / 12 : 0);
  const f2 = (m: number) => (m >= 3 ? (P2 / 12) * Math.min(1, (m - 2) / 6) : 0);
  const f3 = (m: number) => (m >= 4 ? (0.8 * release) / 9 : 0);
  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const rawPlus = [f1, f2, f3].map((f) => months.reduce((sum, m) => sum + f(m), 0));
  const rawSum = rawPlus[0] + rawPlus[1] + rawPlus[2];

  const ceiling = Math.max(C - 2 * F, 0.25 * C);
  const reserve = 2 * F;
  const budgetCap = totalBudget > 0 ? totalBudget * 0.5 : Number.POSITIVE_INFINITY;
  const seed = mil(Math.max(1e6, Math.min(0.45 * rawSum, 0.6 * ceiling, budgetCap)));
  const t1 = mil(seed * 0.35);
  const t2 = mil(seed * 0.4);
  const t3 = seed - t1 - t2;

  const plus1 = Math.max(1e6, mil(rawPlus[0]));
  const plus2 = Math.max(1e6, mil(rawPlus[1]));
  const plus3 = Math.max(1e6, mil(rawPlus[2]));
  const base = Math.round(C);
  const netIncrement = plus1 + plus2 + plus3 - seed;
  const endCash = base + plus1 + plus2 + plus3 - seed;

  let cum = 0;
  let trough = 0;
  let troughMonth = 1;
  let breakevenMonth = 13;
  for (const m of months) {
    let cost = t3 / 6;
    if (m <= 2) cost = t1 / 2;
    else if (m <= 6) cost = t2 / 4;
    cum += f1(m) + f2(m) + f3(m) - cost;
    if (cum < trough) {
      trough = cum;
      troughMonth = m;
    }
    if (breakevenMonth === 13 && m >= 2 && cum >= 0) {
      breakevenMonth = m;
    }
  }

  const stressBurn = Math.max(0, F - (R / 12) * 0.7 * g);
  const workingCapitalHit = (R / 365) * 15 * 0.7;
  const marginBefore = (g - params.leakPct) * 100;
  const marginAfter = (g - params.leakPct + params.leakPct * 0.85 + params.upliftPct) * 100;
  const sectorLabel = clip(company.customIndustry?.trim() || SECTOR_LABEL[company.industry], 60);

  return {
    name: clip(company.name, 80),
    industry: company.industry,
    sectorLabel,
    region: clip(company.region || '', 60),
    year: plan.year,
    revenue: R,
    fixedMonthly: F,
    cash: C,
    headcount: fin.headcount,
    grossMargin: g,
    collectDays: params.collectDays,
    targetDays: params.collectDays - params.daysSaved,
    growth: params.growth,
    leakPct: params.leakPct,
    upliftPct: params.upliftPct,
    leak,
    uplift: P2,
    release,
    plus1,
    plus2,
    plus3,
    seed,
    tranches: [t1, t2, t3],
    ceiling,
    reserve,
    netIncrement,
    endCash,
    trough,
    troughMonth,
    breakevenMonth,
    marginBefore,
    marginAfter,
    targetRevenue: R * (1 + params.growth),
    stressBurn,
    workingCapitalHit,
    owner: {
      finance: ownerName('finance', plan),
      sales: ownerName('sales', plan),
      ops: ownerName('ops', plan),
      boss: ownerName('boss', plan),
    },
  };
}

function runwayLabel(m: DossierModel, upfront: number): string {
  const cashAfter = m.cash - upfront - m.workingCapitalHit;
  if (cashAfter > 0) {
    if (m.stressBurn <= 0) {
      return 'Còn trên 24 tháng tiền mặt';
    }
    const months = cashAfter / m.stressBurn;
    return months > 24
      ? 'Còn trên 24 tháng tiền mặt'
      : `Còn ${num(Math.max(0.1, months))} tháng tiền mặt`;
  }
  const days = Math.max(
    7,
    Math.round((Math.max(0, m.cash - m.workingCapitalHit) / (m.stressBurn + upfront)) * 30),
  );
  return `Thủng đáy sau ${days} ngày`;
}

function flowFor(plan: CeoPlanContent, hint: RegExp, index: number) {
  const flows = plan.flows ?? [];
  const hit = flows.find((flow) => hint.test(foldVietnamese(`${flow.slug} ${flow.title}`)));
  return hit ?? flows[index % Math.max(1, flows.length)];
}

function redLinesSummary(plan: CeoPlanContent, m: DossierModel): string[] {
  const own = (plan.redLines ?? [])
    .slice(0, 3)
    .map((line) =>
      clip(
        `${line.label}: hiện ${num(line.current)} ${line.unit}, giới hạn đỏ ${num(line.redLimit)} ${line.unit}`,
        300,
      ),
    );
  const derived = [
    `Tiền mặt không xuống dưới ${vnd(m.reserve)}, tương đương 2 tháng chi phí cố định`,
    `Tổng vốn mồi không vượt ${vnd(m.seed)}, bằng ${num((m.seed / m.ceiling) * 100, 0)}% trần chịu lỗ ${vnd(m.ceiling)}`,
    'Mỗi mũi nhọn phải hoàn vốn trong 12 tháng, không thì dừng ở cổng chặng kế tiếp',
  ];
  return [...own, ...derived].slice(0, 3);
}

function buildCh1(
  m: DossierModel,
  s: SectorCopy,
  plan: CeoPlanContent,
  files: CeoFile[],
): CeoStrategyDossier['ch1Exec'] {
  const runway = m.fixedMonthly > 0 ? m.cash / m.fixedMonthly : 0;
  const where = m.region ? ` tại ${m.region}` : '';
  const impacts = [m.plus1, m.plus2, m.plus3];
  const windows = ['Tháng 1-2', 'Tháng 2-8', 'Tháng 4-12'];
  const names = files.slice(0, 2).map((file) => clip(file.name, 60));
  return {
    actionTitle: clip(
      `Thêm ${vnd(m.netIncrement)} tiền mặt ròng trong 12 tháng bằng 3 mũi nhọn dùng vốn mồi ${vnd(m.seed)}, trong khi tiền mặt không bao giờ xuống dưới ${vnd(m.reserve)}`,
      600,
    ),
    situation: {
      heading: 'Bức tranh hiện tại',
      body: clip(
        `${m.name} (${m.sectorLabel}${where}) có doanh thu khoảng ${vnd(m.revenue)} mỗi năm với ${m.headcount} người. Chi phí cố định ${vnd(m.fixedMonthly)} mỗi tháng và tiền mặt ${vnd(m.cash)} chỉ đủ ${num(runway)} tháng chi phí cố định. Mỗi năm khoảng ${vnd(m.leak)} lãi gộp bị rò, thu tiền bình quân ${m.collectDays} ngày nên ${vnd((m.revenue / 365) * m.collectDays)} đang nằm ngoài tài khoản. Đây là ${s.situationNoun}: doanh nghiệp không thiếu doanh thu, thiếu giữ lại được phần lãi trong doanh thu đó.`,
        1200,
      ),
    },
    decisionFrame: {
      question:
        'Nên bỏ tối đa bao nhiêu vốn mồi, vào mũi nhọn nào trước, và dừng ở đâu nếu số liệu không đạt?',
      redLinesSummary: redLinesSummary(plan, m),
    },
    pillars: s.pillars.map((pillar, index) => ({
      id: `MN0${index + 1}`,
      window: windows[index],
      tag: `Mũi nhọn 0${index + 1}`,
      title: clip(pillar.title, 200),
      summary: clip(pillar.summary, 600),
      financialImpact: `+${vnd(impacts[index])} trong 12 tháng`,
    })),
    headlineKpis: [
      {
        label: 'Dòng tiền mặt ròng tăng thêm 12T',
        value: `+${vnd(m.netIncrement)}`,
        sub: `Đã trừ vốn mồi ${vnd(m.seed)}`,
        tone: 'good' as CeoDossierTone,
      },
      {
        label: 'Biên lãi gộp thực thu (Trước → Sau)',
        value: `${pct(m.marginBefore)} → ${pct(m.marginAfter)}`,
        sub: 'Sau khi khoá rò rỉ và tăng biên nhóm khách lõi',
        tone: 'good' as CeoDossierTone,
      },
      {
        label: 'Tổng vốn mồi / Trần chịu lỗ',
        value: `${vnd(m.seed)} / ${vnd(m.ceiling)}`,
        sub: `Dùng ${num((m.seed / m.ceiling) * 100, 0)}% mức lỗ tối đa có thể chịu`,
        tone: (m.seed / m.ceiling <= 0.6 ? 'good' : 'warn') as CeoDossierTone,
      },
      {
        label: 'Tháng hoà vốn & dương tiền',
        value: m.breakevenMonth <= 12 ? `Tháng ${m.breakevenMonth}` : 'Sau tháng 12',
        sub: `Đáy tiền mặt ở tháng ${m.troughMonth}, thấp hơn mức hiện tại ${vnd(-m.trough)}`,
        tone: (m.breakevenMonth <= 8 ? 'good' : 'warn') as CeoDossierTone,
      },
    ],
    takeaway: clip(
      `Ba mũi nhọn dùng đội hiện có và vốn mồi chia 3 chặng, mỗi chặng chỉ mở khi chặng trước đạt mục tiêu. Nếu cả ba chạy đúng, tiền mặt cuối năm là ${vnd(m.endCash)}; nếu dừng ở cổng chặng 1, mức lỗ tối đa chỉ ${vnd(m.tranches[0])}.`,
      600,
    ),
    citation: clip(
      names.length > 0
        ? `Phụ lục C: ${names.join(', ')} và số liệu chủ doanh nghiệp xác nhận`
        : 'Phụ lục C: số liệu chủ doanh nghiệp xác nhận và mức chuẩn ngành, kèm kế hoạch kiểm chứng',
      300,
    ),
  };
}

function buildCh2(
  m: DossierModel,
  s: SectorCopy,
  files: CeoFile[],
): CeoStrategyDossier['ch2Diagnosis'] {
  const weakShare = s.segments
    .filter((seg) => seg.tone !== 'good')
    .reduce((a, b) => a + b.share, 0);
  const serviceable = m.targetRevenue / 0.08;
  const total = serviceable * 4;
  const marker = (n: number) => `L${n}`;
  const self = {
    name: `${m.name} (chúng ta)`,
    priceAndCost: clip(
      `Biên gộp thực thu ${pct(m.marginBefore)}, chi phí cố định ${vnd(m.fixedMonthly)} mỗi tháng`,
      300,
    ),
    deliveryAndQuality: clip(
      `Thu tiền bình quân ${m.collectDays} ngày; ${vnd((m.revenue / 365) * m.collectDays)} nằm ngoài tài khoản`,
      300,
    ),
    creditPolicy: `Cho nợ bình quân ${m.collectDays} ngày, chưa có hạn mức theo từng khách`,
    vulnerability: clip(s.leakRoots[0].title, 300),
    counterMove: clip(s.pillars[0].title, 300),
    isSelf: true,
  };
  return {
    actionTitle: clip(
      `${m.name} đang rò ${vnd(m.leak)} lãi gộp mỗi năm ở 3 chỗ, và ${weakShare}% doanh thu đến từ nhóm khách sinh lời thấp hoặc đang âm`,
      600,
    ),
    marketTiers: [
      {
        tier: 'Thị trường tổng thể trong vùng',
        scope: s.marketScope[0],
        valueLabel: `Khoảng ${vnd(total)}`,
        methodology: clip(
          `Ước tính: gấp 4 lần thị trường phục vụ được, vì doanh nghiệp chỉ tiếp cận một phần vùng. Cần kiểm lại bằng số liệu ngành trong Phụ lục C.`,
          400,
        ),
      },
      {
        tier: 'Thị trường phục vụ được',
        scope: s.marketScope[1],
        valueLabel: `Khoảng ${vnd(serviceable)}`,
        methodology: clip(
          `Ước tính: doanh thu mục tiêu ${vnd(m.targetRevenue)} bằng 8% phần này, mức thị phần hợp lý cho doanh nghiệp quy mô ${m.headcount} người.`,
          400,
        ),
      },
      {
        tier: 'Phần giành được trong 12 tháng',
        scope: s.marketScope[2],
        valueLabel: vnd(m.targetRevenue),
        methodology: clip(
          `Doanh thu hiện tại ${vnd(m.revenue)} tăng thận trọng ${num(m.growth * 100, 0)}%, không dựa vào khách mới ngoài nhóm đã mua.`,
          400,
        ),
      },
    ],
    customerSegments: s.segments.map((seg) => {
      const rev = (m.revenue * seg.share) / 100;
      const cash = (rev * seg.net) / 100;
      return {
        segment: seg.segment,
        revenueSharePct: seg.share,
        revenueLabel: vnd(rev),
        netMarginPct: seg.net,
        payDays: seg.payDays,
        annualCashContribution: `${signed(cash)} mỗi năm`,
        posture: clip(seg.posture, 240),
        tone: seg.tone,
      };
    }),
    competitors: [
      self,
      ...s.competitors.map((c) => ({
        name: c.name,
        priceAndCost: c.price,
        deliveryAndQuality: c.delivery,
        creditPolicy: c.credit,
        vulnerability: c.weak,
        counterMove: c.counter,
      })),
    ],
    leakageRoots: s.leakRoots.map((root, index) => ({
      id: marker(index + 1),
      title: root.title,
      annualLossLabel: `${vnd((m.leak * root.share) / 100)} mỗi năm`,
      rootCause: clip(root.rootCause, 600),
      fixPointer: clip(root.fix, 240),
    })),
    realityMatrix: {
      strengths: s.swot.strengths,
      weaknesses: s.swot.weaknesses,
      opportunities: s.swot.opportunities,
      threats: s.swot.threats,
      combinedMoves: s.swot.moves.map((move) => ({
        kind: move.kind,
        title: move.title,
        action: clip(move.action, 500),
        impact: clip(move.impact, 180),
      })),
    },
    takeaway: clip(
      `Gốc của rò rỉ là cách vận hành và điều khoản, không phải thiếu khách: ${vnd(m.leak)} mỗi năm nằm ở 3 chỗ trên. ${files.length > 0 ? `Số liệu lấy từ ${files.length} tệp đã nạp và chủ doanh nghiệp xác nhận.` : 'Số liệu lấy từ chủ doanh nghiệp xác nhận và mức chuẩn ngành.'}`,
      600,
    ),
    citation: clip(
      'Phụ lục C: các dòng nguồn gốc cho doanh thu, tiền mặt, chi phí cố định và biên chuẩn ngành',
      300,
    ),
  };
}

function buildCh3(m: DossierModel, s: SectorCopy): CeoStrategyDossier['ch3Funnel'] {
  const tr = m.tranches;
  const pluses = [m.plus1, m.plus2, m.plus3];
  const steady = [m.plus1 / 11, m.plus2 / 10, m.plus3 / 9];
  const selected = s.selected.map((item, index) => ({
    code: `PA ${index + 1}`,
    title: item.title,
    upfrontLabel: vnd(tr[index]),
    expectedMarginLabel: item.margin,
    paybackLabel: `${Math.max(1, Math.ceil(tr[index] / Math.max(1, steady[index])))} tháng`,
    doubleStormRunwayLabel: runwayLabel(m, tr[index]),
    annualCashImpactLabel: `+${vnd(pluses[index])} trong 12 tháng`,
    orgReadiness: clip(item.readiness, 160),
    decision: 'selected' as const,
    pillarRef: `Mũi nhọn 0${index + 1}`,
    verdictReason: clip(item.verdict, 420),
  }));
  const fractions = [0.12, 0.06, 0.09];
  const multipliers = [1.8, 1.3, 1.05];
  const upfronts = fractions.map((f, i) =>
    mil(Math.max(f * m.revenue, multipliers[i] * m.ceiling)),
  );
  const eliminated = s.eliminated.map((item, index) => {
    const u = upfronts[index];
    return {
      code: `PA ${index + 4}`,
      title: item.title,
      upfrontLabel: vnd(u),
      expectedMarginLabel: item.margin,
      paybackLabel: '30 tháng',
      doubleStormRunwayLabel: runwayLabel(m, u),
      annualCashImpactLabel: `+${vnd(0.4 * u)} mỗi năm, thấp hơn vốn bỏ ra`,
      orgReadiness: clip(item.readiness, 160),
      decision: 'eliminated' as const,
      verdictReason: clip(item.verdict, 420),
    };
  });
  return {
    actionTitle: clip(
      `Sàng 6 phương án qua 5 tiêu chí: giữ 3 phương án cần vốn mồi ${vnd(m.seed)} và loại 3 phương án đòi vốn từ ${vnd(Math.min(...upfronts))}`,
      600,
    ),
    screeningCriteria: [
      {
        code: 'T1',
        label: 'Vốn bỏ ra nằm trong trần chịu lỗ',
        threshold: `Không quá ${vnd(m.ceiling)}`,
        why: 'Trần chịu lỗ là mức tiền mặt có thể mất mà vẫn giữ được 2 tháng chi phí cố định.',
      },
      {
        code: 'T2',
        label: 'Hoàn vốn trong 12 tháng',
        threshold: 'Tối đa 12 tháng',
        why: 'Dòng tiền của doanh nghiệp quy mô này không chịu được dự án treo vốn quá một năm.',
      },
      {
        code: 'T3',
        label: 'Sống sót bão kép',
        threshold: 'Không thủng đáy khi doanh thu giảm 30% và thu nợ chậm 15 ngày',
        why: 'Hai cú sốc thường đến cùng lúc: khách mua ít đi và trả chậm hơn.',
      },
      {
        code: 'T4',
        label: 'Đội hiện tại làm được',
        threshold: 'Không thuê thêm người trong 6 tháng đầu',
        why: 'Thuê thêm trước khi có tiền về làm chi phí cố định tăng đúng lúc dòng tiền yếu nhất.',
      },
      {
        code: 'T5',
        label: 'Đo được hàng tuần',
        threshold: 'Có một chỉ số kiểm tra mỗi tuần',
        why: 'Phương án không đo được hàng tuần thì không có cổng dừng đáng tin.',
      },
    ],
    options: [...selected, ...eliminated],
    eliminatedTraps: s.traps.map((trap, index) => ({
      code: `B${index + 1}`,
      title: s.eliminated[index].title,
      whySeductive: clip(trap.why, 400),
      fatalFlaw: clip(trap.flaw, 500),
      revisitCondition: clip(trap.revisit, 320),
    })),
    takeaway: clip(
      `3 phương án giữ lại cùng dùng đội hiện có và đều hoàn vốn dưới 12 tháng. 3 phương án bị loại đều vượt trần chịu lỗ ${vnd(m.ceiling)} hoặc thủng đáy tiền mặt trong bão kép.`,
      600,
    ),
    citation: clip('Phụ lục A cho các kịch bản bão kép, Phụ lục B cho cách tính từng chỉ số', 300),
  };
}

function buildCh4(
  m: DossierModel,
  s: SectorCopy,
  plan: CeoPlanContent,
): CeoStrategyDossier['ch4Pillars'] {
  const windows = ['Tháng 1-2', 'Tháng 2-8', 'Tháng 4-12'];
  return {
    actionTitle: clip(
      `Ba mũi nhọn có người chịu trách nhiệm, ngân sách tổng ${vnd(m.seed)} và một chỉ số cảnh báo sớm cho từng mũi`,
      600,
    ),
    items: s.pillars.map((pillar, index) => {
      const flow = flowFor(plan, pillar.flowHint, index);
      return {
        code: `MN0${index + 1}`,
        title: clip(pillar.title, 220),
        window: windows[index],
        tag: `Mũi nhọn 0${index + 1}`,
        thesis: clip(pillar.thesis, 500),
        offerAndPricing: clip(pillar.offer, 600),
        targetCustomers: clip(pillar.targets, 360),
        workflowShift: {
          flowTitle: clip(flow?.title ?? pillar.title, 160),
          before: clip(pillar.before, 400),
          after: clip(pillar.after, 400),
          gateRule: clip(pillar.gate, 360),
        },
        ownerRole: ownerName(pillar.owner, plan),
        budgetLabel: `${vnd(m.tranches[index])} (chặng ${index + 1})`,
        target12m: clip(pillar.target12m, 240),
        earlyWarning: {
          indicator: clip(pillar.indicator, 240),
          trigger: clip(pillar.trigger, 240),
          immediateResponse: clip(pillar.response, 360),
        },
      };
    }),
    takeaway: clip(
      'Mỗi mũi nhọn gắn với một luồng việc đang chạy, một người chịu trách nhiệm và một chốt chặn: không có chốt chặn thì hoa hồng và quyền xuất kho vẫn nằm ở một người.',
      600,
    ),
    citation: clip('Chương 3 cho lý do chọn; Phụ lục B cho công thức tính từng mục tiêu', 300),
  };
}

const FN_LABEL: Record<string, string> = {
  sales: 'Bán hàng',
  marketing: 'Marketing',
  ops: 'Vận hành',
  finance: 'Tài chính',
  people: 'Nhân sự',
};

const loadAdvice = {
  over: 'Quá tải: giao bớt việc lặp lại hoặc tự động hoá; không để một người vừa thực hiện vừa duyệt cùng một việc',
  low: 'Còn dư giờ: nhận thêm việc đo chỉ số của mũi nhọn thay vì thuê người mới',
  near: 'Tải ổn: giữ nguyên, soát lại khi thêm việc từ mũi nhọn',
  ok: 'Tải ổn: giữ nguyên, soát lại khi thêm việc từ mũi nhọn',
} as const;

function buildCh5(
  m: DossierModel,
  s: SectorCopy,
  plan: CeoPlanContent,
  metrics: ReturnType<typeof computePlanMetrics>,
): CeoStrategyDossier['ch5Execution'] {
  const [t1, t2, t3] = m.tranches;
  const [p1, p2, p3] = s.pillars;
  const gain6 = Math.max(
    1e6,
    mil((m.plus1 / 11) * 5 + (m.plus2 / 10) * 0.5 * 4 + (m.plus3 / 9) * 3),
  );
  const total = metrics.totalBudget;
  const budgetRows = (['sales', 'marketing', 'ops', 'finance', 'people'] as const).map((key) => {
    const fn = plan.functions.find((item) => item.key === key);
    const first = fn?.targets[0];
    const budget = metrics.budgetByFunction[key];
    return {
      functionLabel: FN_LABEL[key],
      annualBudgetLabel: vnd(budget),
      sharePct: total > 0 ? Math.round((budget / total) * 1000) / 10 : 0,
      focusSpend: clip(fn?.focus ?? `Chi tiêu tập trung cho ${FN_LABEL[key].toLowerCase()}`, 360),
      requiredOutcome: clip(
        first ? `${first.title}: ${formatValue(first.to, first.unit)}` : 'Giữ nguyên mức hiện tại',
        320,
      ),
    };
  });
  const workloadRows = metrics.roles.slice(0, 20).map((role) => {
    const top = [...role.routines].sort((a, b) => b.effectiveHours - a.effectiveHours)[0];
    const conflict = (plan.dutyConflicts ?? []).find((c) => c.roleKey === role.key);
    const status: 'over' | 'near' | 'ok' | 'low' =
      role.status === 'ok' && role.nearCeiling ? 'near' : role.status;
    const noRatioPct = role.loadHours > 0 ? 400 : 0;
    const fix =
      conflict != null
        ? `${conflict.riskNote}. Cách xử lý: ${conflict.compensatingRule}`
        : loadAdvice[status];
    return {
      roleName: clip(role.name, 120),
      headcount: role.headcount,
      hoursLabel: `${num(role.loadHours, 0)} giờ / ${num(role.capacityHours, 0)} giờ`,
      loadPct:
        role.loadRatio == null ? noRatioPct : Math.min(400, Math.round(role.loadRatio * 100)),
      status,
      bottleneckWork: clip(
        top
          ? `${top.title} (${num(top.effectiveHours, 0)} giờ mỗi tuần)`
          : 'Không có việc lặp lại lớn được ghi nhận',
        360,
      ),
      dutySeparationAndFix: clip(fix, 420),
    };
  });
  return {
    actionTitle: clip(
      `Giải ngân ${vnd(m.seed)} qua 3 chặng, mỗi chặng chỉ mở khi chặng trước đạt cổng và đều có công tắc dừng`,
      600,
    ),
    stages: [
      {
        stage: 'Chặng 1',
        window: 'Tuần 1-6',
        trancheLabel: `Đợt 1: ${vnd(t1)}`,
        title: 'Cầm máu',
        deliverables: [
          `Bật chốt chặn: ${p1.gate}`,
          `Đo hàng tuần: ${p1.indicator}`,
          `Giải ngân ${vnd(t1)}, mỗi khoản chi do chủ doanh nghiệp duyệt`,
          'Họp 30 phút đầu tuần rà số liệu thu hồi và danh sách khách chậm',
        ].map((item) => clip(item, 300)),
        unlockGate: clip(
          `Cuối tuần 6 đã thu về hoặc giữ lại ít nhất ${vnd(mil(m.plus1 * 0.2))} và chốt chặn chạy liên tục ít nhất 4 tuần`,
          320,
        ),
        killSwitch: clip(
          `Nếu cuối tuần 6 chưa đạt, dừng giải ngân chặng 2 và giữ phần còn lại; lỗ tối đa ${vnd(t1)}`,
          320,
        ),
      },
      {
        stage: 'Chặng 2',
        window: 'Tháng 2-6',
        trancheLabel: `Đợt 2: ${vnd(t2)}`,
        title: 'Tăng biên nhóm khách lõi',
        deliverables: [
          `Áp dụng: ${p2.offer}`,
          `Chốt chặn: ${p2.gate}`,
          'Đổi cách tính thưởng theo lãi gộp thực thu, công bố kèm ví dụ số',
          `Giải ngân ${vnd(t2)}, chia 4 tháng theo tiến độ`,
        ].map((item) => clip(item, 300)),
        unlockGate: clip(
          `Hết tháng 6 lãi tăng thêm tích luỹ đạt ít nhất ${vnd(gain6)} và biên gộp thực thu tăng ít nhất 1 điểm so với ${pct(m.marginBefore)}`,
          320,
        ),
        killSwitch: clip(
          `Nếu hết tháng 6 chưa đạt, dừng chặng 3 và thu hẹp về mũi nhọn 01; lỗ tối đa ${vnd(t1 + t2)}`,
          320,
        ),
      },
      {
        stage: 'Chặng 3',
        window: 'Tháng 7-12',
        trancheLabel: `Đợt 3: ${vnd(t3)}`,
        title: 'Tối ưu luồng và quay vòng vốn',
        deliverables: [
          `Áp dụng: ${p3.offer}`,
          `Chốt chặn: ${p3.gate}`,
          `Rút thu tiền từ ${m.collectDays} xuống ${m.targetDays} ngày, giải phóng ${vnd(m.plus3)}`,
          `Giải ngân ${vnd(t3)}, chia 6 tháng`,
        ].map((item) => clip(item, 300)),
        unlockGate: clip(
          `Cuối năm số ngày thu tiền xuống ${m.targetDays} ngày và tiền mặt ít nhất ${vnd(m.endCash)}`,
          320,
        ),
        killSwitch: clip(
          `Nếu tiền mặt xuống dưới ${vnd(m.reserve)} vào bất kỳ tháng nào, dừng mọi khoản vốn mồi còn lại`,
          320,
        ),
      },
    ],
    budgetTable: budgetRows,
    workloadTable: workloadRows,
    incentiveShifts: s.incentives.map((item) => ({
      roleName: ownerName(item.role, plan),
      oldFormula: clip(item.oldFormula, 300),
      perverseBehavior: clip(item.perverse, 320),
      newFormula: clip(item.newFormula, 360),
      guardrail: clip(item.guardrail, 300),
    })),
    takeaway: clip(
      `Tranche sau chỉ mở khi cổng trước đạt, nên lỗ tối đa ở từng bước là ${vnd(m.tranches[0])}, ${vnd(m.tranches[0] + m.tranches[1])} và ${vnd(m.seed)}. Thưởng chuyển sang lãi gộp thực thu để người làm không đẩy số mà làm mất tiền.`,
      600,
    ),
    citation: clip(
      'Phụ lục B cho giờ công từng vai trò; Chương 4 cho chốt chặn từng mũi nhọn',
      300,
    ),
  };
}

function buildCh6(
  m: DossierModel,
  s: SectorCopy,
  plan: CeoPlanContent,
): CeoStrategyDossier['ch6Financials'] {
  const base = Math.round(m.cash);
  const bufferAfter = base + Math.round(m.trough) - m.reserve;
  const waterfall = [
    {
      label: 'Tiền mặt hiện có',
      amountVnd: base,
      amountLabel: vnd(base),
      kind: 'base' as const,
      note: 'Số dư tiền mặt đầu kỳ do chủ doanh nghiệp xác nhận hoặc ước tính theo chuẩn ngành',
    },
    {
      label: 'Mũi nhọn 01: khoá rò rỉ',
      amountVnd: m.plus1,
      amountLabel: `+${vnd(m.plus1)}`,
      kind: 'plus' as const,
      note: `Thu hồi khoảng 85% phần rò ${vnd(m.leak)} mỗi năm, bắt đầu từ tháng 2`,
    },
    {
      label: 'Mũi nhọn 02: tăng biên nhóm lõi',
      amountVnd: m.plus2,
      amountLabel: `+${vnd(m.plus2)}`,
      kind: 'plus' as const,
      note: `Thêm ${num(m.upliftPct * 100)} điểm biên trên doanh thu ${vnd(m.revenue)}, tăng dần từ tháng 3`,
    },
    {
      label: 'Mũi nhọn 03: quay vòng vốn',
      amountVnd: m.plus3,
      amountLabel: `+${vnd(m.plus3)}`,
      kind: 'plus' as const,
      note: `Rút thu tiền ${m.collectDays - m.targetDays} ngày, giải phóng 80% trong năm, từ tháng 4`,
    },
    {
      label: 'Vốn mồi 3 chặng',
      amountVnd: -m.seed,
      amountLabel: `-${vnd(m.seed)}`,
      kind: 'minus' as const,
      note: `Tranche ${vnd(m.tranches[0])}, ${vnd(m.tranches[1])} và ${vnd(m.tranches[2])}`,
    },
    {
      label: 'Tiền mặt cuối tháng 12',
      amountVnd: base + m.plus1 + m.plus2 + m.plus3 - m.seed,
      amountLabel: vnd(m.endCash),
      kind: 'total' as const,
      note: 'Chưa gồm vận hành thường xuyên vốn đã nằm trong chi phí cố định hiện có',
    },
  ];
  const cashAtTrough = base + Math.round(m.trough);
  const below = bufferAfter < 0;
  return {
    actionTitle: clip(
      `Tiền mặt tăng từ ${vnd(base)} lên ${vnd(m.endCash)} sau 12 tháng, đáy tiền mặt là ${vnd(cashAtTrough)} ở tháng ${m.troughMonth}`,
      600,
    ),
    waterfall,
    survivalFloor: {
      minCashReserveLabel: clip(`${vnd(m.reserve)} (2 tháng chi phí cố định)`, 120),
      worstMonthLabel: clip(`Tháng ${m.troughMonth}: ${vnd(cashAtTrough)}`, 160),
      bufferAboveRedLineLabel: clip(
        below
          ? `Thiếu ${vnd(-bufferAfter)} so với mức tối thiểu`
          : `Dư ${vnd(bufferAfter)} so với mức tối thiểu`,
        160,
      ),
      stressNarrative: clip(
        `Nếu doanh thu giảm 30% và khách trả chậm thêm 15 ngày, vốn lưu động bị rút khoảng ${vnd(m.workingCapitalHit)}. Lãi gộp còn ${vnd((m.revenue / 12) * 0.7 * m.grossMargin)} mỗi tháng so với chi phí cố định ${vnd(m.fixedMonthly)}, nghĩa là thiếu ${vnd(m.stressBurn)} mỗi tháng. Vốn mồi tối đa ${vnd(m.seed)} chỉ dùng ${num((m.seed / m.ceiling) * 100, 0)}% trần chịu lỗ ${vnd(m.ceiling)}, và nếu dừng ở cổng chặng 1 thì mức lỗ không quá ${vnd(m.tranches[0])}.`,
        600,
      ),
    },
    riskMatrix: s.risks.map((risk, index) => ({
      id: `RR${index + 1}`,
      risk: clip(risk.risk, 240),
      probability: risk.probability,
      impactLabel: clip(risk.impact, 120),
      earlySignal: clip(risk.signal, 300),
      mitigationScript: clip(risk.script, 480),
      ownerRole: ownerName(risk.owner, plan),
    })),
    takeaway: clip(
      `Đáy tiền mặt ${vnd(cashAtTrough)} ở tháng ${m.troughMonth}, ${below ? 'dưới' : 'trên'} mức tối thiểu ${vnd(m.reserve)}. Mọi con số ở đây là kết quả tính từ doanh thu, chi phí cố định và tiền mặt đã nhập.`,
      600,
    ),
    citation: clip(
      'Phụ lục A cho độ nhạy của từng con số; Phụ lục C cho nguồn gốc dữ liệu đầu vào',
      300,
    ),
  };
}

function lineage(
  m: DossierModel,
  files: CeoFile[],
  fin: ReturnType<typeof resolveCeoCompanyFinancials>,
): CeoStrategyDossier['appendices']['appendixCSourceLineage'] {
  type Tier = 'Sổ sách gốc' | 'Chủ DN xác nhận' | 'Ước tính chuẩn ngành';
  const rows: {
    statement: string;
    doc: string;
    where: string;
    tier: Tier;
    plan: string;
  }[] = [];
  for (const file of files
    .filter((f) => f.readStatus !== 'unread' && f.numbers.length > 0)
    .slice(0, 2)) {
    const n = file.numbers[0];
    rows.push({
      statement: clip(`${n.label}: ${formatValue(n.value, n.unit)}`, 320),
      doc: clip(file.name, 200),
      where: clip(n.where || 'Dòng đầu của tệp', 160),
      tier: 'Sổ sách gốc',
      plan: 'Tuần 1: kế toán đối chiếu dòng này với sổ cái. Tuần 2: sửa số nếu lệch quá 2%, rồi tính lại Chương 6.',
    });
  }
  const owner = (has: boolean): Tier => (has ? 'Chủ DN xác nhận' : 'Ước tính chuẩn ngành');
  const ownerDoc = (has: boolean) =>
    has ? 'Hồ sơ doanh nghiệp do chủ nhập' : 'Mức chuẩn ngành theo quy mô';
  rows.push(
    {
      statement: `Doanh thu năm gần nhất khoảng ${vnd(m.revenue)}`,
      doc: ownerDoc(fin.hasOwnerRevenue),
      where: 'Mục Doanh thu trong hồ sơ doanh nghiệp',
      tier: owner(fin.hasOwnerRevenue),
      plan: 'Tuần 1-2: đối chiếu với báo cáo thuế quý. Tuần 3: cập nhật hồ sơ và chạy lại kế hoạch.',
    },
    {
      statement: `Tiền mặt hiện có ${vnd(m.cash)}`,
      doc: ownerDoc(fin.hasOwnerCash),
      where: 'Mục Tiền mặt trong hồ sơ doanh nghiệp',
      tier: owner(fin.hasOwnerCash),
      plan: 'Tuần 1: đối chiếu số dư ngân hàng cuối ngày làm việc gần nhất. Tuần 2: chốt số cho cổng chặng 1.',
    },
    {
      statement: `Chi phí cố định ${vnd(m.fixedMonthly)} mỗi tháng`,
      doc: ownerDoc(fin.hasOwnerFixed),
      where: 'Mục Chi phí cố định trong hồ sơ doanh nghiệp',
      tier: owner(fin.hasOwnerFixed),
      plan: 'Tuần 1-2: cộng lại lương, thuê và bảo hiểm 3 tháng gần nhất. Tuần 3: sửa trần chịu lỗ nếu lệch.',
    },
    {
      statement: `Quy mô ${m.headcount} người`,
      doc: ownerDoc(fin.hasOwnerHeadcount || fin.hasOwnerRoles),
      where: 'Mục Nhân sự và vai trò',
      tier: owner(fin.hasOwnerHeadcount || fin.hasOwnerRoles),
      plan: 'Tuần 1: đối chiếu bảng lương tháng gần nhất. Tuần 2: cập nhật vai trò và tải việc từng người.',
    },
    {
      statement: `Biên lãi gộp chuẩn ngành ${pct(m.grossMargin * 100)}`,
      doc: 'Mức chuẩn ngành theo nhóm hoạt động',
      where: 'Giả định biên gộp trong Phụ lục B',
      tier: 'Ước tính chuẩn ngành',
      plan: 'Tuần 2-3: tính biên thật theo 3 nhóm khách lớn nhất từ hoá đơn quý gần nhất, thay vào mô hình.',
    },
    {
      statement: `Rò rỉ khoảng ${pct(m.leakPct * 100)} doanh thu mỗi năm`,
      doc: 'Mức chuẩn ngành theo nhóm hoạt động',
      where: 'Giả định rò rỉ trong Chương 2',
      tier: 'Ước tính chuẩn ngành',
      plan: 'Tuần 1-4: đo trực tiếp 4 tuần (phế phẩm, hao hụt, nợ quá hạn) rồi so với mức giả định này.',
    },
    {
      statement: `Thu tiền bình quân ${m.collectDays} ngày`,
      doc: 'Mức chuẩn ngành theo nhóm hoạt động',
      where: 'Giả định thu tiền trong Phụ lục B',
      tier: 'Ước tính chuẩn ngành',
      plan: 'Tuần 1-2: kế toán xuất bảng tuổi nợ từ sổ phải thu, tính số ngày thật và thay vào mô hình.',
    },
    {
      statement: `Tăng biên nhóm khách lõi thêm ${num(m.upliftPct * 100)} điểm`,
      doc: 'Mức chuẩn ngành theo nhóm hoạt động',
      where: 'Giả định tăng biên trong Chương 4',
      tier: 'Ước tính chuẩn ngành',
      plan: 'Tuần 3-4: chạy thử bảng giá mới với 5 khách lớn, đo chênh lệch biên thật rồi chốt mức mục tiêu.',
    },
  );
  const rank: Record<Tier, number> = {
    'Sổ sách gốc': 0,
    'Chủ DN xác nhận': 1,
    'Ước tính chuẩn ngành': 2,
  };
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => rank[a.row.tier] - rank[b.row.tier] || a.index - b.index)
    .slice(0, 10)
    .map(({ row }, index) => ({
      claimCode: `C${index + 1}`,
      statement: clip(row.statement, 320),
      sourceDocument: clip(row.doc, 200),
      coordinate: clip(row.where, 160),
      confidenceTier: row.tier,
      verificationPlan: clip(row.plan, 320),
    }));
}

function buildAppendices(
  m: DossierModel,
  s: SectorCopy,
  files: CeoFile[],
  fin: ReturnType<typeof resolveCeoCompanyFinancials>,
): CeoStrategyDossier['appendices'] {
  const sumPlus = m.plus1 + m.plus2 + m.plus3;
  const downEnd = Math.round(m.cash) + Math.round(0.45 * sumPlus) - m.seed;
  const upEnd = Math.round(m.cash) + Math.round(1.2 * sumPlus) - m.seed;
  const be = m.breakevenMonth <= 12 ? m.breakevenMonth : 13;
  const monthLabel = (n: number) => (n <= 12 ? `Tháng ${n}` : 'Sau tháng 12');
  const breakEvenRevenue = (margin: number) => m.fixedMonthly / Math.max(0.01, margin / 100);
  return {
    actionTitle: clip(
      `Kịch bản bất lợi vẫn giữ tiền mặt cuối năm ở ${vnd(downEnd)}, và mọi con số nền được kiểm chứng trong 2 đến 4 tuần`,
      600,
    ),
    appendixASensitivity: [
      {
        metric: 'Doanh thu 12 tháng',
        downside: vnd(m.revenue * 0.7),
        base: vnd(m.revenue),
        upside: vnd(m.targetRevenue),
      },
      {
        metric: 'Biên lãi gộp thực thu',
        downside: pct(m.marginBefore - 1.5),
        base: pct(m.marginAfter),
        upside: pct(m.marginAfter + 1.5),
      },
      {
        metric: 'Số ngày thu tiền',
        downside: `${m.collectDays + 15} ngày`,
        base: `${m.targetDays} ngày`,
        upside: `${Math.max(1, m.targetDays - 4)} ngày`,
      },
      {
        metric: 'Lãi thêm từ mũi nhọn 01',
        downside: vnd(m.plus1 * 0.5),
        base: vnd(m.plus1),
        upside: vnd(m.plus1 * 1.2),
      },
      {
        metric: 'Lãi thêm từ mũi nhọn 02',
        downside: vnd(m.plus2 * 0.4),
        base: vnd(m.plus2),
        upside: vnd(m.plus2 * 1.25),
      },
      {
        metric: 'Vốn lưu động giải phóng ở mũi nhọn 03',
        downside: vnd(m.plus3 * 0.5),
        base: vnd(m.plus3),
        upside: vnd(m.plus3 * 1.25),
      },
      {
        metric: 'Vốn mồi giải ngân',
        downside: vnd(m.seed),
        base: vnd(m.seed),
        upside: vnd(m.tranches[0] + m.tranches[1]),
      },
      {
        metric: 'Tiền mặt cuối tháng 12',
        downside: vnd(downEnd),
        base: vnd(m.endCash),
        upside: vnd(upEnd),
        highlight: true,
      },
      {
        metric: 'Tháng hoà vốn và dương tiền',
        downside: monthLabel(Math.min(13, be + 3)),
        base: monthLabel(be),
        upside: monthLabel(Math.max(2, be - 1)),
        highlight: true,
      },
    ],
    appendixBUnitEconomics: [
      {
        item: 'Doanh thu mỗi năm',
        baseline: vnd(m.revenue),
        target: vnd(m.targetRevenue),
        formulaOrDriver: `Tăng thận trọng ${num(m.growth * 100, 0)}%, chỉ từ nhóm khách đã mua`,
      },
      {
        item: 'Biên lãi gộp thực thu',
        baseline: pct(m.marginBefore),
        target: pct(m.marginAfter),
        formulaOrDriver: `Biên chuẩn ${pct(m.grossMargin * 100)} trừ rò rỉ ${pct(m.leakPct * 100)}, cộng 85% phần thu hồi và ${num(m.upliftPct * 100)} điểm tăng biên`,
      },
      {
        item: 'Chi phí cố định mỗi tháng',
        baseline: vnd(m.fixedMonthly),
        target: vnd(m.fixedMonthly),
        formulaOrDriver: 'Giữ nguyên: không thuê thêm người trong 6 tháng đầu',
      },
      {
        item: 'Doanh thu hoà vốn mỗi tháng',
        baseline: vnd(breakEvenRevenue(m.marginBefore)),
        target: vnd(breakEvenRevenue(m.marginAfter)),
        formulaOrDriver: 'Chi phí cố định chia cho biên lãi gộp thực thu',
      },
      {
        item: 'Số ngày thu tiền',
        baseline: `${m.collectDays} ngày`,
        target: `${m.targetDays} ngày`,
        formulaOrDriver: `Giải phóng ${vnd(m.release)} khi rút ${m.collectDays - m.targetDays} ngày (doanh thu chia 365, nhân số ngày rút)`,
      },
      {
        item: 'Doanh thu mỗi người mỗi năm',
        baseline: vnd(m.revenue / Math.max(1, m.headcount)),
        target: vnd(m.targetRevenue / Math.max(1, m.headcount)),
        formulaOrDriver: `Chia doanh thu cho ${m.headcount} người, không thuê thêm`,
      },
      {
        item: 'Lãi gộp rò mỗi năm',
        baseline: vnd(m.leak),
        target: vnd(m.leak * 0.15),
        formulaOrDriver: `${pct(m.leakPct * 100)} doanh thu, thu hồi 85% sau khi bật chốt chặn`,
      },
      {
        item: s.inventoryItem,
        baseline: `Đo trong 4 tuần đầu`,
        target: `Giảm ít nhất 15% so với số đo đầu`,
        formulaOrDriver: `${s.capacityItem}: ghi hàng tuần và so với số đo đầu kỳ`,
      },
    ],
    appendixCSourceLineage: lineage(m, files, fin),
  };
}

export interface BuildDossierInput {
  company: CeoCompany;
  plan: CeoPlanContent;
  files?: CeoFile[];
  docVersion?: number;
  nowIso?: string;
}

/** Board-grade Vietnamese strategy dossier: every number is computed from the plan and company, never by a model. */
export function buildStrategyDossier(input: BuildDossierInput): CeoStrategyDossier {
  const { company, plan } = input;
  const files = input.files ?? [];
  const metrics = computePlanMetrics(plan, company);
  const fin = resolveCeoCompanyFinancials(company, metrics.totalBudget);
  const m = buildModel(company, plan, files, metrics.totalBudget);
  const s = sectorCopy(m);
  const version = input.docVersion ?? 1;
  const dossier = {
    code: clip(`HSCL-${plan.year}-V${version}`, 40),
    title: clip(`Hồ sơ Chiến lược ${plan.year} · ${m.name}`, 260),
    subtitle: clip(
      `${m.sectorLabel}: từ ${vnd(m.cash)} tiền mặt hiện có đến ${vnd(m.endCash)} sau 12 tháng, qua 3 mũi nhọn và ${vnd(m.seed)} vốn mồi`,
      360,
    ),
    generatedAt: input.nowIso ?? new Date().toISOString(),
    auditSummary: {
      filesCount: files.length,
      optionsEvaluated: 6,
      optionsSelected: 3,
      scenariosTested: 3,
    },
    ch1Exec: buildCh1(m, s, plan, files),
    ch2Diagnosis: buildCh2(m, s, files),
    ch3Funnel: buildCh3(m, s),
    ch4Pillars: buildCh4(m, s, plan),
    ch5Execution: buildCh5(m, s, plan, metrics),
    ch6Financials: buildCh6(m, s, plan),
    appendices: buildAppendices(m, s, files, fin),
  };
  return ceoStrategyDossierSchema.parse(dossier);
}

/**
 * Returns the plan with a dossier and a share secret attached: `secret` wins, `null` means no
 * public link (a revoked series), otherwise the plan's own secret or a fresh default.
 */
export function withStrategyDossier(
  input: BuildDossierInput & { secret?: string | null },
): CeoPlanContent {
  const { plan, secret } = input;
  const dossier = buildStrategyDossier(input);
  const { dossierShareSecret: _previous, ...rest } = plan;
  if (secret === null) {
    return { ...rest, dossier };
  }
  return {
    ...rest,
    dossier,
    dossierShareSecret: secret ?? plan.dossierShareSecret ?? newDossierShareSecret(),
  };
}

/**
 * Hydrates `plan.dossier` in memory when a stored plan lacks it. The secret is untouched, so
 * hydration never re-enables a revoked link. Falls back to the original plan on any failure.
 */
export function ensurePlanDossier(input: BuildDossierInput): CeoPlanContent {
  const { plan } = input;
  if (plan.dossier) {
    return plan;
  }
  try {
    return { ...plan, dossier: buildStrategyDossier(input) };
  } catch {
    return plan;
  }
}
