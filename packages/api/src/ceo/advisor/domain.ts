import { foldVietnamese } from 'librechat-data-provider';
import type { aop, CeoCompany, CeoIndustry } from 'librechat-data-provider';

/** Business domain the advisor speaks in. Finer than the 3 stored `CeoIndustry` buckets. */
export type CeoDomainKey =
  | 'manufacturing'
  | 'retail_fnb'
  | 'logistics'
  | 'b2b_services'
  | 'education'
  | 'healthcare'
  | 'construction'
  | 'wholesale';

export const CEO_DOMAIN_KEYS: CeoDomainKey[] = [
  'manufacturing',
  'retail_fnb',
  'logistics',
  'b2b_services',
  'education',
  'healthcare',
  'construction',
  'wholesale',
];

export interface DomainProfile {
  key: CeoDomainKey;
  /** Display label for the owner ("vận tải, logistics"). */
  label: string;
  /** Stored industry bucket this domain maps to. */
  industry: CeoIndustry;
  /** Typical gross margin in percent. */
  grossMargin: number;
  /** What the company sells, singular ("chuyến xe"). */
  serviceNoun: string;
  /** Who pays, singular noun used as plan unit ("khách"). */
  customerNoun: string;
  /** Value of a new customer in VND per year. */
  customerValue: number;
  /** Share of revenue spent on marketing. */
  marketingShare: number;
  /** What stops when cash is short ("nhận chuyến mới"). */
  pauseNoun: string;
  /** Receivable collection is the main cash lever for this domain. */
  arHeavy: boolean;
  /** Three quick answers for the first Grill-me question about a capex purchase. */
  grillChips: [string, string, string];
  /** Diagnose levers, each a concrete action with a number. */
  levers: [string, string, string];
  /** Zalo/message script the owner can paste to chase an overdue customer. */
  debtScript: string;
  /** Short heart question and leak examples for the demo advisor. */
  heartQuestion: string;
  moneyLeak: string;
}

