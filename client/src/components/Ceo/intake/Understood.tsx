import { useState } from 'react';
import type { Origin } from '../aop/evidence';
import { ORIGIN_LABEL, factOrigin, profileOrigin } from '../aop/evidence';
import { approxValue, formatFactValue } from './parts';
import { useAopGraph } from '../aop';
import { FactAsk } from './FactAsk';

type Item = 'industry' | 'staff' | 'revenue';

const TONE: Record<Origin, 'good' | 'warn'> = {
  owner: 'good',
  range: 'good',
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
  const { intakeV2, editIntakeProfile } = useAopGraph();
  const [editing, setEditing] = useState<Item | null>(null);
  const [industryDraft, setIndustryDraft] = useState('');
  const { profile, facts } = intakeV2;

  const factText = (key: 'staff' | 'revenue'): string => {
    const entry = facts[key];
    if (typeof entry.value !== 'number') {
      return 'Chưa có';
    }
    const origin = factOrigin(entry);
    return origin === 'owner' || origin === 'file'
      ? formatFactValue(key, entry)
      : `khoảng ${approxValue(entry.value, entry.unit)}`;
  };

  const items: Array<{ id: Item; label: string; value: string; origin: Origin }> = [
    {
      id: 'industry',
      label: 'Ngành',
      value: profile.industry || 'Chưa rõ',
      origin: profileOrigin(intakeV2, 'industry'),
    },
    { id: 'staff', label: 'Số người', value: factText('staff'), origin: factOrigin(facts.staff) },
    {
      id: 'revenue',
      label: 'Doanh thu năm trước',
      value: factText('revenue'),
      origin: factOrigin(facts.revenue),
    },
  ];

  return (
    <section className="ci-understood" aria-labelledby="ci-understood-title">
      <h2 id="ci-understood-title" className="ci-understood-title">
        App đang hiểu về {profile.name || 'công ty'}
      </h2>
      <ul className="ci-understood-list">
        {items.map((item) => (
          <li key={item.id} className="ci-understood-item" data-item={item.id}>
            <span className="ci-understood-label">{item.label}</span>
            <span className="ci-understood-value">{item.value}</span>
            <span className="ci-pill" data-tone={TONE[item.origin]}>
              {ORIGIN_LABEL[item.origin]}
            </span>
            <button
              type="button"
              className="ci-link-btn"
              aria-label={`Sửa ${item.label.toLowerCase()}`}
              aria-expanded={editing === item.id}
              onClick={() => {
                setIndustryDraft(item.id === 'industry' ? profile.industry : '');
                setEditing(editing === item.id ? null : item.id);
              }}
            >
              Sửa
            </button>
          </li>
        ))}
      </ul>

      {editing === 'industry' && (
        <form
          className="ci-ask"
          onSubmit={(e) => {
            e.preventDefault();
            editIntakeProfile('industry', industryDraft);
            setEditing(null);
          }}
        >
          <label htmlFor="ci-understood-industry" className="ci-ask-q">
            Công ty anh/chị làm ngành gì?
          </label>
          <div className="ci-ask-row">
            <input
              id="ci-understood-industry"
              type="text"
              className="ci-input"
              value={industryDraft}
              onChange={(e) => setIndustryDraft(e.target.value)}
            />
            <button
              type="submit"
              className="ci-btn ci-btn-primary ci-btn-sm"
              disabled={!industryDraft.trim()}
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
