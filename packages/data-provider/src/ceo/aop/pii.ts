import type { CompanyT } from './schema';
import type { AiAdviseRequest } from './ai';
import type {
  ArtifactId,
  FactEntry,
  FactKey,
  IntakeCompanyProfile,
  IntakeV2SessionState,
} from './intake';

export const ZERO_COMPANY_DRAFT_ID = '__cos_zero_company_draft__';

export function isZeroCompanyDraftId(id?: string | null): boolean {
  return !id || id === ZERO_COMPANY_DRAFT_ID;
}

const VN_SURNAMES =
  'Nguyễn|Trần|Lê|Phạm|Hoàng|Huỳnh|Phan|Vũ|Võ|Đặng|Bùi|Đỗ|Hồ|Ngô|Dương|Lý|Đinh|Đoàn|Lâm|Mai|Trịnh|Đào|Cao|Hà|Lưu|Lương|Tạ|Châu|Tô|Thái|Kiều|Quách|Từ|Vương|Tăng';
const VN_MIDDLES =
  'Văn|Thị|Hữu|Đức|Minh|Quốc|Thanh|Ngọc|Hoàng|Xuân|Thu|Anh|Tuấn|Quang|Công|Đình|Trọng|Bá|Gia|Bảo|Khánh|Phương|Thùy|Mỹ|Kim|Hồng|Nhật|Duy|Hải|Thành|Tiến|Mạnh|Việt|Nam|Tấn|Phúc|Khắc|Sỹ|Đăng|Bích|Diệu|Tuyết|Lan|Thảo|Lê|Nguyễn|Trần|Phạm';
const ENTITY_OR_PLACE_PREFIX_RE =
  /(?:công\s*ty|cty|tnhh|cổ\s*phần|doanh\s*nghiệp|cửa\s*hàng|nhà\s*hàng|khách\s*sạn|xưởng|nhà\s*máy|trung\s*tâm|học\s*viện|trường|phòng\s*khám|nhà\s*thuốc|bệnh\s*viện|tiệm|quán|chuỗi|tập\s*đoàn|thương\s*hiệu|đại\s*lý|cơ\s*sở|hợp\s*tác\s*xã|đường|phố|ngõ|hẻm|phường|xã|quận|huyện|tỉnh|thành\s*phố|tp\.?)\s*$/iu;

const STANDALONE_VN_FULLNAME_RE = new RegExp(
  String.raw`(?<![\p{L}\p{N}])(?!Hồ\s+Chí\s+Minh(?![\p{L}]))(?:${VN_SURNAMES})\s+(?:${VN_MIDDLES})(?:\s+\p{Lu}\p{Ll}+){1,2}(?![\p{L}\p{N}])`,
  'gu',
);

const ROLE_WITHOUT_COLON_NAME_RE =
  /(?<![\p{L}\p{N}])(?:[Tt]ôi\s+là|[Mm]ình\s+là|[Ee]m\s+là|[Tt]ên\s+tôi\s+là|[Tt]ên\s+là|[Gg]ặp|[Nn]hắn\s+cho|[Gg]ửi\s+cho|[Pp]hụ\s+trách\s+bởi|[Đđ]iều\s+hành\s+bởi|[Ss]áng\s+lập\s+bởi|[Ff]ounder|[Cc]o-founder|CEO|CFO|[Tt]ổng\s+giám\s+đốc|[Pp]hó\s+giám\s+đốc|[Gg]iám\s+đốc|[Cc]hủ\s+tịch|[Kk]ế\s+toán\s+trưởng)(?:\s+là)?\s+(?!(?:Công|Cửa|Xưởng|Trung|Nhà|Phòng|Tập|Chuỗi|Hợp|Doanh|Trường|Học|Tiệm|Quán|Bệnh|Thương|Chi|Văn\s+phòng|Ban|Bộ|Sở)(?![\p{L}]))(\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+){1,3})(?![\p{L}\p{N}])/gu;

const ALL_ARTIFACT_IDS: readonly ArtifactId[] = [
  'today',
  'growth',
  'leaks',
  'data-chat',
  'sheet-1',
  'sheet-2',
  'sheet-3',
  'sheet-4',
  'sheet-5',
  'sheet-6',
  'sheet-7',
];

/**
 * Lược bỏ đủ 4 nhóm dữ liệu cá nhân (hình ảnh cá nhân, email cá nhân, số điện thoại, tên cá nhân)
 * trước khi gửi văn bản sang dịch vụ phân tích hoặc lưu hồ sơ.
 */