const PROFILES: Record<CeoDomainKey, DomainProfile> = {
  manufacturing: {
    key: 'manufacturing',
    label: 'sản xuất',
    industry: 'manufacturing',
    grossMargin: 22,
    serviceNoun: 'đơn hàng',
    customerNoun: 'khách',
    customerValue: 250e6,
    marketingShare: 0.008,
    pauseNoun: 'nhận đơn mới',
    arHeavy: false,
    grillChips: [
      'Thuê gia công ngoài thay vì mua máy',
      'Đã có khách đặt đều đủ lấp công suất',
      'Máy cũ đang chạy chưa hết công suất',
    ],
    levers: [
      'Gom đơn lẻ vào một ca chạy riêng để bớt đổi khuôn, mỗi tuần dư ra khoảng 6 giờ máy.',
      'Cọc 30% với đơn làm riêng trước khi chạy máy, nợ quá 45 ngày thì dừng giao.',
      'Đo phế phẩm theo ca và giao một người chịu trách nhiệm; mục tiêu giảm 1 điểm % mỗi quý.',
    ],
    debtScript:
      'Em chào anh/chị, bên em xin nhắc khoản đơn hàng đã giao còn thiếu. Anh/chị cho em xin lịch chuyển khoản trong tuần này để xưởng ưu tiên lịch chạy máy cho đơn kế tiếp ạ.',
    heartQuestion: 'Đơn nào đang chạy mà chưa chắc thu được tiền?',
    moneyLeak: 'phế phẩm và đơn giao trễ',
  },
  retail_fnb: {
    key: 'retail_fnb',
    label: 'bán lẻ, ăn uống',
    industry: 'retail_fnb',
    grossMargin: 55,
    serviceNoun: 'suất bán',
    customerNoun: 'thành viên',
    customerValue: 850e3,
    marketingShare: 0.03,
    pauseNoun: 'mở thêm điểm',
    arHeavy: false,
    grillChips: [
      'Mở thêm điểm nhỏ thử trước',
      'Đã có chỗ và nguồn khách quen',
      'Nâng cấp quầy cũ thay vì mở mới',
    ],
    levers: [
      'Bỏ 2 món bán chậm nhất, nhập theo số bán thật 7 ngày gần nhất để giảm hao hụt về dưới 6%.',
      'Chỉ giảm giá khung giờ vắng; giờ cao điểm giữ giá đủ.',
      'Gọi lại 20 khách quen chưa quay lại 30 ngày với ưu đãi món chủ lực.',
    ],
    debtScript:
      'Em chào anh/chị, bên quán xin nhắc khoản đơn công ty tháng này còn thiếu. Anh/chị cho em xin lịch chuyển khoản để quán giữ lịch giao đều ạ.',
    heartQuestion: 'Giờ nào quán đang mất khách vì chờ lâu?',
    moneyLeak: 'hao hụt nguyên liệu cuối ngày',
  },
  logistics: {
    key: 'logistics',
    label: 'vận tải, logistics',
    industry: 'services',
    grossMargin: 18,
    serviceNoun: 'chuyến xe',
    customerNoun: 'khách',
    customerValue: 600e6,
    marketingShare: 0.004,
    pauseNoun: 'nhận chuyến mới',
    arHeavy: true,
    grillChips: [
      'Thuê xe ngoài chạy ghép chuyến cao điểm',
      'Xử lý 40% chiều xe về rỗng trước khi mua xe',
      'Đã có khách ký hợp đồng bao tải & đủ tài xế',
    ],
    levers: [
      'Ghép hàng chiều về cho đầu kéo đang chạy rỗng: mỗi 10 điểm % rỗng giảm là giữ lại khoảng 1,5 điểm lãi gộp.',
      'Chốt thu tiền forwarder trong 45 ngày: khách quá 60 ngày thì dừng nhận chuyến mới đến khi thanh toán.',
      'Thuê xe ngoài chạy ghép cao điểm thay vì mua thêm đầu kéo, trả theo chuyến.',
    ],
    debtScript:
      'Chào anh/chị, bên em là bộ phận kế toán công nợ vận tải. Các chuyến container đã giao theo bảng kê đính kèm đang quá hạn thanh toán. Anh/chị cho em xin xác nhận số liệu và lịch chuyển khoản trong 48 giờ tới để bên em giữ lịch xe cho các chuyến tiếp theo ạ.',
    heartQuestion: 'Chuyến nào đã giao mà chưa thu được tiền, và xe nào đang chạy rỗng?',
    moneyLeak: 'xe chạy rỗng chiều về và công nợ forwarder',
  },
  b2b_services: {
    key: 'b2b_services',
    label: 'dịch vụ doanh nghiệp',
    industry: 'services',
    grossMargin: 40,
    serviceNoun: 'hợp đồng',
    customerNoun: 'khách doanh nghiệp',
    customerValue: 120e6,
    marketingShare: 0.04,
    pauseNoun: 'nhận hợp đồng mới',
    arHeavy: true,
    grillChips: [
      'Thuê chuyên gia theo dự án thay vì tuyển cố định',
      'Đã có hợp đồng khung đủ lấp việc',
      'Thử một nhóm nhỏ 2 tháng trước',
    ],
    levers: [
      'Chuẩn hóa gói dịch vụ có giá niêm yết để báo giá trong 1 ngày.',
      'Thu tạm ứng 30% khi ký, nghiệm thu xong thu tiếp trong 15 ngày.',
      'Đo giờ làm theo hợp đồng để nhìn ra khách làm nhiều mà trả ít.',
    ],
    debtScript:
      'Chào anh/chị, bên em xin nhắc khoản thanh toán đợt nghiệm thu đã đến hạn. Anh/chị cho em xin lịch chuyển khoản trong tuần này để nhóm giữ tiến độ giai đoạn sau ạ.',
    heartQuestion: 'Hợp đồng nào làm nhiều giờ nhất mà trả ít nhất?',
    moneyLeak: 'giờ làm không tính tiền và nghiệm thu chậm',
  },
  education: {
    key: 'education',
    label: 'đào tạo, giáo dục',
    industry: 'services',
    grossMargin: 45,
    serviceNoun: 'khóa học',
    customerNoun: 'học viên',
    customerValue: 12e6,
    marketingShare: 0.05,
    pauseNoun: 'mở lớp mới',
    arHeavy: false,
    grillChips: [
      'Mở thử một lớp nhỏ trước',
      'Đã có đủ học viên đăng ký',
      'Thuê giảng viên thời vụ thay vì tuyển cố định',
    ],
    levers: [
      'Gọi lại học viên vắng 2 buổi trong 48 giờ để giảm tỷ lệ nghỉ giữa khóa.',
      'Thu 70% học phí trước khai giảng, lớp chưa đủ hòa vốn thì chưa mở.',
      'Làm buổi học thử cho người đã hỏi giá để tăng tỷ lệ đăng ký.',
    ],
    debtScript:
      'Em chào anh/chị, trung tâm xin nhắc học phí đợt này còn thiếu. Anh/chị cho em xin lịch đóng trong tuần này để giữ chỗ học cho học viên ạ.',
    heartQuestion: 'Lớp nào đang có học viên vắng mà chưa ai gọi lại?',
    moneyLeak: 'học viên nghỉ giữa khóa',
  },
  healthcare: {
    key: 'healthcare',
    label: 'y tế, chăm sóc sức khỏe',
    industry: 'services',
    grossMargin: 50,
    serviceNoun: 'ca khám',
    customerNoun: 'bệnh nhân',
    customerValue: 3e6,
    marketingShare: 0.04,
    pauseNoun: 'nhận thêm ca',
    arHeavy: false,
    grillChips: [
      'Mở thêm giờ khám ngoài giờ trước',
      'Đã có đủ bác sĩ và lượt khách đặt hẹn',
      'Thuê thiết bị theo ca thay vì mua mới',
    ],
    levers: [
      'Nhắn nhắc lịch hẹn trước 1 ngày để giảm số ca bỏ hẹn.',
      'Gói điều trị nhiều buổi thu trước một nửa để giữ bệnh nhân hoàn thành liệu trình.',
      'Gọi lại bệnh nhân cũ sau 30 ngày để tái khám.',
    ],
    debtScript:
      'Phòng khám xin nhắc khoản thanh toán còn thiếu cho gói điều trị. Anh/chị cho em xin lịch thanh toán trong tuần này để giữ lịch các buổi tiếp theo ạ.',
    heartQuestion: 'Ca nào hay bị bỏ hẹn giờ chót?',
    moneyLeak: 'ca bỏ hẹn và liệu trình bỏ dở',
  },
  construction: {
    key: 'construction',
    label: 'xây dựng, thi công',
    industry: 'services',
    grossMargin: 15,
    serviceNoun: 'hạng mục',
    customerNoun: 'chủ đầu tư',
    customerValue: 800e6,
    marketingShare: 0.01,
    pauseNoun: 'nhận công trình mới',
    arHeavy: true,
    grillChips: [
      'Thuê máy thi công theo ca thay vì mua',
      'Đã có hợp đồng đủ lấp công suất máy',
      'Thử một công trình nhỏ trước khi mua',
    ],
    levers: [
      'Chia mốc nghiệm thu nhỏ để thu tiền theo từng đợt, không chờ cuối công trình.',
      'Khóa giá vật tư chính ngay khi ký hợp đồng để giữ lãi gộp.',
      'Ngừng nhận công trình mới khi tiền chủ đầu tư nợ vượt 2 tháng chi phí cố định.',
    ],
    debtScript:
      'Chào anh/chị, bên em xin nhắc khoản thanh toán đợt nghiệm thu đã đến hạn. Anh/chị cho em xin lịch chuyển khoản trong tuần này để đội giữ tiến độ các hạng mục tiếp theo ạ.',
    heartQuestion: 'Công trình nào đã nghiệm thu mà chưa thu đủ tiền?',
    moneyLeak: 'vật tư hao hụt và nghiệm thu chậm',
  },
  wholesale: {
    key: 'wholesale',
    label: 'bán sỉ, phân phối',
    industry: 'services',
    grossMargin: 14,
    serviceNoun: 'lô hàng',
    customerNoun: 'đại lý',
    customerValue: 300e6,
    marketingShare: 0.006,
    pauseNoun: 'xuất thêm hàng chịu',
    arHeavy: true,
    grillChips: [
      'Thuê kho ngoài theo tháng thay vì mua kho',
      'Đã có đại lý cam kết lấy đủ số lượng',
      'Nhập thử một lô nhỏ trước',
    ],
    levers: [
      'Giới hạn hạn mức nợ từng đại lý, vượt hạn mức thì dừng xuất hàng chịu.',
      'Bỏ 10% mã hàng tồn lâu nhất bằng giá xả có kiểm soát.',
      'Gom đơn giao theo tuyến để giảm chi phí vận chuyển mỗi lô.',
    ],
    debtScript:
      'Chào anh/chị, bên em xin nhắc công nợ lô hàng đã giao đến hạn thanh toán. Anh/chị cho em xin lịch chuyển khoản trong tuần này để bên em tiếp tục xuất hàng đợt tới ạ.',
    heartQuestion: 'Đại lý nào đang nợ quá hạn mà vẫn lấy hàng?',
    moneyLeak: 'hàng tồn lâu và công nợ đại lý',
  },
};

