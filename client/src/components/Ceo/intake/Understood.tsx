import { useState } from 'react';
import { aop } from 'librechat-data-provider';
import type { Origin } from '../aop/evidence';
import {
  EVIDENCE_FIELDS,
  quotesFor,
  scaleText,
  staffHint,
  readByModel,
  quickReadWhy,
  pagesReadText,
  pagesReadTitle,
} from '../aop/ai';
import { ORIGIN_LABEL, factOrigin, profileOrigin } from '../aop/evidence';
import { approxValue, formatFactValue } from './parts';
import { useAopGraph } from '../aop';
import { FactAsk } from './FactAsk';

type TextItem = 'name' | 'industry' | 'products' | 'customers' | 'channels' | 'location';
type Item = TextItem | 'staff' | 'revenue';

const TEXT_QUESTION: Record<
  TextItem,
  { label: string; ask: string; placeholder: string; chips?: readonly string[] }
> = {
  name: {
    label: 'Tên công ty',
    ask: 'Công ty hoặc cửa hàng của anh/chị tên là gì?',
    placeholder: 'Ví dụ: Cơ khí Minh Hùng, Nhà thuốc An Khang...',
  },
  industry: {
    label: 'Ngành',
    ask: 'Công ty anh/chị làm ngành gì?',
    placeholder: 'Ví dụ: Gia công cơ khí, Bán lẻ thực phẩm, Đào tạo ngoại ngữ...',
    chips: [
      'Bán lẻ và ăn uống',
      'Xưởng sản xuất, gia công',
      'Dịch vụ và tư vấn',
      'Giáo dục, đào tạo',
      'Vận tải, kho vận, logistics',
      'Bán buôn, phân phối',
    ],
  },
  products: {
    label: 'Sản phẩm',
    ask: 'Công ty bán những sản phẩm hoặc dịch vụ chính nào?',
    placeholder: 'Ví dụ: Thùng giấy carton, khóa học giao tiếp, thực phẩm đông lạnh...',
  },
  customers: {
    label: 'Khách hàng',
    ask: 'Khách hàng chính của công ty là ai?',
    placeholder: 'Ví dụ: Nhà máy xuất khẩu, khách lẻ gia đình, tiệm tạp hóa...',
  },
  channels: {
    label: 'Kênh bán',
    ask: 'Công ty bán qua những kênh nào?',
    placeholder: 'Ví dụ: Bán trực tiếp tại cửa hàng, đại lý tỉnh, sàn thương mại điện tử...',
  },
  location: {
    label: 'Địa bàn',
    ask: 'Công ty hoạt động chủ yếu ở đâu?',
    placeholder: 'Ví dụ: TP.HCM, Hà Nội, Bình Dương, Đà Nẵng...',
    chips: ['TP.HCM', 'Hà Nội', 'Bình Dương', 'Đà Nẵng', 'Nhiều tỉnh thành'],
  },
};

const isTextItem = (id: Item): id is TextItem => id in TEXT_QUESTION;

const isMissingField = (profile: aop.IntakeCompanyProfile, id: TextItem): boolean => {
  switch (id) {
    case 'name':
      return aop.isMissingIntakeName(profile.name);
    case 'industry':
      return aop.isMissingIntakeIndustry(profile.industry);
    case 'location':
      return aop.isMissingIntakeLocation(profile.location);
    case 'products':
      return aop.isMissingIntakeProducts(profile.products);
    default:
      return !profile[id]?.trim();
  }
};

/** Read by the model from the site: still marked as read, never as the owner's own figure. */
const AI_WEBSITE_LABEL = 'từ website (AI đọc)';

const TONE: Record<Origin, 'good' | 'warn'> = {
  owner: 'good',
  range: 'good',
  research: 'good',
  file: 'good',
  website: 'warn',
  story: 'warn',
  industry: 'warn',
};

/**
 * What the app understood about the company, with where each part came from and a way to fix it.
 * It stands in for the confirm step the owner no longer has to pass: a guess stays marked a guess.
 */
