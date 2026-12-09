import { useMemo, useState } from 'react';
import { Upload, SlidersHorizontal, MessageSquare } from 'lucide-react';
import { aop } from 'librechat-data-provider';
import { useAopGraph } from '../aop';

const GOALSEEK_SHOCK = 0.12;
const GOALSEEK_SCOPE = { startM: 4, endM: 6 };

/**
 * The goal-seek question in the company's own words. The studio chat parser reads it back:
 * "tăng 12%", "quý 2", "bao nhiêu ngày" and "tối thiểu X tháng" must stay in the text.
 */
export function goalSeekQuestion(company: aop.CompanyT, targetText: string): string | null {
  if (!company.assumptions.some((a) => a.id === 'dso_days')) {
    return null;
  }
  const input = company.assumptions.find((a) => a.id === 'input_cost_delta');
  const lead = input
    ? `Nếu ${input.label.charAt(0).toLowerCase()}${input.label.slice(1)} ${aop.fmtNumber(GOALSEEK_SHOCK * 100, 0)}% trong quý 2`
    : 'Với giá vốn như hiện tại';
  return `${lead}, công ty thu tiền chậm nhất sau bao nhiêu ngày mà vẫn đủ tiền chi tối thiểu ${targetText} tháng?`;
}

export default function DataChatArtifactView() {
  const {
    company,
    scenarioId,
    explanations,
    intakeV2,
    setIntakeOpen,
    openIntakeEditorFromStudio,
    sendStudioChatMessage,
    toggleGoalSeekCard,
  } = useAopGraph();

  const cashThr = company.thresholds.find(
    (t) => t.id === 't1' || t.nodeId === 'cash.minRunwayMonths',
  );
  const liveTargetMonths = cashThr ? cashThr.limit : 2.0;
  const liveTargetText = aop.fmtNumber(liveTargetMonths, 1);
  const question = goalSeekQuestion(company, liveTargetText);
  const [draft, setDraft] = useState(() => question ?? '');
  const showGoalSeek = intakeV2.showGoalSeekCard;
  const goalSeekSummary = useMemo(
    () =>
      showGoalSeek
        ? aop.solveDsoGoalSeekText(company, scenarioId, GOALSEEK_SHOCK, null, GOALSEEK_SCOPE)
        : '',
    [showGoalSeek, company, scenarioId],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section className="aop-card" aria-label="Trao đổi với quân sư và nạp số liệu">
        <div className="aop-card-hd">
          <div>
            <span className="aop-card-title">
              Trao đổi với quân sư và nạp số liệu ({company.name})
            </span>
            <div style={{ fontSize: 12, color: 'var(--aop-muted)', marginTop: 2 }}>
              Hỏi trực tiếp bằng tiếng Việt, sửa 8 thông tin gốc hoặc tải thêm tệp Excel, CSV, sổ
              MISA để cập nhật kế hoạch năm
            </div>
          </div>
          <div className="aop-bar-group">
            <button type="button" className="aop-btn" onClick={openIntakeEditorFromStudio}>
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>Sửa 8 thông tin gốc</span>
            </button>
            <button
              type="button"
              className="aop-btn"
              data-variant="primary"
              onClick={() => setIntakeOpen(true)}
            >
              <Upload size={13} aria-hidden="true" />
              <span>Nạp dữ liệu (5 phút)</span>
            </button>
          </div>
        </div>

        <div className="aop-card-body">
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              background: 'var(--aop-subtle)',
              border: '1px solid var(--aop-border)',
              fontSize: 12.6,
            }}
          >
            <strong>Tóm tắt nhanh tình hình hiện tại:</strong>
            <ul
              style={{
                margin: '6px 0 0',
                paddingLeft: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              {explanations.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
          </div>

          <form
            style={{ display: 'flex', gap: 8, alignItems: 'center' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.trim()) {
                return;
              }
              sendStudioChatMessage(draft);
            }}
          >
            <input
              type="text"
              className="aop-input"
              aria-label="Nhập câu hỏi phân tích hoặc dò ngược cho quân sư"
              placeholder="Hỏi quân sư bằng tiếng Việt về số liệu của công ty"
              style={{ flex: 1, padding: '9px 12px', fontSize: 12.8 }}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" className="aop-btn" data-variant="primary">
              <MessageSquare size={13} aria-hidden="true" />
              <span>Gửi câu hỏi</span>
            </button>
          </form>

          {showGoalSeek ? (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 10,
                background: '#f4f9ff',
                border: '1px solid #bfdbfe',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <strong style={{ fontSize: 12.8 }}>
                  Bài toán dò ngược hạn thu tiền theo ngưỡng tiền mặt đang đặt (&gt;={' '}
                  {liveTargetText} tháng):
                </strong>
                <button type="button" className="aop-btn" onClick={toggleGoalSeekCard}>
                  Ẩn bài dò ngược
                </button>
              </div>
              {question && (
                <div style={{ fontSize: 12.3, color: 'var(--aop-ink-2)' }}>
                  Câu hỏi kiểm tra: <em>&ldquo;{question}&rdquo;</em>
                </div>
              )}
              <div style={{ fontSize: 12.8, fontWeight: 600 }}>
                Kết quả tính trực tiếp: {goalSeekSummary}
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '9px 12px',
                borderRadius: 8,
                border: '1px dashed var(--aop-border)',
                fontSize: 12.3,
                color: 'var(--aop-muted)',
              }}
            >
              <span>
                Đang mở chế độ tóm tắt dữ liệu ở trạng thái hiện tại (đã ẩn khung dò ngược tự động).
              </span>
              <button type="button" className="aop-btn" onClick={toggleGoalSeekCard}>
                Bật bài dò ngược giá đầu vào +12%
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="aop-card" aria-label="Nguồn dữ liệu đầu vào đang dùng">
        <div className="aop-card-hd">
          <span className="aop-card-title">
            Nguồn dữ liệu đầu vào đang dùng cho cả {aop.TOTAL_ARTIFACTS} tài liệu
          </span>
        </div>
        <div className="aop-card-body">
          <div className="aop-table-wrap">
            <table className="aop-table" aria-label="Bảng 8 thông tin đầu vào">
              <thead>
                <tr>
                  <th className="al-l">Thông tin đầu vào</th>
                  <th>Giá trị đang áp dụng</th>
                  <th className="al-l">Nguồn ghi nhận</th>
                </tr>
              </thead>
              <tbody>
                {aop.QUESTION_ORDER.map((k) => {
                  const f = intakeV2.facts[k];
                  const numVal = typeof f.value === 'number' ? f.value : 0;
                  const valStr =
                    f.value === null || f.value === ''
                      ? 'Theo mẫu khởi tạo'
                      : k === 'name'
                        ? String(f.value)
                        : k === 'staff'
                          ? `${aop.fmtNumber(numVal, 0)} ${f.unit}`
                          : `${aop.fmtNumber(numVal, numVal !== 0 && Math.abs(numVal) < 1 ? 2 : 1)}${
                              f.unit === '%' ? '%' : ` ${f.unit}`
                            }`;
                  const isEst =
                    f.source.includes('Ước') ||
                    f.source.includes('mẫu') ||
                    f.source.includes('Mô phỏng');
                  return (
                    <tr key={k}>
                      <td className="al-l">
                        <strong>{f.label}</strong>
                      </td>
                      <td>{valStr}</td>
                      <td className="al-l">
                        <span className="aop-badge" data-tone={isEst ? 'warn' : 'good'}>
                          {f.source || 'Đã ghi nhận'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