export function stripPersonalInfo(raw: string): { cleaned: string; strippedCategories: string[] } {
  let text = String(raw || '');
  const cats: string[] = [];

  const imgTagRe =
    /<img\b[^>]*>|!\[[^\]]*\]\([^)]+\)|data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=\s]+|\bhttps?:\/\/\S+\.(?:jpg|jpeg|png|webp|gif|heic|avif)(?:\?\S*)?|\b[\w-]+\.(?:jpg|jpeg|png|webp|gif|heic|avif)\b/gi;
  if (imgTagRe.test(text)) {
    cats.push('hình ảnh cá nhân');
    text = text.replace(imgTagRe, '[đã lược ảnh cá nhân]');
  }

  const emailRe = /(?:mailto:)?[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
  if (emailRe.test(text)) {
    cats.push('email cá nhân');
    text = text.replace(emailRe, '[đã lược email]');
  }

  const phoneRe =
    /(?:\b(?:sđt|điện thoại|hotline|di động|zalo|tel|phone|mobile)\s*[:.-]?\s*[\d\s.+()-]{7,})|(?<![\d.,])(?:\+84|84|0)(?:[\s.-]*\d){8,10}(?!\d)/gi;
  if (phoneRe.test(text)) {
    cats.push('số điện thoại');
    text = text.replace(phoneRe, '[đã lược số điện thoại]');
  }

  const labeledNameRe =
    /(?<![\p{L}\p{N}])(?:chủ sở hữu|người đại diện|đại diện pháp luật|tổng giám đốc|phó giám đốc|giám đốc|chủ tịch|kế toán trưởng|quản lý|người liên hệ|liên hệ|họ và tên|họ tên|chủ quán|chủ xưởng|chủ tiệm|founder|co-founder|ceo|cfo)\s*:\s*(?:\[[^\]]+\]|"[^"]+"|'[^']+'|[^,;\n.<]+)/giu;
  const honorificNameRe =
    /(?<![\p{L}\p{N}/])(?:[Ll]iên\s+hệ\s+)?(?:[Aa]nh|[Cc]hị|[Ôô]ng|[Bb]à)(?!\s*\/)\s+(?!(?:chị|em|ấy|ta|nhà|mình)(?![\p{L}]))\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+){0,3}(?![\p{L}\p{N}])/gu;

  let hadName = false;
  if (labeledNameRe.test(text)) {
    hadName = true;
    text = text.replace(labeledNameRe, '[đã lược tên cá nhân]');
  }
  if (honorificNameRe.test(text)) {
    hadName = true;
    text = text.replace(honorificNameRe, '[đã lược tên cá nhân]');
  }
  ROLE_WITHOUT_COLON_NAME_RE.lastIndex = 0;
  if (ROLE_WITHOUT_COLON_NAME_RE.test(text)) {
    hadName = true;
    ROLE_WITHOUT_COLON_NAME_RE.lastIndex = 0;
    text = text.replace(ROLE_WITHOUT_COLON_NAME_RE, '[đã lược tên cá nhân]');
  }
  STANDALONE_VN_FULLNAME_RE.lastIndex = 0;
  text = text.replace(STANDALONE_VN_FULLNAME_RE, (matched, offset: number, whole: string) => {
    const before = whole.slice(Math.max(0, offset - 36), offset);
    if (ENTITY_OR_PLACE_PREFIX_RE.test(before)) {
      return matched;
    }
    hadName = true;
    return '[đã lược tên cá nhân]';
  });
  if (hadName) {
    cats.push('tên cá nhân');
  }

  return { cleaned: text.replace(/\s{2,}/g, ' ').trim(), strippedCategories: cats };
}

/**
 * Lược dữ liệu cá nhân ngay tại điểm vào của yêu cầu hỏi đáp /aop/advise trước khi chuyển tới
 * bộ trả lời theo mẫu hoặc dịch vụ AI.
 */
export function sanitizeAiAdviseRequest(req: AiAdviseRequest): AiAdviseRequest {
  return {
    question: stripPersonalInfo(req.question).cleaned || '[đã lược dữ liệu cá nhân]',
    context: {
      numbers: req.context.numbers,
      trace: req.context.trace.map((line) => stripPersonalInfo(line).cleaned),
      sources: req.context.sources.map((line) => stripPersonalInfo(line).cleaned),
    },
  };
}

/**
 * Lược dữ liệu cá nhân ngay tại điểm vào của thân yêu cầu /aop/advise (bao gồm cả hỏi đáp một lượt
 * lẫn luồng chat tự do `stream: true` mang `history` và `facts`) trước khi đi vào `chatPost` hay `adviseGrounded`.
 */