/** Folded keywords per domain; a match counts once. */
const KEYWORDS: Record<CeoDomainKey, string[]> = {
  logistics: [
    'van tai',
    'logistics',
    'kho van',
    'container',
    'dau keo',
    'forwarder',
    'xnk',
    'xuat nhap khau',
    'giao nhan',
    'cang',
    'hai quan',
    'tai xe',
    'van chuyen',
    'chuyen xe',
    'xe tai',
    'xe ve rong',
  ],
  manufacturing: [
    'san xuat',
    'nha may',
    'xuong',
    'bao bi',
    'in an',
    'co khi',
    'che bien',
    'gia cong',
    'dong goi',
    'may moc',
    'khuon',
  ],
  retail_fnb: [
    'quan an',
    'nha hang',
    'ca phe',
    'cafe',
    'tra sua',
    'fnb',
    'f&b',
    'cua hang',
    'ban le',
    'thuc don',
    'quan nhau',
    'tiem banh',
    'shop',
    'sieu thi',
  ],
  b2b_services: [
    'tu van',
    'phan mem',
    'software',
    'agency',
    'luat',
    'thiet ke',
    'it outsourcing',
    'cong nghe',
    'dich vu doanh nghiep',
    'b2b',
    'kiem toan',
    'ke toan dich vu',
  ],
  education: [
    'dao tao',
    'hoc vien',
    'trung tam',
    'giao duc',
    'lop hoc',
    'khoa hoc',
    'tieng anh',
    'ngoai ngu',
    'giang vien',
  ],
  healthcare: [
    'phong kham',
    'nha khoa',
    'benh vien',
    'y te',
    'spa',
    'tham my',
    'nha thuoc',
    'bac si',
    'dieu duong',
    'suc khoe',
    'benh nhan',
  ],
  construction: [
    'xay dung',
    'xay lap',
    'cong trinh',
    'thi cong',
    'noi that',
    'kien truc',
    'bat dong san',
    'vat lieu xay dung',
    'nha thau',
  ],
  wholesale: [
    'ban si',
    'phan phoi',
    'dai ly',
    'nha phan phoi',
    'nhap khau hang',
    'thuong mai',
    'tap hoa si',
    'buon ban',
  ],
};

