import { useState } from 'react';
import { aop } from 'librechat-data-provider';
import { Check, ArrowRight } from 'lucide-react';
import { greetingFor } from './parts';
import { useAopGraph } from '../aop';

const SCENARIO_LABEL: Record<aop.ScenarioId, string> = {
  conservative: 'Thận trọng',
  base: 'Chuẩn',
  stretch: 'Bứt phá',
  custom: 'Của tôi',
};

const QUICK_OPEN_LIMIT = 6;

const REOPEN_CHIPS: Array<{ id: aop.ArtifactId; label: string }> = [
  { id: 'today', label: 'Mở lại: Hôm nay & 5 ngưỡng' },
  { id: 'leaks', label: 'Mở lại: Rò rỉ lợi nhuận' },
  { id: 'sheet-6', label: 'Mở lại: 6. Tiền mặt và lãi lỗ' },
];

/** Screen 08: the saved set of 11 documents, four headline numbers and one place to ask. */
export default function Returning() {
  const {
    company,
    result,
    scenarioId,
    intakeV2,
    setIntakeOpen,
    selectStudioArtifact,
    sendStudioChatMessage,
  } = useAopGraph();
  const [draft, setDraft] = useState('');
  const [showAll, setShowAll] = useState(false);

  const doneCount = aop.countConfirmedArtifacts(intakeV2.artifacts);
  const violations = result.get('thr.violations');
  const thresholdTotal = company.thresholds.length;
  const total = aop.TOTAL_ARTIFACTS;
  const doneText =
    doneCount === total
      ? `Thanh bên trái giữ trọn bộ ${total}/${total} tài liệu đã chốt (4 góc nhìn điều hành và 7 bảng kế hoạch năm).`
      : `Thanh bên trái có đủ ${total} tài liệu (4 góc nhìn điều hành và 7 bảng kế hoạch năm), ${
          doneCount > 0 ? `${doneCount} đã chốt` : 'chưa chốt tài liệu nào'
        }.`;
  const quickOpen = showAll
    ? aop.ARTIFACT_CATALOG
    : aop.ARTIFACT_CATALOG.slice(0, QUICK_OPEN_LIMIT);

  return (
    <div className="ci-root" data-intake-stage="returning">
      <main className="ci-returning-stage">
        <div className="ci-returning-inner">
          <div className="ci-returning-head">
            <div>
              <h1>
                {greetingFor(new Date())}, {company.name}
              </h1>
              <p>
                {doneText} Bấm bất kỳ mục nào để mở cạnh cuộc trò chuyện, hoặc hỏi thẳng quân sư bên
                dưới.
              </p>
            </div>
            {intakeV2.isUserSaved ? (
              <span className="ci-pill" data-tone="good">
                Đã lưu {doneCount}/{aop.TOTAL_ARTIFACTS} tài liệu · {intakeV2.savedAt}
              </span>
            ) : (
              <span className="ci-pill" data-tone="warn">
                Phiên mẫu minh họa
              </span>
            )}
          </div>

          <div className="ci-kpi-grid">
            <div className="ci-kpi">
              <span className="ci-kpi-lbl">Doanh thu dự kiến {company.fiscalYear}</span>
              <span className="ci-kpi-val ci-num">{aop.fmtMoney(result.get('pl.revenue'))}</span>
              <span className="ci-kpi-sub">Đồng nhất trên cả {aop.TOTAL_ARTIFACTS} tài liệu</span>
            </div>
            <div className="ci-kpi">
              <span className="ci-kpi-lbl">Lãi ròng sau thuế</span>
              <span className="ci-kpi-val ci-num">{aop.fmtMoney(result.get('pl.net'))}</span>
              <span className="ci-kpi-sub">Kịch bản: {SCENARIO_LABEL[scenarioId]}</span>
            </div>
            <div className="ci-kpi">
              <span className="ci-kpi-lbl">Tiền mặt đủ chi thấp nhất</span>
              <span className="ci-kpi-val ci-num">
                {aop.fmtMonths(result.get('cash.minRunwayMonths'))}
              </span>
              <span className="ci-kpi-sub">
                Cuối năm còn {aop.fmtMoney(result.get('cash.end'))}
              </span>
            </div>
            <div className="ci-kpi">
              <span className="ci-kpi-lbl">Trạng thái ngưỡng an toàn</span>
              <span className="ci-kpi-val ci-num" data-tone={violations === 0 ? 'good' : 'bad'}>
                {violations === 0
                  ? `${thresholdTotal}/${thresholdTotal} đạt`
                  : `${violations} vi phạm`}
              </span>
              <span className="ci-kpi-sub">Số liệu đến {aop.fmtDateVN(company.asOf)}</span>
            </div>
          </div>

          <form
            className="ci-ask-card"
            onSubmit={(e) => {
              e.preventDefault();
              const text = draft.trim();
              if (text) {
                sendStudioChatMessage(text);
                setDraft('');
                return;
              }
              selectStudioArtifact(intakeV2.activeArtifactId);
            }}
          >
            <label htmlFor="ci-returning-input" className="sr-only">
              Hỏi quân sư hoặc yêu cầu mở một tài liệu
            </label>
            <div className="ci-ask-row">
              <input
                id="ci-returning-input"
                type="text"
                className="ci-input"
                placeholder="Hỏi quân sư, nhắn đổi một giả định (vd: thu tiền 45 ngày), hoặc chọn tài liệu ở thanh bên trái..."
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button type="submit" className="ci-btn ci-btn-primary">
                <span>Hỏi quân sư</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
            <div className="ci-chip-group">
              {REOPEN_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className="ci-chip-btn"
                  onClick={() => selectStudioArtifact(chip.id)}
                >
                  {chip.label}
                </button>
              ))}
              <button type="button" className="ci-chip-btn" onClick={() => setIntakeOpen(true)}>
                Nạp thêm sổ thực tế tháng mới
              </button>
            </div>
          </form>

          <section className="ci-list-card" aria-label="Mở nhanh tài liệu">
            <div className="ci-list-hd">
              <span>Mở nhanh tài liệu (hoặc chọn trực tiếp ở thanh bên trái)</span>
              <span className="ci-pill ci-num">
                {doneCount}/{aop.TOTAL_ARTIFACTS} đã chốt
              </span>
            </div>
            {quickOpen.map((meta) => {
              const st = intakeV2.artifacts[meta.id];
              return (
                <div key={meta.id} className="ci-list-row">
                  <span className="ci-list-row-main">
                    <span>{meta.fullTitle}</span>
                    {st.status === 'confirmed' ? (
                      <span className="ci-pill ci-num" data-tone="good">
                        <Check size={12} aria-hidden="true" />
                        <span>{st.confirmedAt ?? intakeV2.savedAt}</span>
                      </span>
                    ) : (
                      <span className="ci-pill">Chưa chốt</span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="ci-btn ci-btn-sm"
                    aria-label={`Mở cạnh chat: ${meta.fullTitle}`}
                    onClick={() => selectStudioArtifact(meta.id)}
                  >
                    <span>Mở cạnh chat</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </div>
              );
            })}
            {aop.ARTIFACT_CATALOG.length > QUICK_OPEN_LIMIT && (
              <div className="ci-list-row">
                <button
                  type="button"
                  className="ci-text-link"
                  aria-expanded={showAll}
                  onClick={() => setShowAll((v) => !v)}
                >
                  {showAll ? 'Thu gọn' : `Xem tất cả ${aop.ARTIFACT_CATALOG.length} tài liệu`}
                </button>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