export function sanitizeAdviseBody(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }
  const body = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...body };
  if (typeof body.question === 'string' && body.question.trim()) {
    out.question = stripPersonalInfo(body.question).cleaned || '[đã lược dữ liệu cá nhân]';
  }
  if (Array.isArray(body.history)) {
    out.history = body.history.map((turn) =>
      turn && typeof turn === 'object' && typeof (turn as { text?: unknown }).text === 'string'
        ? {
            ...(turn as Record<string, unknown>),
            text: stripPersonalInfo((turn as { text: string }).text).cleaned,
          }
        : turn,
    );
  }
  if (Array.isArray(body.facts)) {
    out.facts = body.facts.map((item) =>
      typeof item === 'string' && item.trim()
        ? stripPersonalInfo(item).cleaned || '[đã lược dữ liệu cá nhân]'
        : item,
    );
  }
  return out;
}

/**
 * Lược dữ liệu cá nhân trên toàn bộ trạng thái phiên cửa vào trò chuyện và các lượt trao đổi
 * trước khi ghi xuống trình duyệt hoặc cơ sở dữ liệu máy chủ.
 */
export function sanitizeIntakeV2Session(session: IntakeV2SessionState): IntakeV2SessionState {
  const seenCats = new Set<string>(session.strippedCategories);
  const cleanField = (val: string): string => {
    const res = stripPersonalInfo(val);
    res.strippedCategories.forEach((c) => seenCats.add(c));
    return res.cleaned;
  };
  const nextProfile: IntakeCompanyProfile = {
    ...session.profile,
    sourceInput: cleanField(session.profile.sourceInput),
    ...(session.profile.story !== undefined ? { story: cleanField(session.profile.story) } : {}),
    name: cleanField(session.profile.name) || session.profile.name,
    industry: cleanField(session.profile.industry),
    products: cleanField(session.profile.products),
    channels: cleanField(session.profile.channels),
    customers: cleanField(session.profile.customers),
    location: cleanField(session.profile.location),
  };
  const rawFactName = session.facts.name.value;
  const nextFacts: Record<FactKey, FactEntry> =
    typeof rawFactName === 'string'
      ? {
          ...session.facts,
          name: {
            ...session.facts.name,
            value: cleanField(rawFactName) || rawFactName,
          },
        }
      : session.facts;
  const nextAnswers = session.answersLog.map((item) => ({
    ...item,
    answer: cleanField(item.answer),
  }));
  const nextTurns = session.studioTurns.map((turn) => ({
    ...turn,
    text: cleanField(turn.text),
  }));
  const nextArtifacts = { ...session.artifacts };
  for (const id of ALL_ARTIFACT_IDS) {
    const cur = nextArtifacts[id];
    if (cur.answeredQuestion !== undefined) {
      nextArtifacts[id] = {
        ...cur,
        answeredQuestion: cleanField(cur.answeredQuestion),
      };
    }
  }
  return {
    ...session,
    strippedCategories: [...seenCats],
    profile: nextProfile,
    facts: nextFacts,
    answersLog: nextAnswers,
    studioTurns: nextTurns,
    artifacts: nextArtifacts,
  };
}

/**
 * Lược dữ liệu cá nhân trên bộ nhớ công ty (quyết định, ghi chú, đầu việc, ghi đè) trước khi lưu.
 */
export function sanitizeCompanyPii(company: CompanyT): CompanyT {
  const cleanNonEmpty = (val: string, fallback: string): string =>
    stripPersonalInfo(val).cleaned || fallback;
  return {
    ...company,
    name: cleanNonEmpty(company.name, company.name),
    memory: {
      overrides: company.memory.overrides.map((ov) => ({
        ...ov,
        ...(ov.reason ? { reason: stripPersonalInfo(ov.reason).cleaned } : {}),
      })),
      decisions: company.memory.decisions.map((d) => ({
        ...d,
        text: cleanNonEmpty(d.text, '[đã lược dữ liệu cá nhân]'),
      })),
      notes: company.memory.notes.map((n) => ({
        ...n,
        text: cleanNonEmpty(n.text, '[đã lược dữ liệu cá nhân]'),
      })),
      tasks: company.memory.tasks.map((t) => ({
        ...t,
        title: cleanNonEmpty(t.title, '[đã lược dữ liệu cá nhân]'),
        assignee: cleanNonEmpty(t.assignee, 'Phụ trách bộ phận'),
      })),
    },
    ...(company.signedAopSnapshot
      ? {
          signedAopSnapshot: {
            ...company.signedAopSnapshot,
            signedBy: cleanNonEmpty(company.signedAopSnapshot.signedBy, 'Ban điều hành'),
          },
        }
      : {}),
    ...(company.signedAopHistory
      ? {
          signedAopHistory: company.signedAopHistory.map((snap) => ({
            ...snap,
            signedBy: cleanNonEmpty(snap.signedBy, 'Ban điều hành'),
          })),
        }
      : {}),
  };
}