export default function Understood() {
  const { intakeV2, editIntakeProfile, websiteRead } = useAopGraph();
  const [editing, setEditing] = useState<Item | null>(null);
  const [textDraft, setTextDraft] = useState('');
  const [missingDraft, setMissingDraft] = useState('');
  const [skippedBasics, setSkippedBasics] = useState<readonly TextItem[]>([]);
  const { profile, facts } = intakeV2;
  const meta = websiteRead?.meta ?? null;
  const hint = staffHint(meta);

  const factText = (key: 'staff' | 'revenue'): string => {
    const entry = facts[key];
    if (typeof entry.value !== 'number') {
      return 'Chưa có';
    }
    const origin = factOrigin(entry);
    if (key === 'staff' && origin === 'website' && hint) {
      return scaleText(hint);
    }
    return origin === 'owner' || origin === 'file' || origin === 'research'
      ? formatFactValue(key, entry)
      : `khoảng ${approxValue(entry.value, entry.unit)}`;
  };

  const originLabel = (origin: Origin): string =>
    origin === 'website' && readByModel(meta) ? AI_WEBSITE_LABEL : ORIGIN_LABEL[origin];

  const textItem = (id: TextItem) => {
    const missing = isMissingField(profile, id);
    return {
      id,
      label: TEXT_QUESTION[id].label,
      value: missing ? 'Chưa rõ' : profile[id] || 'Chưa rõ',
      missing,
      origin: profileOrigin(intakeV2, id),
      quotes: meta ? quotesFor(meta, id === 'name' ? ['name'] : EVIDENCE_FIELDS[id]) : [],
    };
  };

  const staffQuotes = meta
    ? Array.from(
        new Set([...(hint ? [hint.quote] : []), ...quotesFor(meta, EVIDENCE_FIELDS.staff)]),
      ).slice(0, 2)
    : [];
  const items: Array<{
    id: Item;
    label: string;
    value: string;
    missing?: boolean;
    origin: Origin;
    quotes: string[];
  }> = [
    ...(isMissingField(profile, 'name') ? [textItem('name')] : []),
    textItem('industry'),
    textItem('products'),
    ...(meta ? [textItem('customers'), textItem('channels')] : []),
    textItem('location'),
    {
      id: 'staff',
      label: meta ? 'Quy mô' : 'Số người',
      value: factText('staff'),
      origin: factOrigin(facts.staff),
      quotes: factOrigin(facts.staff) === 'website' ? staffQuotes : [],
    },
    {
      id: 'revenue',
      label: 'Doanh thu năm trước',
      value: factText('revenue'),
      origin: factOrigin(facts.revenue),
      quotes: [],
    },
  ];

  const BASIC_ORDER: readonly TextItem[] = ['name', 'industry', 'location', 'products'];
  const nextMissingBasic =
    editing === null
      ? (BASIC_ORDER.find((f) => isMissingField(profile, f) && !skippedBasics.includes(f)) ?? null)
      : null;
  const missingSpec = nextMissingBasic ? TEXT_QUESTION[nextMissingBasic] : null;

  const showQuotes = (origin: Origin): boolean => origin === 'website';

  return (
    <section className="ci-understood" aria-labelledby="ci-understood-title">
      <h2 id="ci-understood-title" className="ci-understood-title">
        App đang hiểu về {profile.name || 'công ty'}
      </h2>
      {meta && (
        <p
          className="ci-understood-pages"
          title={readByModel(meta) ? pagesReadTitle(meta) : undefined}
        >
          {readByModel(meta)
            ? `Đã đọc ${pagesReadText(meta) || 'trang chủ'} của ${websiteRead?.host}${meta.cached ? ' (lần đọc trong 7 ngày qua)' : ''}. Không lấy số tiền nào từ trang.`
            : `Đã đọc ${websiteRead?.host} bằng bộ đọc nhanh vì ${quickReadWhy(meta)}; chỉ có ý chính, anh/chị sửa chỗ chưa đúng.`}
        </p>
      )}
      <ul className="ci-understood-list">
        {items.map((item) => (
          <li key={item.id} className="ci-understood-item" data-item={item.id}>
            <span className="ci-understood-label">{item.label}</span>
            <span className="ci-understood-value">{item.value}</span>
            <span className="ci-pill" data-tone={item.missing ? 'warn' : TONE[item.origin]}>
              {item.missing ? 'chưa rõ' : originLabel(item.origin)}
            </span>
            <button
              type="button"
              className="ci-link-btn"
              aria-label={`Sửa ${item.label.toLowerCase()}`}
              aria-expanded={editing === item.id}
              onClick={() => {
                setTextDraft(isTextItem(item.id) && !item.missing ? profile[item.id] : '');
                setEditing(editing === item.id ? null : item.id);
              }}
            >
              Sửa
            </button>
            {!item.missing && showQuotes(item.origin) && item.quotes.length > 0 && (
              <details className="ci-evidence">
                <summary>Căn cứ trên trang</summary>
                {item.quotes.map((quote) => (
                  <q key={quote} className="ci-evidence-quote">
                    {quote}
                  </q>
                ))}
              </details>
            )}
          </li>
        ))}
      </ul>

      {nextMissingBasic && missingSpec && (
        <form
          className="ci-ask"
          data-missing-basic={nextMissingBasic}
          onSubmit={(e) => {
            e.preventDefault();
            if (!missingDraft.trim()) {
              return;
            }
            editIntakeProfile(nextMissingBasic, missingDraft);
            setMissingDraft('');
          }}
        >
          <span className="ci-question-step">Bổ sung thông tin còn thiếu</span>
          <label htmlFor={`ci-missing-${nextMissingBasic}`} className="ci-ask-q">
            {missingSpec.ask}
          </label>
          {missingSpec.chips && missingSpec.chips.length > 0 && (
            <div
              className="ci-chip-group"
              role="group"
              aria-label={`Chọn nhanh thông tin còn thiếu: ${missingSpec.label}`}
            >
              {missingSpec.chips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="ci-chip-btn"
                  onClick={() => {
                    editIntakeProfile(nextMissingBasic, chip);
                    setMissingDraft('');
                  }}
                >
                  {chip}
                </button>
              ))}
            </div>
          )}
          <div className="ci-ask-row">
            <input
              id={`ci-missing-${nextMissingBasic}`}
              type="text"
              className="ci-input"
              placeholder={missingSpec.placeholder}
              value={missingDraft}
              onChange={(e) => setMissingDraft(e.target.value)}
            />
            <button
              type="submit"
              className="ci-btn ci-btn-primary ci-btn-sm"
              disabled={!missingDraft.trim()}
            >
              Ghi nhận
            </button>
            <button
              type="button"
              className="ci-btn ci-btn-sm"
              onClick={() => {
                setSkippedBasics((prev) => [...prev, nextMissingBasic]);
                setMissingDraft('');
              }}
            >
              Để sau
            </button>
          </div>
        </form>
      )}

      {editing && isTextItem(editing) && (
        <form
          className="ci-ask"
          onSubmit={(e) => {
            e.preventDefault();
            editIntakeProfile(editing, textDraft);
            setEditing(null);
          }}
        >
          <label htmlFor={`ci-understood-${editing}`} className="ci-ask-q">
            {TEXT_QUESTION[editing].ask}
          </label>
          <div className="ci-ask-row">
            <input
              id={`ci-understood-${editing}`}
              type="text"
              className="ci-input"
              placeholder={TEXT_QUESTION[editing].placeholder}
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
            />
            <button
              type="submit"
              className="ci-btn ci-btn-primary ci-btn-sm"
              disabled={!textDraft.trim()}
            >
              Lưu
            </button>
          </div>
          <button type="button" className="ci-link-btn" onClick={() => setEditing(null)}>
            Giữ như cũ
          </button>
        </form>
      )}
      {(editing === 'staff' || editing === 'revenue') && (
        <FactAsk
          focusOnMount
          factKey={editing}
          onDone={() => setEditing(null)}
          cancelLabel="Giữ như cũ"
          onCancel={() => setEditing(null)}
        />
      )}
    </section>
  );
}
