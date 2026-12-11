import { useState } from 'react';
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

type TextItem = 'industry' | 'products' | 'customers' | 'channels' | 'location';
type Item = TextItem | 'staff' | 'revenue';

const TEXT_QUESTION: Record<TextItem, { label: string; ask: string }> = {
  industry: { label: 'Ngành', ask: 'Công ty anh/chị làm ngành gì?' },
  products: { label: 'Sản phẩm', ask: 'Công ty bán những sản phẩm hoặc dịch vụ chính nào?' },
  customers: { label: 'Khách hàng', ask: 'Khách hàng chính của công ty là ai?' },
  channels: { label: 'Kênh bán', ask: 'Công ty bán qua những kênh nào?' },
  location: { label: 'Địa bàn', ask: 'Công ty hoạt động chủ yếu ở đâu?' },
};

const isTextItem = (id: Item): id is TextItem => id in TEXT_QUESTION;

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

  const textItem = (id: TextItem) => ({
    id,
    label: TEXT_QUESTION[id].label,
    value: profile[id] || 'Chưa rõ',
    origin: profileOrigin(intakeV2, id),
    quotes: meta ? quotesFor(meta, EVIDENCE_FIELDS[id]) : [],
  });

  const staffQuotes = meta
    ? Array.from(
        new Set([...(hint ? [hint.quote] : []), ...quotesFor(meta, EVIDENCE_FIELDS.staff)]),
      ).slice(0, 2)
    : [];
  const items: Array<{
    id: Item;
    label: string;
    value: string;
    origin: Origin;
    quotes: string[];
  }> = [
    textItem('industry'),
    ...(meta
      ? [textItem('products'), textItem('customers'), textItem('channels'), textItem('location')]
      : []),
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
            <span className="ci-pill" data-tone={TONE[item.origin]}>
              {originLabel(item.origin)}
            </span>
            <button
              type="button"
              className="ci-link-btn"
              aria-label={`Sửa ${item.label.toLowerCase()}`}
              aria-expanded={editing === item.id}
              onClick={() => {
                setTextDraft(isTextItem(item.id) ? profile[item.id] : '');
                setEditing(editing === item.id ? null : item.id);
              }}
            >
              Sửa
            </button>
            {showQuotes(item.origin) && item.quotes.length > 0 && (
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
