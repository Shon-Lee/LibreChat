import { useState } from 'react';
import { aop } from 'librechat-data-provider';
import { Check, ArrowRight } from 'lucide-react';
import { thresholdWords } from '../aop/companyBridge';
import { greetingFor } from './parts';
import { useAopGraph } from '../aop';

const SCENARIO_LABEL: Record<aop.ScenarioId, string> = {
  conservative: 'Thận trọng',
  base: 'Chuẩn',
  stretch: 'Bứt phá',
  custom: 'Của tôi',
};

/** Shortcut chips; the first names the company's real number of thresholds. */
const reopenChips = (company: Parameters<typeof thresholdWords>[0]) => [
  { id: 'today' as const, label: `Mở lại: Hôm nay & ${thresholdWords(company)}` },
  { id: 'leaks' as const, label: 'Mở lại: Rò rỉ lợi nhuận' },
  { id: 'sheet-6' as const, label: 'Mở lại: 6. Tiền mặt và lãi lỗ' },
];

/** The opening line: the full set when every document is confirmed, otherwise how many of them are. */
export function savedSetText(doneCount: number, total: number): string {
  const kinds = '4 góc nhìn điều hành và 7 bảng kế hoạch năm';
  if (doneCount >= total) {
    return `Thanh bên trái giữ trọn bộ ${total}/${total} tài liệu đã chốt (${kinds}).`;
  }
  return `Thanh bên trái có đủ ${total} tài liệu (${kinds}), đã chốt ${doneCount}/${total}.`;
}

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
    isSamplePreview,
    exitSamplePreview,
  } = useAopGraph();
  const [draft, setDraft] = useState('');

  const doneCount = aop.countConfirmedArtifacts(intakeV2.artifacts);
  const violations = result.get('thr.violations');
  const thresholdTotal = company.thresholds.length;
  const doneText = savedSetText(doneCount, aop.TOTAL_ARTIFACTS);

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
            {intakeV2.isUserSaved && !isSamplePreview ? (
              <span className="ci-pill" data-tone="good">
                Đã lưu {doneCount}/{aop.TOTAL_ARTIFACTS} tài liệu · {intakeV2.savedAt}
              </span>
            ) : (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="ci-pill" data-tone="warn">
                  Phiên mẫu minh họa
                </span>
                {isSamplePreview && (
                  <button type="button" className="ci-btn ci-btn-sm" onClick={exitSamplePreview}>
                    Thoát xem mẫu
                  </button>
                )}
              </div>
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
                {aop.fmtRunway(result.get('cash.minRunwayMonths'))}
              </span>
              <span className="ci-kpi-sub">
                {result.get('cash.end') < 0
                  ? `Cuối năm thiếu ${aop.fmtMoney(-result.get('cash.end'))}`
                  : `Cuối năm còn ${aop.fmtMoney(result.get('cash.end'))}`}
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
              {reopenChips(company).map((chip) => (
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
            {aop.ARTIFACT_CATALOG.map((meta) => {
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
          </section>
        </div>
      </main>
    </div>
  );
}
