import { useEffect, useState } from 'react';
import { X, Unlock, Lock, Crosshair, ClipboardList } from 'lucide-react';
import { aop } from 'librechat-data-provider';
import { formatNodeValue, useAopGraph } from './GraphProvider';

const SOURCE_LABELS: Record<string, string> = {
  import: 'Đã nạp từ dữ liệu doanh nghiệp',
  ceo: 'Số do anh/chị tự đặt',
  preset: 'Dữ liệu mẫu khởi tạo',
  derived: 'Tự tính từ các số liệu liên quan',
};

function humanUnitText(unit: string): string {
  switch (unit) {
    case 'dong':
    case 'đồng':
      return 'đồng';
    case 'ratio':
    case '%':
      return '%';
    case 'month':
    case 'months':
    case 'tháng':
      return 'tháng';
    case 'day':
    case 'ngày':
      return 'ngày';
    case 'count':
    case 'unit':
      return 'số lượng';
    case 'x':
      return 'lần';
    case 'flag':
      return 'có hoặc không';
    default:
      return unit || 'số';
  }
}

export default function NodeInspectorDrawer() {
  const {
    company,
    adapter,
    scenarioId,
    result,
    batches,
    inspectedNodeId,
    inspectNode,
    setNodeOverride,
    clearNodeOverride,
    updateAssumption,
    addTask,
  } = useAopGraph();

  const spec = inspectedNodeId && result.has(inspectedNodeId) ? result.specs[inspectedNodeId] : null;
  const currentValue = inspectedNodeId && result.has(inspectedNodeId) ? result.get(inspectedNodeId) : 0;

  const [overrideInput, setOverrideInput] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalVar, setGoalVar] = useState('');
  const [goalOutcome, setGoalOutcome] = useState<aop.GoalSeekResult | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');

  useEffect(() => {
    if (!inspectedNodeId || !result.has(inspectedNodeId)) {
      return;
    }
    const rawVal = result.get(inspectedNodeId);
    const curUnit = result.specs[inspectedNodeId]?.unit ?? '';
    const isPct = curUnit === 'ratio' || curUnit === '%';
    const displayVal = isPct ? String(Math.round(rawVal * 10000) / 100) : String(rawVal);
    setOverrideInput(displayVal);
    setOverrideReason('');
    setGoalTarget(displayVal);
    setGoalVar(company.assumptions[0]?.id ?? '');
    setGoalOutcome(null);
    setTaskTitle('');
    setTaskAssignee(adapter.departments[0] ?? '');
  }, [inspectedNodeId, result, company.assumptions, adapter.departments]);

  if (!inspectedNodeId || !spec) {
    return null;
  }

  const unit = spec.unit;
  const isPercentUnit = unit === 'ratio' || unit === '%';
  const unitDisplay = humanUnitText(unit);
  const tier = result.tiers[inspectedNodeId] ?? 0;
  const overrideEntry = company.memory.overrides.find((o) => o.nodeId === inspectedNodeId);
  const nodeProv = result.provenance[inspectedNodeId];
  const matchedBatch = nodeProv?.batchId ? batches.find((b) => b.id === nodeProv.batchId) : undefined;

  let provenanceLabel = SOURCE_LABELS.derived;
  if (overrideEntry || nodeProv?.source === 'ceo') {
    provenanceLabel = `Số của anh/chị (khóa bởi ${overrideEntry?.by ?? nodeProv?.lockedBy ?? 'CEO'})`;
  } else if (nodeProv?.source === 'import') {
    provenanceLabel = matchedBatch
      ? `Đã nạp từ lô dữ liệu: ${matchedBatch.sourceName}`
      : SOURCE_LABELS.import;
  } else if (nodeProv?.source === 'preset') {
    provenanceLabel = SOURCE_LABELS.preset;
  }

  const runGoalSeek = () => {
    const rawTarget = Number(goalTarget);
    if (!Number.isFinite(rawTarget) || !goalVar) {
      return;
    }
    const targetNum = isPercentUnit ? rawTarget / 100 : rawTarget;
    const res = aop.goalSeek(company, {
      nodeId: inspectedNodeId,
      target: targetNum,
      variable: goalVar,
      opts: { scenarioId },
      tolerance: unit === 'dong' ? 1_000_000 : isPercentUnit ? 0.0005 : 0.01,
    });
    setGoalOutcome(res);
  };

  const goalVarSpec = company.assumptions.find((a) => a.id === goalVar);

  return (
    <div
      className="aop-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Chi tiết chỉ tiêu ${spec.label}`}
      onClick={() => inspectNode(null)}
    >
      <aside className="aop-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="aop-card-hd">
          <div>
            <div className="aop-card-title">{spec.label}</div>
            <small style={{ color: 'var(--aop-muted)' }}>
              Cách tính và nguồn của con số này
            </small>
          </div>
          <button
            type="button"
            className="aop-btn"
            onClick={() => inspectNode(null)}
            aria-label="Đóng ngăn chi tiết"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="aop-card-body" style={{ overflowY: 'auto', flex: 1 }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 800 }}>
              {formatNodeValue(currentValue, unit)}
            </div>
            <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="aop-badge" data-tone={overrideEntry ? 'ceo' : 'brand'}>
                Nguồn: {provenanceLabel}
              </span>
              {result.modified.includes(inspectedNodeId) && (
                <span className="aop-badge" data-tone="warn">
                  Đang chịu ảnh hưởng từ tình huống rủi ro hoặc cơ hội đã bật
                </span>
              )}
            </div>
            {overrideEntry?.reason && (
              <p style={{ fontSize: 12, color: 'var(--aop-muted)', marginTop: 6 }}>
                Ghi chú khi chốt số: {overrideEntry.reason}
              </p>
            )}
          </div>

          <section className="aop-card">
            <div className="aop-card-hd">
              <span className="aop-card-title">Con số này được tính từ ({spec.deps.length})</span>
            </div>
            <div className="aop-card-body">
              {spec.deps.length === 0 ? (
                <span style={{ fontSize: 12, color: 'var(--aop-muted)' }}>
                  Đây là con số đầu vào gốc, anh/chị có thể tự chỉnh trực tiếp bên dưới.
                </span>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {spec.deps.map((depId) => {
                    const depSpec = result.specs[depId];
                    const depVal = result.get(depId);
                    return (
                      <button
                        key={depId}
                        type="button"
                        className="aop-btn"
                        style={{ justifyContent: 'space-between', width: '100%' }}
                        onClick={() => inspectNode(depId)}
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {depSpec?.label ?? depId}
                        </span>
                        <strong>{formatNodeValue(depVal, depSpec?.unit ?? '')}</strong>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {aop.isEditableNodeId(company, inspectedNodeId) ? (
            <section className="aop-card">
              <div className="aop-card-hd">
                <span className="aop-card-title">Tự đặt con số của anh/chị</span>
                {overrideEntry && (
                  <button
                    type="button"
                    className="aop-btn"
                    onClick={() => clearNodeOverride(inspectedNodeId)}
                  >
                    <Unlock size={13} aria-hidden="true" />
                    <span>Trả về cách tính tự động</span>
                  </button>
                )}
              </div>
              <div className="aop-card-body">
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  Nhập con số muốn chốt ({unitDisplay})
                </label>
                <input
                  type="number"
                  className="aop-input"
                  aria-label="Giá trị ghi đè"
                  value={overrideInput}
                  onChange={(e) => setOverrideInput(e.target.value)}
                />
                <input
                  type="text"
                  className="aop-input"
                  placeholder="Lý do điều chỉnh (tùy chọn)"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                />
                <button
                  type="button"
                  className="aop-btn"
                  data-variant="ceo"
                  onClick={() => {
                    const parsed = Number(overrideInput);
                    if (Number.isFinite(parsed)) {
                      setNodeOverride(
                        inspectedNodeId,
                        isPercentUnit ? parsed / 100 : parsed,
                        overrideReason,
                      );
                    }
                  }}
                >
                  <Lock size={13} aria-hidden="true" />
                  <span>Lưu thành số của anh/chị</span>
                </button>
              </div>
            </section>
          ) : (
            <section className="aop-card">
              <div className="aop-card-hd">
                <span className="aop-card-title">Giữ các bảng số liệu luôn khớp nhau</span>
              </div>
              <div className="aop-card-body">
                <span style={{ fontSize: 12, color: 'var(--aop-muted)' }}>
                  Đây là chỉ tiêu cộng gộp từ các con số phía trước. Để đạt mức mong muốn mà các bảng hàng bán, công suất và tiền mặt 12 tháng vẫn khớp nhau, hãy dùng mục Tính ngược để đạt mục tiêu bên dưới hoặc bấm vào từng số đầu vào để chỉnh.
                </span>
              </div>
            </section>
          )}

          {tier >= 1 && company.assumptions.length > 0 && (
            <section className="aop-card">
              <div className="aop-card-hd">
                <span className="aop-card-title">Tính ngược để đạt mục tiêu</span>
              </div>
              <div className="aop-card-body">
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>
                  Mức mong muốn cho {spec.label} ({unitDisplay})
                </label>
                <input
                  type="number"
                  className="aop-input"
                  aria-label="Mục tiêu cần đạt"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                />
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Giả định muốn điều chỉnh</label>
                <select
                  className="aop-input"
                  aria-label="Chọn giả định tìm ngược"
                  value={goalVar}
                  onChange={(e) => setGoalVar(e.target.value)}
                >
                  {company.assumptions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} ({formatNodeValue(a.value, a.unit)})
                    </option>
                  ))}
                </select>
                <button type="button" className="aop-btn" onClick={runGoalSeek}>
                  <Crosshair size={13} aria-hidden="true" />
                  <span>Tính mức giả định cần kéo</span>
                </button>
                {goalOutcome && (
                  <div style={{ fontSize: 12 }}>
                    {goalOutcome.ok ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <span className="aop-pos">
                          Cần kéo {goalVarSpec?.label ?? goalOutcome.value.variable} sang{' '}
                          {formatNodeValue(goalOutcome.value.value, goalVarSpec?.unit ?? '')} (kết quả đạt{' '}
                          {formatNodeValue(goalOutcome.value.achieved, unit)}).
                        </span>
                        <button
                          type="button"
                          className="aop-btn"
                          data-variant="primary"
                          onClick={() => updateAssumption(goalOutcome.value.variable, goalOutcome.value.value)}
                        >
                          Áp dụng mức giả định này
                        </button>
                      </div>
                    ) : (
                      <span className="aop-neg">
                        Chỉ riêng giả định này chưa đủ để đạt mục tiêu. Anh/chị hãy điều chỉnh thêm giả định khác.
                      </span>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}

          <section className="aop-card">
            <div className="aop-card-hd">
              <span className="aop-card-title">Giao việc từ chỉ tiêu này</span>
            </div>
            <div className="aop-card-body">
              <input
                type="text"
                className="aop-input"
                placeholder={`Đầu việc gắn với ${spec.label}`}
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
              />
              <select
                className="aop-input"
                value={taskAssignee}
                onChange={(e) => setTaskAssignee(e.target.value)}
              >
                {adapter.departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="aop-btn"
                onClick={() => {
                  if (taskTitle.trim()) {
                    addTask({
                      title: taskTitle,
                      assignee: taskAssignee,
                      due: aop.fmtDateVN(company.asOf),
                      fromNode: inspectedNodeId,
                    });
                    setTaskTitle('');
                  }
                }}
              >
                <ClipboardList size={13} aria-hidden="true" />
                <span>Tạo phiếu giao việc</span>
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
}
