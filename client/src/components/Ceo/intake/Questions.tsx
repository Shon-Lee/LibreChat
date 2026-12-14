import { useState, useEffect, useRef } from 'react';
import { aop } from 'librechat-data-provider';
import { Shield, ArrowRight } from 'lucide-react';
import {
  AdvisorLabel,
  BrandButton,
  formatFactDisplay,
  formatFactValue,
  isComposing,
  isIndustryEstimate,
  sourceLabel,
  sourceTone,
} from './parts';
import { RANGE_SOURCE_PREFIX } from '../aop/evidence';
import { scaleHintsOf } from '../research/apply';
import { useResetGuard } from './ResetGuard';
import { useAopGraph } from '../aop';

type SummaryForm = Pick<
  aop.IntakeCompanyProfile,
  'name' | 'industry' | 'products' | 'channels' | 'customers' | 'location'
>;

const SUMMARY_FIELDS: Array<{ key: keyof SummaryForm; label: string }> = [
  { key: 'name', label: 'Tên gọi công ty hoặc cửa hàng' },
  { key: 'industry', label: 'Ngành nghề' },
  { key: 'products', label: 'Sản phẩm chính' },
  { key: 'channels', label: 'Kênh bán hàng' },
  { key: 'customers', label: 'Nhóm khách chính' },
  { key: 'location', label: 'Khu vực hoạt động' },
];

/** Order of the eight fact cards in the right rail (who, how big, then the money). */
const RAIL_ORDER: aop.FactKey[] = [
  'name',
  'staff',
  'volume',
  'revenue',
  'grossMargin',
  'fixedCost',
  'cash',
  'wc',
];

/** A story ends with its own full stop; the sentence it sits in goes on after a comma. */
const withoutEndMark = (text: string): string => text.trim().replace(/[\s.,;:!?…]+$/u, '');

const pickSummary = (p: aop.IntakeCompanyProfile): SummaryForm => ({
  name: p.name,
  industry: p.industry,
  products: p.products,
  channels: p.channels,
  customers: p.customers,
  location: p.location,
});

