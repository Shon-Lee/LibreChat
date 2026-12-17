import { useState } from 'react';
import { CheckCircle2, Download, Plus, Unlock, BookmarkCheck } from 'lucide-react';
import { aop } from 'librechat-data-provider';
import { buildTasksMarkdown } from './companyBridge';
import { formatNodeValue, useAopGraph } from './GraphProvider';

const TASK_STATUS_LABELS: Record<'open' | 'accepted' | 'done', string> = {
  open: 'Mới giao',
  accepted: 'Đã nhận',
  done: 'Hoàn tất',
};

export function triggerTextDownload(
  filename: string,
  content: string,
  mime = 'text/plain;charset=utf-8',
): void {
  if (typeof window === 'undefined' || typeof Blob === 'undefined') {
    return;
  }
  const blob = new Blob([content], { type: mime });
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function ChallengeBox() {
  const {
    company,
    adapter,
    result,
    clearNodeOverride,
    addTask,
    updateTaskDue,
    cycleTaskStatus,
    recordDecision,
    inspectNode,
  } = useAopGraph();

  const [taskTitle, setTaskTitle] = useState('');
  const [assignee, setAssignee] = useState(adapter.departments[0] ?? '');
  const [due, setDue] = useState(() => aop.fmtDateVN(company.asOf));
  const [dueError, setDueError] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingDue, setEditingDue] = useState('');
  const [editingDueError, setEditingDueError] = useState<string | null>(null);
  const [decisionInput, setDecisionInput] = useState('');

  const handleExportMd = () => {
    const md = buildTasksMarkdown(company);
    triggerTextDownload(`giao-viec-${company.fiscalYear}.md`, md, 'text/markdown;charset=utf-8');
  };

  return (
    <section className="aop-card" aria-label="Ghi nhớ số đã chốt và giao việc">
      <div className="aop-card-hd">
        <span className="aop-card-title">Ghi nhớ số đã chốt và giao việc cho bộ phận</span>
        <button type="button" className="aop-btn" onClick={handleExportMd}>
          <Download size={13} aria-hidden="true" />
          <span>Tải phiếu giao việc</span>
        </button>
      </div>

      <div className="aop-card-body">
        {company.memory.overrides.length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <strong style={{ fontSize: 12 }}>Số của anh/chị đang khóa:</strong>
            {company.memory.overrides.map((ov) => {
              const spec = result.specs[ov.nodeId];
              return (
                <span key={ov.nodeId} className="aop-badge" data-tone="ceo">
                  <button
                    type="button"
                    style={{
                      border: 0,
                      background: 'transparent',
                      color: 'inherit',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                    onClick={() => inspectNode(ov.nodeId)}
                  >
                    {spec?.label ?? ov.nodeId}: {formatNodeValue(ov.value, spec?.unit ?? '')}
                  </button>
                  <button
                    type="button"
                    aria-label={`Bỏ khóa ${spec?.label ?? 'chỉ tiêu đã chọn'}`}
                    style={{
                      border: 0,
                      background: 'transparent',
                      color: 'inherit',
                      cursor: 'pointer',
                      display: 'inline-flex',
                    }}
                    onClick={() => clearNodeOverride(ov.nodeId)}
                  >
                    <Unlock size={12} aria-hidden="true" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        <div className="aop-grid-2">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 'var(--t-xs)' }}>Giao việc cho bộ phận</strong>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                type="text"
                className="aop-input"
                style={{ flex: '1 1 200px' }}
                aria-label="Tên đầu việc cần chốt"
                placeholder="Nhập đầu việc cụ thể cần chốt…"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
              />
              <select
                className="aop-input"
                aria-label="Phòng ban nhận việc"
                value={assignee || adapter.departments[0]}
                onChange={(e) => setAssignee(e.target.value)}
              >
                {adapter.departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
              <input
                type="text"
                className="aop-input"
                style={{ width: 112 }}
                placeholder="ngày/tháng/năm"
                aria-label="Hạn hoàn thành"
                value={due}
                onChange={(e) => {
                  setDue(e.target.value);
                  setDueError(null);
                }}
              />
              <button
                type="button"
                className="aop-btn"
                data-variant="primary"
                onClick={() => {
                  if (!taskTitle.trim()) {
                    return;
                  }
                  const validDate = aop.parseValidDateVN(due);
                  if (!validDate) {
                    setDueError(
                      'Vui lòng nhập hạn hoàn thành đủ ngày/tháng/năm (ví dụ 30/11/2026).',
                    );
                    return;
                  }
                  setDueError(null);
                  addTask({
                    title: taskTitle,
                    assignee: assignee || adapter.departments[0],
                    due: validDate,
                  });
                  setDue(validDate);
                  setTaskTitle('');
                }}
              >
                <Plus size={13} aria-hidden="true" />
                <span>Giao việc</span>
              </button>
            </div>
            {dueError && (
              <span role="alert" style={{ fontSize: 11.5, color: 'var(--aop-bad)' }}>
                {dueError}
              </span>
            )}

            {company.memory.tasks.length === 0 ? (
              <span style={{ fontSize: 12, color: 'var(--aop-muted)' }}>
                Chưa có đầu việc nào. Bấm vào bất kỳ con số nào hoặc nhập ở trên để giao việc.
              </span>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {company.memory.tasks.map((task) => {
                  const validTaskDue = aop.parseValidDateVN(task.due);
                  const isEditingThis = editingTaskId === task.id;
                  return (
                    <div
                      key={task.id}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        padding: '6px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--aop-border)',
                        fontSize: 12,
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
                        <div>
                          <strong>{task.assignee}:</strong> {task.title}{' '}
                          <small
                            style={{ color: validTaskDue ? 'var(--aop-muted)' : 'var(--aop-bad)' }}
                          >
                            {validTaskDue ? `(hạn ${validTaskDue})` : '(Chưa có hạn hợp lệ)'}
                          </small>
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            className="aop-btn"
                            style={{ padding: '2px 8px', fontSize: 11.5 }}
                            aria-label={`Sửa hạn cho ${task.title}`}
                            onClick={() => {
                              setEditingTaskId(task.id);
                              setEditingDue(validTaskDue ?? aop.fmtDateVN(company.asOf));
                              setEditingDueError(null);
                            }}
                          >
                            Sửa hạn
                          </button>
                          <button
                            type="button"
                            className="aop-badge"
                            data-tone={
                              task.status === 'done'
                                ? 'good'
                                : task.status === 'accepted'
                                  ? 'brand'
                                  : 'warn'
                            }
                            style={{ cursor: 'pointer' }}
                            onClick={() => cycleTaskStatus(task.id)}
                          >
                            <CheckCircle2 size={12} aria-hidden="true" />
                            <span>{TASK_STATUS_LABELS[task.status]}</span>
                          </button>
                        </div>
                      </div>
                      {isEditingThis && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap',
                          }}
                        >
                          <input
                            type="text"
                            className="aop-input"
                            style={{ width: 120, padding: '3px 8px' }}
                            placeholder="ngày/tháng/năm"
                            aria-label={`Hạn mới cho ${task.title}`}
                            value={editingDue}
                            onChange={(e) => {
                              setEditingDue(e.target.value);
                              setEditingDueError(null);
                            }}
                          />
                          <button
                            type="button"
                            className="aop-btn"
                            data-variant="primary"
                            style={{ padding: '3px 10px', fontSize: 11.5 }}
                            onClick={() => {
                              const ok = updateTaskDue(task.id, editingDue);
                              if (!ok) {
                                setEditingDueError(
                                  'Vui lòng nhập hạn hoàn thành đủ ngày/tháng/năm (ví dụ 30/11/2026).',
                                );
                                return;
                              }
                              setEditingTaskId(null);
                              setEditingDueError(null);
                            }}
                          >
                            Lưu hạn
                          </button>
                          <button
                            type="button"
                            className="aop-btn"
                            style={{ padding: '3px 10px', fontSize: 11.5 }}
                            onClick={() => {
                              setEditingTaskId(null);
                              setEditingDueError(null);
                            }}
                          >
                            Hủy
                          </button>
                          {editingDueError && (
                            <span role="alert" style={{ fontSize: 11.5, color: 'var(--aop-bad)' }}>
                              {editingDueError}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 'var(--t-xs)' }}>Ghi chú quyết định đã chốt</strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="aop-input"
                style={{ flex: 1 }}
                aria-label="Nội dung ghi chú quyết định"
                placeholder="Ghi lại quyết định kèm bối cảnh số liệu hiện tại…"
                value={decisionInput}
                onChange={(e) => setDecisionInput(e.target.value)}
              />
              <button
                type="button"
                className="aop-btn"
                onClick={() => {
                  if (decisionInput.trim()) {
                    recordDecision(decisionInput);
                    setDecisionInput('');
                  }
                }}
              >
                <BookmarkCheck size={13} aria-hidden="true" />
                <span>Lưu quyết định</span>
              </button>
            </div>
            {company.memory.decisions.length === 0 ? (
              <span style={{ fontSize: 12, color: 'var(--aop-muted)' }}>
                Mỗi quyết định được lưu kèm mốc ngày và doanh thu, lãi ròng lúc chốt.
              </span>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {company.memory.decisions.slice(0, 4).map((dec) => (
                  <div
                    key={dec.id}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 8,
                      background: 'var(--aop-subtle)',
                      border: '1px solid var(--aop-border)',
                      fontSize: 12,
                    }}
                  >
                    <div>{dec.text}</div>
                    <small style={{ color: 'var(--aop-muted)' }}>
                      Lưu ngày {aop.fmtDateVN(dec.at)}
                    </small>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