const FALLBACK_BY_INDUSTRY: Record<CeoIndustry, { key: CeoDomainKey; bonus: number }> = {
  manufacturing: { key: 'manufacturing', bonus: 1.5 },
  retail_fnb: { key: 'retail_fnb', bonus: 1.5 },
  services: { key: 'education', bonus: 0.5 },
};

function countHits(folded: string, key: CeoDomainKey): number {
  if (!folded) {
    return 0;
  }
  const padded = ` ${folded.replace(/[^a-z0-9&]+/g, ' ')} `;
  let hits = 0;
  for (const term of KEYWORDS[key]) {
    if (padded.includes(` ${term} `)) {
      hits += 1;
    }
  }
  return hits;
}

export function getDomainProfile(key: CeoDomainKey): DomainProfile {
  return PROFILES[key];
}

const DOMAIN_ARCHETYPE: Record<CeoDomainKey, aop.ArchetypeId> = {
  manufacturing: 'manufacturing_b2b',
  retail_fnb: 'trade_retail',
  wholesale: 'trade_retail',
  logistics: 'trade_retail',
  education: 'service_education',
  healthcare: 'service_education',
  b2b_services: 'project_agency',
  construction: 'project_agency',
};

const INDUSTRY_ARCHETYPE: Record<CeoIndustry, aop.ArchetypeId> = {
  manufacturing: 'manufacturing_b2b',
  retail_fnb: 'trade_retail',
  services: 'project_agency',
};

/** Maps a finer advisor domain onto the calculation engine's archetype. */
export function domainToArchetype(key: CeoDomainKey): aop.ArchetypeId {
  return DOMAIN_ARCHETYPE[key];
}

/** Maps one of the 3 stored industry buckets onto the calculation engine's archetype. */
export function industryToArchetype(industry: CeoIndustry): aop.ArchetypeId {
  return INDUSTRY_ARCHETYPE[industry] ?? INDUSTRY_ARCHETYPE.services;
}