/** Screens 02..04: confirm the public summary, then ask only the missing facts one by one. */
export default function Questions() {
  const {
    intakeV2,
    setIntakeOpen,
    startNewIntakeReset,
    confirmIntakeSummary,
    updateIntakeSummaryProfile,
    applyIntakeSummaryFreeText,
    applyIntakeCorrection,
    answerIntakeQuestion,
    rewindIntakeQuestion,
    estimateMissingIntakeFacts,
    editIntakeFactInline,
    returnToStudioFromIntakeEditor,
    company,
    previousVersion,
    websiteRead,
  } = useAopGraph();
  const reset = useResetGuard({ companyName: company.name, intakeV2, previousVersion });

  const [summaryForm, setSummaryForm] = useState<SummaryForm | null>(null);
  const [summaryNotice, setSummaryNotice] = useState<string | null>(null);
  const [dockDraft, setDockDraft] = useState('');
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<aop.FactKey | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [editingError, setEditingError] = useState<string | null>(null);

  const p = intakeV2.profile;
  const doneCount = aop.countConfirmedArtifacts(intakeV2.artifacts);
  const missingKeys = aop.getMissingFactKeys(intakeV2.facts);
  const understood = aop.countUnderstoodFacts(intakeV2.facts);
  const activeKey = intakeV2.summaryConfirmed ? (missingKeys[0] ?? null) : null;
  const activeSpec = activeKey
    ? aop.getIntakeQuestionSpec(
        activeKey,
        p,
        intakeV2.facts,
        scaleHintsOf(company, intakeV2.facts, websiteRead?.meta),
      )
    : null;
  const formOpen = summaryForm !== null || p.unreachableUrl;
  const form = summaryForm ?? pickSummary(p);
  const canReturnToStudio = intakeV2.isUserSaved || doneCount > 0 || missingKeys.length === 0;

  const scrollRef = useRef<HTMLDivElement>(null);
  const answeredCount = intakeV2.answersLog.length;
  useEffect(() => {
    const el = scrollRef.current;
    if (el && intakeV2.summaryConfirmed) {
      el.scrollTop = el.scrollHeight;
    }
  }, [intakeV2.summaryConfirmed, answeredCount, activeKey]);

  const strippedNote =
    intakeV2.strippedCategories.length > 0
      ? ` Đã tự động lược bỏ: ${intakeV2.strippedCategories.join(', ')}.`
      : '';

  const saveSummary = () => {
    updateIntakeSummaryProfile({
      name: form.name.trim() || p.name,
      industry: form.industry.trim() || 'Hoạt động kinh doanh của doanh nghiệp',
      products: form.products.trim() || 'Sản phẩm và dịch vụ chính',
      channels: form.channels.trim() || 'Bán trực tiếp cho khách hàng',
      customers: form.customers.trim() || 'Khách hàng mục tiêu của công ty',
      location: form.location.trim() || 'Việt Nam',
    });
    setSummaryForm(null);
  };

  const submitDock = () => {
    const trimmed = dockDraft.trim();
    if (!trimmed) {
      return;
    }
    if (!intakeV2.summaryConfirmed) {
      setSummaryNotice(applyIntakeSummaryFreeText(trimmed));
      setSummaryForm(null);
      setDockDraft('');
      return;
    }
    const corrected = applyIntakeCorrection(trimmed);
    if (corrected) {
      setSummaryNotice(corrected);
      setDockDraft('');
      setQuestionError(null);
      return;
    }
    if (!activeKey) {
      return;
    }
    if (activeKey === 'name') {
      answerIntakeQuestion('name', trimmed, trimmed, false);
      setDockDraft('');
      setQuestionError(null);
      return;
    }
    const range = aop.parseFactRange(activeKey, trimmed, p);
    if (range) {
      answerIntakeQuestion(activeKey, (range.low + range.high) / 2, trimmed, false, trimmed);
      setDockDraft('');
      setQuestionError(null);
      return;
    }
    const value = aop.parseFactAnswer(activeKey, trimmed, p);
    if (value === null) {
      setQuestionError(
        'Chưa nhận ra con số cụ thể. Anh/chị hãy gõ một số không âm (ví dụ: 35,5, 80 triệu hoặc 0) hoặc bấm nút "Không rõ, ước theo ngành giúp".',
      );
      return;
    }
    const label = formatFactValue(activeKey, { ...intakeV2.facts[activeKey], value });
    answerIntakeQuestion(activeKey, value, label, false);
    setDockDraft('');
    setQuestionError(null);
  };

  const startEditing = (key: aop.FactKey) => {
    const value = intakeV2.facts[key].value;
    setEditingKey(key);
    setEditingError(null);
    setEditingDraft(
      value === null ? '' : typeof value === 'number' ? String(value).replace('.', ',') : value,
    );
  };

  const saveEditing = (key: aop.FactKey) => {
    if (key === 'name') {
      const nm = editingDraft.trim();
      if (!nm) {
        setEditingError('Vui lòng nhập tên doanh nghiệp.');
        return;
      }
      editIntakeFactInline('name', nm);
      setEditingKey(null);
      return;
    }
    const range = aop.parseFactRange(key, editingDraft, p);
    if (range) {
      const mid = (range.low + range.high) / 2;
      editIntakeFactInline(key, mid, `${RANGE_SOURCE_PREFIX}${editingDraft.trim()}`, range);
      setEditingKey(null);
      return;
    }
    const parsed = aop.parseFactAnswer(key, editingDraft, p);
    if (parsed === null) {
      setEditingError('Hãy nhập một con số hợp lệ từ 0 trở lên (ví dụ: 2,5 tỷ hoặc 80 triệu).');
      return;
    }
    editIntakeFactInline(key, parsed);
    setEditingKey(null);
  };

  const missingText =
    missingKeys.length === 0
      ? 'đã đủ thông tin cơ bản'
      : `còn thiếu: ${missingKeys.map((k) => aop.SHORT_FACT_NAMES[k]).join(', ')}`;

  return (
    <div className="ci-root" data-intake-stage="intake">
      <header className="ci-topbar" data-bordered="true">
        <div className="ci-topbar-left">
          <BrandButton onClick={() => reset.guard(startNewIntakeReset)} />
          <span className="ci-crumb-sep" aria-hidden="true">
            /
          </span>
          <span className="ci-crumb">{p.name}</span>
        </div>
        <div className="ci-topbar-right">
          {canReturnToStudio && (
            <button
              type="button"
              className="ci-btn ci-btn-primary ci-btn-sm"
              onClick={returnToStudioFromIntakeEditor}
            >
              Quay lại tài liệu đang xem
            </button>
          )}
          <button type="button" className="ci-ghost-link" onClick={() => setIntakeOpen(true)}>
            Nhập từ sổ sách có sẵn
          </button>
          <button
            type="button"
            className="ci-btn ci-btn-sm"
            onClick={() => reset.guard(startNewIntakeReset)}
          >
            + Công ty hoặc tệp mới
          </button>
        </div>
      </header>

      <div className="ci-intake-workspace">
        <section className="ci-chat-col" aria-label="Cuộc trò chuyện khởi tạo">
          <div className="ci-chat-scroll" ref={scrollRef}>
            <div className="ci-chat-stream">
              <div className="ci-msg-user">
                <span>{p.story ? `${p.sourceInput}, ${p.story}` : p.sourceInput}</span>
              </div>

              <div className="ci-msg-advisor">
                <AdvisorLabel text="Quân sư kế hoạch · Kiểm tra thông tin ban đầu" />
                <div className="ci-privacy-note">
                  <Shield size={16} aria-hidden="true" />
                  <span>
                    Chỉ dùng thông tin doanh nghiệp công khai. Tự động lược bỏ đủ 4 nhóm dữ liệu cá
                    nhân (tên cá nhân, số điện thoại, email cá nhân và hình ảnh cá nhân) trước khi
                    gửi phân tích.{strippedNote}
                  </span>
                </div>

                <div className="ci-summary-panel">
                  {p.unreachableUrl && (
                    <div className="ci-alert" data-tone="warn" role="alert">
                      Chưa đọc được nội dung công khai từ địa chỉ <strong>{p.sourceInput}</strong>.{' '}
                      {p.story
                        ? 'Em dựa vào những gì anh/chị đã kể; mục nào chưa biết em sẽ ước theo ngành và ghi rõ là số ước để anh/chị sửa sau. Anh/chị có thể bổ sung mô tả bên dưới hoặc bấm "Ước phần còn thiếu" để đi tiếp ngay.'
                        : 'Anh/chị kể vài dòng về công ty bên dưới (ngành, số người, doanh thu nếu nhớ); mục nào chưa biết em sẽ ước theo ngành và ghi rõ là số ước.'}
                    </div>
                  )}

                  {formOpen ? (
                    <div className="ci-summary-form">
                      {SUMMARY_FIELDS.map((field) => (
                        <label key={field.key} className="ci-field">
                          <span>{field.label}</span>
                          <input
                            type="text"
                            className="ci-input"
                            value={form[field.key]}
                            onChange={(e) => {
                              const next = e.target.value;
                              setSummaryForm((prev) => ({
                                ...(prev ?? pickSummary(p)),
                                [field.key]: next,
                              }));
                            }}
                          />
                        </label>
                      ))}
                      <div className="ci-form-actions">
                        {!p.unreachableUrl && (
                          <button
                            type="button"
                            className="ci-btn ci-btn-sm"
                            onClick={() => setSummaryForm(null)}
                          >
                            Hủy
                          </button>
                        )}
                        <button
                          type="button"
                          className="ci-btn ci-btn-primary ci-btn-sm"
                          onClick={saveSummary}
                        >
                          Lưu mô tả và hỏi tiếp phần số liệu
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="ci-summary-head">
                        <h2 className="ci-summary-title">
                          Qua thông tin từ{' '}
                          <span className="ci-num">{withoutEndMark(p.sourceInput)}</span>, em hiểu
                          về công ty anh/chị như sau:
                        </h2>
                        {p.isSimulatedWebsite && (
                          <span className="ci-pill" data-tone="warn">
                            Bản mẫu: mô phỏng đọc website công khai
                          </span>
                        )}
                      </div>
                      <div className="ci-summary-grid">
                        <span className="ci-summary-k">Ngành nghề</span>
                        <span className="ci-summary-v">{p.industry}</span>
                        <span className="ci-summary-k">Sản phẩm chính</span>
                        <span className="ci-summary-v">{p.products}</span>
                        <span className="ci-summary-k">Kênh bán</span>
                        <span className="ci-summary-v">{p.channels}</span>
                        <span className="ci-summary-k">Nhóm khách</span>
                        <span className="ci-summary-v">{p.customers}</span>
                        <span className="ci-summary-k">Khu vực</span>
                        <span className="ci-summary-v">{p.location}</span>
                      </div>

                      {summaryNotice && (
                        <div className="ci-alert" data-tone="good" role="status">
                          {summaryNotice}
                        </div>
                      )}

                      {intakeV2.summaryConfirmed ? (
                        <div className="ci-summary-done">
                          <span>Đã xác nhận mô tả hoạt động của {p.name}</span>
                          <button
                            type="button"
                            className="ci-text-link"
                            onClick={() => setSummaryForm(pickSummary(p))}
                          >
                            Sửa lại
                          </button>
                        </div>
                      ) : (
                        <div className="ci-summary-actions">
                          <button
                            type="button"
                            className="ci-btn ci-btn-primary"
                            onClick={confirmIntakeSummary}
                          >
                            Đúng
                          </button>
                          <button
                            type="button"
                            className="ci-btn"
                            onClick={() => setSummaryForm(pickSummary(p))}
                          >
                            Sửa lại
                          </button>
                          <span className="ci-summary-note ci-num">
                            Đã ghi nhận {understood}/8 thông tin có nguồn rõ ràng ở cột bên phải
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {intakeV2.summaryConfirmed &&
                intakeV2.answersLog.map((entry) => (
                  <div key={entry.key} className="ci-msg-user">
                    <span>
                      {entry.questionShort}: <strong>{entry.answer}</strong>
                    </span>
                    <button
                      type="button"
                      className="ci-bubble-btn"
                      aria-label={`Đổi câu trả lời ${entry.questionShort}`}
                      onClick={() => rewindIntakeQuestion(entry.key)}
                    >
                      Đổi
                    </button>
                  </div>
                ))}

              {activeKey && activeSpec && (
                <div className="ci-msg-advisor">
                  <AdvisorLabel
                    text={`Quân sư kế hoạch · Câu hỏi ${intakeV2.answersLog.length + 1}/${
                      intakeV2.answersLog.length + missingKeys.length
                    } (chỉ hỏi mục còn thiếu)`}
                  />
                  <div className="ci-question-box">
                    <span className="ci-question-step">
                      Mục đang hỏi: {intakeV2.facts[activeKey].label}
                    </span>
                    <p className="ci-question-explain">{activeSpec.explain}</p>
                    <h2 className="ci-question-title">{activeSpec.title}</h2>
                    <p className="ci-question-hint">{activeSpec.hint}</p>
                    {questionError && (
                      <div className="ci-alert" role="alert">
                        {questionError}
                      </div>
                    )}
                    <div
                      className="ci-chip-group"
                      role="group"
                      aria-label={`Gợi ý cho ${intakeV2.facts[activeKey].label}`}
                    >
                      {activeSpec.chips.map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          className="ci-chip-btn"
                          data-kind={chip.isEstimate ? 'estimate' : undefined}
                          onClick={() => {
                            setQuestionError(null);
                            answerIntakeQuestion(
                              activeKey,
                              chip.value,
                              chip.label,
                              Boolean(chip.isEstimate),
                              activeKey === 'name' || chip.isEstimate ? undefined : chip.label,
                            );
                          }}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                    <p className="ci-question-computes">{activeSpec.computes}</p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <form
            className="ci-chat-dock"
            onSubmit={(e) => {
              e.preventDefault();
              submitDock();
            }}
          >
            <div className="ci-chat-dock-inner">
              <label htmlFor="ci-intake-free-input" className="sr-only">
                Nhập đính chính hoặc câu trả lời
              </label>
              <input
                id="ci-intake-free-input"
                type="text"
                className="ci-input"
                placeholder={
                  !intakeV2.summaryConfirmed
                    ? 'Gõ đính chính bằng lời (ví dụ: Khu vực hoạt động là Đà Nẵng)...'
                    : (activeSpec?.placeholder ?? 'Gõ câu hỏi cho quân sư...')
                }
                value={dockDraft}
                onChange={(e) => {
                  setDockDraft(e.target.value);
                  setQuestionError(null);
                }}
              />
              <button type="submit" className="ci-btn ci-btn-primary">
                Gửi
              </button>
            </div>
          </form>
        </section>

        <aside className="ci-progress-rail" aria-label="Tiến độ 8 thông tin đầu vào">
          <div className="ci-rail-head">
            <div className="ci-rail-title">
              <strong className="ci-num">Đã hiểu {understood}/8</strong> · {missingText}
            </div>
            <div className="ci-rail-segs" aria-hidden="true">
              {RAIL_ORDER.map((key, idx) => (
                <span
                  key={key}
                  className="ci-rail-seg"
                  data-on={idx < understood ? 'true' : 'false'}
                />
              ))}
            </div>
          </div>

          <div className="ci-rail-list">
            {RAIL_ORDER.map((key) => {
              const entry = intakeV2.facts[key];
              const filled = entry.value !== null && entry.value !== '';
              const editLabel = !filled
                ? 'Điền luôn'
                : isIndustryEstimate(entry)
                  ? 'Nhập số thật'
                  : 'Sửa';
              if (editingKey === key) {
                return (
                  <div key={key} className="ci-fact-item" data-editing="true" data-fact-key={key}>
                    <div className="ci-fact-row">
                      <span className="ci-fact-label">
                        {entry.label}
                        {entry.unit ? ` (${entry.unit})` : ''}
                      </span>
                      <span className="ci-pill" data-tone="warn">
                        Đang sửa
                      </span>
                    </div>
                    <div className="ci-fact-edit">
                      <input
                        type="text"
                        inputMode={key === 'name' ? 'text' : 'decimal'}
                        className={key === 'name' ? 'ci-input' : 'ci-input ci-num'}
                        aria-label={`Sửa ${entry.label}`}
                        value={editingDraft}
                        onChange={(e) => {
                          setEditingDraft(e.target.value);
                          setEditingError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !isComposing(e)) {
                            e.preventDefault();
                            saveEditing(key);
                          }
                          if (e.key === 'Escape') {
                            setEditingKey(null);
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="ci-btn ci-btn-primary ci-btn-sm"
                        onClick={() => saveEditing(key)}
                      >
                        Lưu
                      </button>
                      <button
                        type="button"
                        className="ci-btn ci-btn-sm"
                        onClick={() => {
                          setEditingKey(null);
                          setEditingError(null);
                        }}
                      >
                        Hủy
                      </button>
                    </div>
                    {editingError && (
                      <span className="ci-fact-error" role="alert">
                        {editingError}
                      </span>
                    )}
                  </div>
                );
              }
              return (
                <div
                  key={key}
                  className="ci-fact-item"
                  data-filled={filled ? 'true' : 'false'}
                  data-fact-key={key}
                >
                  <div className="ci-fact-row">
                    <span className="ci-fact-label">{entry.label}</span>
                    {filled ? (
                      <span className="ci-pill" data-tone={sourceTone(entry.source)}>
                        {sourceLabel(entry.source)}
                      </span>
                    ) : (
                      <span className="ci-fact-missing">Còn thiếu</span>
                    )}
                  </div>
                  <div className="ci-fact-row">
                    <span className={key === 'name' ? 'ci-fact-value' : 'ci-fact-value ci-num'}>
                      {formatFactDisplay(key, entry)}
                    </span>
                    <button
                      type="button"
                      className="ci-btn ci-btn-xs"
                      aria-label={`${editLabel} ${entry.label}`}
                      onClick={() => startEditing(key)}
                    >
                      {editLabel}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="ci-rail-foot">
            <span className="ci-rail-foot-note">Bấm &quot;Sửa&quot; để đổi bất kỳ mục nào</span>
            {missingKeys.length === 0 ? (
              <button
                type="button"
                className="ci-btn ci-btn-primary ci-btn-sm"
                onClick={returnToStudioFromIntakeEditor}
              >
                <span>Bắt đầu dựng tài liệu</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            ) : understood >= 3 || Boolean(p.story) ? (
              <button
                type="button"
                className="ci-btn ci-btn-sm"
                onClick={() => {
                  setEditingKey(null);
                  estimateMissingIntakeFacts();
                }}
              >
                <span>Ước phần còn thiếu</span>
                <ArrowRight size={13} aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className="ci-text-link" onClick={() => setIntakeOpen(true)}>
                Có sẵn sổ sách?
              </button>
            )}
          </div>
        </aside>
      </div>
      {reset.dialog}
    </div>
  );
}