/** Picks the domain from the profile text; name/description/extra text weigh 1, custom industry 5. */
export function resolveDomainProfile(
  company: Pick<CeoCompany, 'name' | 'industry'> & {
    description?: string;
    customIndustry?: string;
  },
  extraTexts: Array<string | undefined> = [],
): DomainProfile {
  const custom = foldVietnamese(company.customIndustry ?? '');
  const body = foldVietnamese(
    [company.name, company.description, ...extraTexts].filter(Boolean).join(' . '),
  );
  const fallback = FALLBACK_BY_INDUSTRY[company.industry] ?? FALLBACK_BY_INDUSTRY.services;
  let best: CeoDomainKey = fallback.key;
  let bestScore = fallback.bonus - 0.01;
  for (const key of CEO_DOMAIN_KEYS) {
    let score = countHits(custom, key) * 5 + countHits(body, key);
    if (key === 'education' && score < 2) {
      score = 0;
    }
    if (key === fallback.key) {
      score += fallback.bonus;
    }
    if (score > bestScore) {
      best = key;
      bestScore = score;
    }
  }
  return PROFILES[best];
}

export interface OwnerContext {
  namedCompetitors: string[];
  competitorCutPct?: string;
  arDelayText?: string;
  arDelayDays?: number;
  emptyReturnOrWastePct?: number;
  painSummary?: string;
}

const VERB_STOP =
  'đang|hay|thường|cùng|đều|luôn|giảm|chào|hạ|ép|giành|rất|thì|vì|nên|mà|khiến|cắt|bán|bắt|đã|sẽ|cũng|còn|liên tục|phá|kéo';

function splitNames(raw: string): string[] {
  return raw
    .split(/\s*(?:,|\/|&|\bvà\b|\bhoặc\b)\s*/u)
    .map((part) => part.replace(/^(?:là|gồm|như|có)\s+/iu, '').trim())
    .filter((part) => /^\p{Lu}/u.test(part) && part.split(/\s+/).length <= 5 && part.length <= 40);
}

/** Reads competitors, receivable delay, empty-return share and pain from what the owner wrote. */
export function extractOwnerContext(
  company: { description?: string },
  extraTexts: Array<string | undefined> = [],
): OwnerContext {
  const text = [company.description, ...extraTexts].filter(Boolean).join('. ');
  const ctx: OwnerContext = { namedCompetitors: [] };
  if (!text) {
    return ctx;
  }
  const names: string[] = [];
  const compRe = new RegExp(
    `[Đđ]ối thủ(?: chính| cạnh tranh| lớn)?(?:\\s+(?:là|gồm|như|có))?\\s+([^:;.\\n]+?)(?=\\s+(?:${VERB_STOP})(?:\\s|$)|[.;\\n]|$)`,
    'gu',
  );
  for (const match of text.matchAll(compRe)) {
    names.push(...splitNames(match[1]));
  }
  ctx.namedCompetitors = [...new Set(names)].slice(0, 4);
  const cut = text.match(/(?:giảm|hạ)[^.;\n%\d]{0,25}?(\d+(?:\s*[-–]\s*\d+)?)\s*%/u);
  if (cut) {
    ctx.competitorCutPct = cut[1].replace(/\s+/g, '');
  }
  const ar = text.match(
    /(?:trả chậm|công nợ|nợ quá hạn|giam vốn|giữ tiền)[^.;\n]{0,25}?(\d+(?:\s*[-–]\s*\d+)?)\s*ngày/iu,
  );
  if (ar) {
    ctx.arDelayText = ar[1].replace(/\s+/g, '');
    const nums = ar[1].match(/\d+/g)?.map(Number) ?? [];
    ctx.arDelayDays = nums.length ? Math.max(...nums) : undefined;
  }
  const empty = text.match(/xe\s+(?:chạy\s+)?(?:về\s+)?rỗng[^.;\n]{0,80}?(\d+)\s*%/iu);
  const waste = text.match(/(?:hao hụt|phế phẩm|lãng phí)[^.;\n]{0,40}?(\d+(?:[.,]\d+)?)\s*%/iu);
  const pct = empty?.[1] ?? waste?.[1];
  if (pct) {
    ctx.emptyReturnOrWastePct = Number(pct.replace(',', '.'));
  }
  const pain = text.match(
    /(?:nỗi đau(?: lớn nhất)? là|kẹt nhất là|vướng nhất là|khó nhất là|cộng với)\s+([^.;\n]{4,160})/iu,
  );
  if (pain) {
    ctx.painSummary = pain[1].trim();
  }
  return ctx;
}
